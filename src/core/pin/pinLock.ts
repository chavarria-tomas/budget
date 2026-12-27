import type { BudgetDB } from '../db/schema';

const PBKDF2_ITERATIONS = 100_000; // deliberately slow — PINs are short, low-entropy inputs
const HASH_KEY = 'pinHash';
const SALT_KEY = 'pinSalt';

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

async function derivePinHash(pin: string, salt: Uint8Array): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return toHex(bits);
}

export async function hasPinSet(db: BudgetDB): Promise<boolean> {
  return (await db.meta.get(HASH_KEY)) !== undefined;
}

export async function setPin(db: BudgetDB, pin: string): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePinHash(pin, salt);
  await db.meta.bulkPut([
    { key: SALT_KEY, value: toHex(salt) },
    { key: HASH_KEY, value: hash },
  ]);
}

export async function verifyPin(db: BudgetDB, pin: string): Promise<boolean> {
  const [saltRecord, hashRecord] = await Promise.all([db.meta.get(SALT_KEY), db.meta.get(HASH_KEY)]);
  if (!saltRecord || !hashRecord) return false;
  const salt = fromHex(saltRecord.value as string);
  const candidateHash = await derivePinHash(pin, salt);
  return candidateHash === hashRecord.value;
}

export async function clearPin(db: BudgetDB): Promise<void> {
  await db.meta.bulkDelete([HASH_KEY, SALT_KEY]);
}
