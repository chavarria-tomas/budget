import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { shouldRunWeeklyBackup, runWeeklyBackup, listBackups } from './backupEngine';
import * as sheetsClient from '../sync/sheetsClient';
import * as driveClient from '../sync/driveClient';

vi.mock('../sync/sheetsClient', () => ({
  listSheetTitles: vi.fn(),
  getValues: vi.fn(),
  createSpreadsheetWithSheets: vi.fn(),
  updateValues: vi.fn(),
}));
vi.mock('../sync/driveClient', () => ({
  deleteDriveFile: vi.fn(),
  moveIntoAppFolder: vi.fn(),
}));

const DAY_MS = 24 * 60 * 60 * 1000;

let db: BudgetDB;
let dbCounter = 0;
let nextFileId = 0;

beforeEach(() => {
  db = new BudgetDB(`test-backup-${dbCounter++}`);
  nextFileId = 0;
  vi.mocked(sheetsClient.listSheetTitles).mockReset().mockResolvedValue(['Events', 'Overview']);
  vi.mocked(sheetsClient.getValues).mockReset().mockResolvedValue([['a', 'b']]);
  vi.mocked(sheetsClient.createSpreadsheetWithSheets)
    .mockReset()
    .mockImplementation(async () => `backup-file-${nextFileId++}`);
  vi.mocked(sheetsClient.updateValues).mockReset().mockResolvedValue(undefined);
  vi.mocked(driveClient.deleteDriveFile).mockReset().mockResolvedValue(undefined);
  vi.mocked(driveClient.moveIntoAppFolder).mockReset().mockResolvedValue(undefined);
});

describe('shouldRunWeeklyBackup', () => {
  it('is true when no backup has ever run', async () => {
    expect(await shouldRunWeeklyBackup(db)).toBe(true);
  });

  it('is false right after a backup and true again once a week has passed', async () => {
    await runWeeklyBackup(db, 'token', 'live-sheet', Date.now());
    expect(await shouldRunWeeklyBackup(db)).toBe(false);

    await db.meta.put({ key: 'lastBackupAt', value: Date.now() - 8 * DAY_MS });
    expect(await shouldRunWeeklyBackup(db)).toBe(true);
  });
});

describe('runWeeklyBackup', () => {
  it('copies every tab of the live spreadsheet into a new backup spreadsheet', async () => {
    const result = await runWeeklyBackup(db, 'token', 'live-sheet', Date.now());
    expect(result.sheetsCopied).toEqual(['Events', 'Overview']);
    expect(sheetsClient.createSpreadsheetWithSheets).toHaveBeenCalledWith(
      'token',
      expect.stringMatching(/^Budget Backup — \d{4}-\d{2}-\d{2}$/),
      ['Events', 'Overview'],
    );
    expect(sheetsClient.updateValues).toHaveBeenCalledWith('token', result.fileId, 'Events!A1', [['a', 'b']]);
    expect(sheetsClient.updateValues).toHaveBeenCalledWith('token', result.fileId, 'Overview!A1', [['a', 'b']]);
    expect(driveClient.moveIntoAppFolder).toHaveBeenCalledWith('token', result.fileId);
  });

  it('still completes the backup even if moving it into the app folder fails', async () => {
    vi.mocked(driveClient.moveIntoAppFolder).mockRejectedValue(new Error('drive hiccup'));
    const result = await runWeeklyBackup(db, 'token', 'live-sheet');
    expect(result.sheetsCopied).toEqual(['Events', 'Overview']);
  });

  it('tracks the new backup and does not delete anything when under the 4-backup limit', async () => {
    await runWeeklyBackup(db, 'token', 'live-sheet');
    await runWeeklyBackup(db, 'token', 'live-sheet');
    const backups = await listBackups(db);
    expect(backups).toHaveLength(2);
    expect(driveClient.deleteDriveFile).not.toHaveBeenCalled();
  });

  it('deletes the oldest backup once a 5th is created, keeping exactly 4', async () => {
    for (let i = 0; i < 5; i++) {
      await runWeeklyBackup(db, 'token', 'live-sheet');
    }
    const backups = await listBackups(db);
    expect(backups).toHaveLength(4);
    expect(backups.map((b) => b.fileId)).toEqual(['backup-file-1', 'backup-file-2', 'backup-file-3', 'backup-file-4']);
    expect(driveClient.deleteDriveFile).toHaveBeenCalledWith('token', 'backup-file-0');
  });

  it('keeps tracking a backup pending deletion if the delete call fails, and never throws', async () => {
    vi.mocked(driveClient.deleteDriveFile).mockRejectedValueOnce(new Error('network down'));

    for (let i = 0; i < 5; i++) {
      await runWeeklyBackup(db, 'token', 'live-sheet');
    }
    const backups = await listBackups(db);
    // The failed-to-delete oldest backup is still tracked, so there are 5 for now —
    // not silently leaked, just pending retry.
    expect(backups.map((b) => b.fileId)).toContain('backup-file-0');
    expect(backups.length).toBeGreaterThan(4);
  });

  it('updates lastBackupAt to the provided time', async () => {
    const now = 1_700_000_000_000;
    await runWeeklyBackup(db, 'token', 'live-sheet', now);
    expect((await db.meta.get('lastBackupAt'))?.value).toBe(now);
  });
});
