import type { BudgetDB } from '../db/schema';
import { getValues, updateValues, createSpreadsheetWithSheets, listSheetTitles } from '../sync/sheetsClient';
import { deleteDriveFile, moveIntoAppFolder } from '../sync/driveClient';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_BACKUPS = 4;
const LAST_BACKUP_KEY = 'lastBackupAt';
const BACKUP_LIST_KEY = 'backupFileIds';

export interface BackupRecord {
  fileId: string;
  createdAt: number;
}

export interface BackupResult {
  fileId: string;
  sheetsCopied: string[];
  deletedFileIds: string[];
  failedDeletions: string[]; // still tracked, retried on a future run — never silently leaked
}

export async function shouldRunWeeklyBackup(db: BudgetDB): Promise<boolean> {
  const record = await db.meta.get(LAST_BACKUP_KEY);
  const lastBackupAt = record?.value as number | undefined;
  if (lastBackupAt === undefined) return true;
  return Date.now() - lastBackupAt >= WEEK_MS;
}

export async function listBackups(db: BudgetDB): Promise<BackupRecord[]> {
  const record = await db.meta.get(BACKUP_LIST_KEY);
  return (record?.value as BackupRecord[] | undefined) ?? [];
}

/**
 * Copies every tab of the live spreadsheet into a brand-new backup spreadsheet (read
 * via the Sheets API — never Drive — since Drive-level access was never granted for
 * the live spreadsheet, which predates the drive.file scope). The new backup file and
 * the rotation/cleanup of old ones both use Drive, and only ever on files this app
 * created itself.
 */
export async function runWeeklyBackup(
  db: BudgetDB,
  accessToken: string,
  liveSpreadsheetId: string,
  now: number = Date.now(),
): Promise<BackupResult> {
  const sheetTitles = await listSheetTitles(accessToken, liveSpreadsheetId);
  const contents = await Promise.all(
    sheetTitles.map(async (title) => ({
      title,
      values: await getValues(accessToken, liveSpreadsheetId, `${title}!A1:Z1000000`),
    })),
  );

  const backupTitle = `Budget Backup — ${new Date(now).toISOString().slice(0, 10)}`;
  const fileId = await createSpreadsheetWithSheets(accessToken, backupTitle, sheetTitles);
  try {
    await moveIntoAppFolder(accessToken, fileId);
  } catch {
    // intentionally ignored — organization is a nicety; the backup data itself already
    // copied successfully regardless of where the file ends up in Drive.
  }
  for (const { title, values } of contents) {
    if (values.length > 0) {
      await updateValues(accessToken, fileId, `${title}!A1`, values);
    }
  }

  // New backup is tracked immediately — if cleanup below partially fails, we never
  // lose track of this one, and a future run will simply retry removing the rest.
  const updated = [...(await listBackups(db)), { fileId, createdAt: now }];
  const toDelete = updated.length > MAX_BACKUPS ? updated.splice(0, updated.length - MAX_BACKUPS) : [];

  const deletedFileIds: string[] = [];
  const failedDeletions: string[] = [];
  const stillPending: BackupRecord[] = [];
  for (const old of toDelete) {
    try {
      await deleteDriveFile(accessToken, old.fileId);
      deletedFileIds.push(old.fileId);
    } catch {
      failedDeletions.push(old.fileId);
      stillPending.push(old); // keep tracking it so a later run retries the delete
    }
  }

  await db.meta.bulkPut([
    { key: LAST_BACKUP_KEY, value: now },
    { key: BACKUP_LIST_KEY, value: [...stillPending, ...updated] },
  ]);

  return { fileId, sheetsCopied: sheetTitles, deletedFileIds, failedDeletions };
}
