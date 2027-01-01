import { describe, expect, it, vi, afterEach } from 'vitest';
import { deleteDriveFile, findOrCreateFolder, moveFileIntoFolder, moveIntoAppFolder, DriveApiError } from './driveClient';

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

describe('findOrCreateFolder', () => {
  it('returns the existing folder id without creating a new one when a match is found', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ files: [{ id: 'folder-existing' }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const id = await findOrCreateFolder('token', 'Budget App');
    expect(id).toBe('folder-existing');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('creates the folder when no match is found, and returns its new id', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ files: [] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'folder-new' }) });
    vi.stubGlobal('fetch', fetchMock);

    const id = await findOrCreateFolder('token', 'Budget App');
    expect(id).toBe('folder-new');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, createInit] = fetchMock.mock.calls[1];
    expect(createInit.method).toBe('POST');
    const body = JSON.parse(createInit.body);
    expect(body).toEqual({ name: 'Budget App', mimeType: 'application/vnd.google-apps.folder' });
  });

  it('throws a DriveApiError when the lookup request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    await expect(findOrCreateFolder('token', 'Budget App')).rejects.toBeInstanceOf(DriveApiError);
  });

  it('creates the folder under the given parent when no match is found and a parentId is given', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ files: [] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'folder-new' }) });
    vi.stubGlobal('fetch', fetchMock);

    const id = await findOrCreateFolder('token', 'Budget App', 'folder-parent');
    expect(id).toBe('folder-new');
    const [, createInit] = fetchMock.mock.calls[1];
    const body = JSON.parse(createInit.body);
    expect(body).toEqual({
      name: 'Budget App',
      mimeType: 'application/vnd.google-apps.folder',
      parents: ['folder-parent'],
    });
  });

  it('ignores parentId when an existing folder is already found', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ files: [{ id: 'folder-existing' }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const id = await findOrCreateFolder('token', 'Budget App', 'folder-parent');
    expect(id).toBe('folder-existing');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('moveFileIntoFolder', () => {
  it('PATCHes the file with the folder added and root removed as parents', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);

    await moveFileIntoFolder('token', 'file-123', 'folder-abc');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://www.googleapis.com/drive/v3/files/file-123?addParents=folder-abc&removeParents=root');
    expect(init.method).toBe('PATCH');
  });

  it('throws a DriveApiError when the move fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 }));
    await expect(moveFileIntoFolder('token', 'file-123', 'folder-abc')).rejects.toBeInstanceOf(DriveApiError);
  });
});

describe('moveIntoAppFolder', () => {
  it('finds/creates the shared app folder, then moves the file into it', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ files: [{ id: 'folder-existing' }] }) })
      .mockResolvedValueOnce({ ok: true });
    vi.stubGlobal('fetch', fetchMock);

    await moveIntoAppFolder('token', 'file-123');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [moveUrl] = fetchMock.mock.calls[1];
    expect(moveUrl).toContain('folder-existing');
  });

  it('passes a given parentId through to folder creation when the app folder does not exist yet', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ files: [] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'folder-new' }) })
      .mockResolvedValueOnce({ ok: true });
    vi.stubGlobal('fetch', fetchMock);

    await moveIntoAppFolder('token', 'file-123', 'folder-chosen-parent');
    const [, createInit] = fetchMock.mock.calls[1];
    const body = JSON.parse(createInit.body);
    expect(body.parents).toEqual(['folder-chosen-parent']);
  });
});
