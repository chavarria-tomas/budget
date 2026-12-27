import { describe, expect, it, vi, afterEach } from 'vitest';

const PICKED = 'picked';
const CANCEL = 'cancel';

// This Node-environment test fakes `window` itself rather than pulling in a jsdom
// dependency — the gapi script tag is pre-"loaded" so the module never touches
// `document`, and only the picker wiring (PICKED/CANCEL resolution) is under test.
function installFakeWindow(pickedFileId: string | null) {
  let capturedCallback: ((data: { action: string; docs?: { id: string }[] }) => void) | null = null;

  class FakeDocsView {
    setMimeTypes = vi.fn().mockReturnThis();
  }

  class FakePickerBuilder {
    addView = vi.fn().mockReturnThis();
    setOAuthToken = vi.fn().mockReturnThis();
    setDeveloperKey = vi.fn().mockReturnThis();
    setAppId = vi.fn().mockReturnThis();
    setCallback(cb: (data: { action: string; docs?: { id: string }[] }) => void) {
      capturedCallback = cb;
      return this;
    }
    build = vi.fn().mockReturnValue({
      setVisible: vi.fn(() => {
        if (pickedFileId !== null) {
          capturedCallback?.({ action: PICKED, docs: [{ id: pickedFileId }] });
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
          ViewId: { SPREADSHEETS: 'spreadsheets' },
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
    installFakeWindow('sheet-abc');
    const { pickSpreadsheet } = await import('./googlePicker');
    await expect(pickSpreadsheet('token')).resolves.toBe('sheet-abc');
  });

  it('resolves to null when the user cancels', async () => {
    installFakeWindow(null);
    const { pickSpreadsheet } = await import('./googlePicker');
    await expect(pickSpreadsheet('token')).resolves.toBeNull();
  });
});
