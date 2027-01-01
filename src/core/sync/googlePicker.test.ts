import { describe, expect, it, vi, afterEach } from 'vitest';

const PICKED = 'picked';
const CANCEL = 'cancel';

// This Node-environment test fakes `window` itself rather than pulling in a jsdom
// dependency — the gapi script tag is pre-"loaded" so the module never touches
// `document`, and only the picker wiring (PICKED/CANCEL resolution) is under test.
function installFakeWindow(pickedDoc: { id: string; name?: string } | null) {
  let capturedCallback: ((data: { action: string; docs?: { id: string; name?: string }[] }) => void) | null = null;

  class FakeDocsView {
    setMimeTypes = vi.fn().mockReturnThis();
    setIncludeFolders = vi.fn().mockReturnThis();
    setSelectFolderEnabled = vi.fn().mockReturnThis();
    setParent = vi.fn().mockReturnThis();
  }

  class FakePickerBuilder {
    addView = vi.fn().mockReturnThis();
    setOAuthToken = vi.fn().mockReturnThis();
    setDeveloperKey = vi.fn().mockReturnThis();
    setAppId = vi.fn().mockReturnThis();
    setCallback(cb: (data: { action: string; docs?: { id: string; name?: string }[] }) => void) {
      capturedCallback = cb;
      return this;
    }
    build = vi.fn().mockReturnValue({
      setVisible: vi.fn(() => {
        if (pickedDoc !== null) {
          capturedCallback?.({ action: PICKED, docs: [pickedDoc] });
        } else {
          capturedCallback?.({ action: CANCEL });
        }
      }),
    });
  }

  const fakeWindow = {
    gapi: {
      load: vi.fn((_api: string, cb: () => void) => {
        fakeWindow.google.picker = {
          PickerBuilder: FakePickerBuilder,
          DocsView: FakeDocsView,
          ViewId: { SPREADSHEETS: 'spreadsheets', FOLDERS: 'folders' },
          Action: { PICKED, CANCEL },
        };
        cb();
      }),
    },
    google: {} as { picker?: unknown },
  };
  vi.stubGlobal('window', fakeWindow);
}

describe('pickSpreadsheet', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('resolves to the selected file id', async () => {
    installFakeWindow({ id: 'sheet-abc' });
    const { pickSpreadsheet } = await import('./googlePicker');
    await expect(pickSpreadsheet('token')).resolves.toBe('sheet-abc');
  });

  it('resolves to null when the user cancels', async () => {
    installFakeWindow(null);
    const { pickSpreadsheet } = await import('./googlePicker');
    await expect(pickSpreadsheet('token')).resolves.toBeNull();
  });
});

describe('pickFolder', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('resolves to the selected folder id and name', async () => {
    installFakeWindow({ id: 'folder-abc', name: 'My Finances' });
    const { pickFolder } = await import('./googlePicker');
    await expect(pickFolder('token')).resolves.toEqual({ id: 'folder-abc', name: 'My Finances' });
  });

  it('falls back to a placeholder name when the picked folder has none', async () => {
    installFakeWindow({ id: 'folder-abc' });
    const { pickFolder } = await import('./googlePicker');
    await expect(pickFolder('token')).resolves.toEqual({ id: 'folder-abc', name: 'Untitled folder' });
  });

  it('resolves to null when the user cancels', async () => {
    installFakeWindow(null);
    const { pickFolder } = await import('./googlePicker');
    await expect(pickFolder('token')).resolves.toBeNull();
  });
});
