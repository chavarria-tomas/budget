// Public OAuth client identifier — not a secret, safe to embed in client-side code
// (the whole point of a browser/SPA OAuth client is that it has no client secret).
export const CLIENT_ID = '95509109816-hr7b214ueamacg2gdkrfesp3ptfdakie.apps.googleusercontent.com';
// drive.file only — the app can see/manage a spreadsheet only once it either created
// that file itself (the "create new" flow) or the user explicitly selected it through
// Google's own Picker UI (the "connect existing" flow, see googlePicker.ts). Pasting a
// raw spreadsheet ID would NOT satisfy this, which is why that flow was replaced.
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN_SAFETY_MARGIN_MS = 60_000;

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
}

interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}

interface PickerView {
  setMimeTypes(mimeTypes: string): PickerView;
  setIncludeFolders(includeFolders: boolean): PickerView;
  setSelectFolderEnabled(enabled: boolean): PickerView;
  setParent(parentId: string): PickerView;
}

interface PickerResponse {
  action: string;
  docs?: { id: string; name?: string }[];
}

interface PickerInstance {
  setVisible(visible: boolean): void;
}

interface PickerBuilder {
  addView(view: PickerView): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setAppId(appId: string): PickerBuilder;
  setCallback(callback: (data: PickerResponse) => void): PickerBuilder;
  build(): PickerInstance;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            callback: (response: TokenResponse) => void;
            error_callback?: (error: { type: string }) => void;
          }): TokenClient;
        };
      };
      picker?: {
        PickerBuilder: new () => PickerBuilder;
        DocsView: new (viewId?: string) => PickerView;
        ViewId: { SPREADSHEETS: string; FOLDERS: string };
        Action: { PICKED: string; CANCEL: string };
      };
    };
    gapi?: {
      load(api: string, callback: () => void): void;
    };
  }
}

let gisLoadPromise: Promise<void> | null = null;

function loadGisScript(): Promise<void> {
  if (gisLoadPromise) return gisLoadPromise;
  gisLoadPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Identity Services script'));
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

let tokenClient: TokenClient | null = null;
let pendingResolve: ((token: TokenResponse) => void) | null = null;

async function getTokenClient(): Promise<TokenClient> {
  await loadGisScript();
  if (!tokenClient) {
    tokenClient = window.google!.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (response) => {
        pendingResolve?.(response);
        pendingResolve = null;
      },
      error_callback: (error) => {
        pendingResolve?.({ error: error.type });
        pendingResolve = null;
      },
    });
  }
  return tokenClient;
}

// 'consent' pops an interactive window — only ever call with this from a real click
// handler, never from a background trigger, or the browser's popup blocker kills it.
async function requestToken(prompt: '' | 'consent'): Promise<TokenResponse> {
  const client = await getTokenClient();
  return new Promise((resolve) => {
    pendingResolve = resolve;
    client.requestAccessToken({ prompt });
  });
}

interface TokenState {
  accessToken: string;
  expiresAt: number;
}

// Session-scoped, not a bare in-memory variable: a page refresh on mobile otherwise
// forces a brand-new auth handshake every time (no in-memory state survives a reload),
// and on browsers where the "silent" GIS flow isn't actually silent (third-party
// cookies blocked), that means a real tap-through dialog on every single refresh.
// sessionStorage clears the moment the tab/app is fully closed and the token still
// expires on its own ~1hr lifetime either way — it only closes the reload gap, not the
// original "never survives a device backup or lingers for days" guarantee.
const STORAGE_KEY = 'googleAccessToken';

function readStoredToken(): TokenState | null {
  try {
    // globalThis, not the bare identifier: sessionStorage doesn't exist at all outside
    // a browser (e.g. this module's unit tests run in Node), and referencing an
    // undeclared bare identifier throws a ReferenceError before the try/catch even
    // applies — a property read on globalThis just evaluates to undefined instead.
    const raw = globalThis.sessionStorage?.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as TokenState) : null;
  } catch {
    return null; // private-browsing/storage-disabled: degrade to in-memory-only below
  }
}

function writeStoredToken(state: TokenState | null): void {
  try {
    if (!globalThis.sessionStorage) return;
    if (state) globalThis.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    else globalThis.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignored — falls back to the in-memory copy only, same as before this change
  }
}

let tokenState: TokenState | null = readStoredToken();

export class AuthError extends Error {}

/**
 * Resolves a usable access token, refreshing silently if the cached one is near
 * expiry. `interactive: true` is the ONLY path that can show a consent popup — it
 * must be invoked from a real user gesture (a click handler), never automatically.
 */
export async function getAccessToken(opts: { interactive: boolean }): Promise<string> {
  if (tokenState && tokenState.expiresAt - TOKEN_SAFETY_MARGIN_MS > Date.now()) {
    return tokenState.accessToken;
  }

  const silent = await requestToken('');
  if (silent.access_token) {
    tokenState = { accessToken: silent.access_token, expiresAt: Date.now() + (silent.expires_in ?? 3600) * 1000 };
    writeStoredToken(tokenState);
    return tokenState.accessToken;
  }

  if (!opts.interactive) {
    throw new AuthError(silent.error ?? 'Silent re-authentication failed');
  }

  const interactive = await requestToken('consent');
  if (!interactive.access_token) {
    throw new AuthError(interactive.error ?? 'Authentication failed');
  }
  tokenState = { accessToken: interactive.access_token, expiresAt: Date.now() + (interactive.expires_in ?? 3600) * 1000 };
  writeStoredToken(tokenState);
  return tokenState.accessToken;
}

export function clearToken(): void {
  tokenState = null;
  writeStoredToken(null);
}

/**
 * Revokes the current access token with Google itself, not just forgetting it locally —
 * without this, "Disconnect" left the drive.file grant listed under the user's Google
 * Account "Third-party apps with access" page indefinitely. Best-effort: a failed revoke
 * (e.g. already-expired token, offline) still proceeds to clear local state in the caller,
 * same as before this existed — the user can always revoke manually as a fallback.
 */
export async function revokeToken(): Promise<void> {
  const token = tokenState?.accessToken;
  if (!token) return;
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' });
  } catch {
    // ignored — best-effort, see doc comment above
  }
}
