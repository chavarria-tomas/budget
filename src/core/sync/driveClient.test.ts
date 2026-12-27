import { describe, expect, it, vi, afterEach } from 'vitest';
import { deleteDriveFile, DriveApiError } from './driveClient';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('deleteDriveFile', () => {
  it('calls DELETE on the correct file endpoint with the bearer token', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    vi.stubGlobal('fetch', fetchMock);

    await deleteDriveFile('token-abc', 'file-123');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://www.googleapis.com/drive/v3/files/file-123',
      expect.objectContaining({ method: 'DELETE', headers: { Authorization: 'Bearer token-abc' } }),
    );
  });

  it('treats a 404 as success (already gone is the desired end state)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    await expect(deleteDriveFile('token', 'file-123')).resolves.toBeUndefined();
  });

  it('throws a DriveApiError for other failure statuses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 }));
    await expect(deleteDriveFile('token', 'file-123')).rejects.toBeInstanceOf(DriveApiError);
  });
});
