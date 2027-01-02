import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

// This test runs in a Node (non-DOM) environment, so `window`/`sessionStorage`/
// `document` are faked rather than pulling in jsdom — googleAuth only needs a minimal
// slice of the real Google Identity Services + Storage APIs.
type TokenResponse = { access_token?: string; expires_in?: number; error?: string };

let fakeStore: Map<string, string>;
// The fake token client replies with whatever test code puts here the moment
// requestAccessToken() is invoked — avoids racing the real module's own await chain
// (getTokenClient awaits loadGisScript before the callback even exists).
let nextResponse: TokenResponse = {};

function installFakes() {
  fakeStore = new Map();
  nextResponse = {};
  const fakeSessionStorage = {
    getItem: (key: string) => fakeStore.get(key) ?? null,
    setItem: (key: string, value: string) => {
      fakeStore.set(key, value);
    },
    removeItem: (key: string) => {
      fakeStore.delete(key);
    },
  };
  vi.stubGlobal('sessionStorage', fakeSessionStorage);

  const fakeWindow = {
    google: {
      accounts: {
        oauth2: {
          initTokenClient(config: { callback: (r: TokenResponse) => void }) {
            return {
              requestAccessToken: () => config.callback(nextResponse),
            };
          },
        },
      },
    },
  };
  vi.stubGlobal('window', fakeWindow);
  vi.stubGlobal('document', { head: { appendChild: vi.fn() }, createElement: vi.fn(() => ({})) });
}

beforeEach(() => {
  vi.resetModules();
  installFakes();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('token persistence across a page reload', () => {
  it('writes an obtained token to sessionStorage', async () => {
    const { getAccessToken } = await import('./googleAuth');
    nextResponse = { access_token: 'tok-abc', expires_in: 3600 };
    await expect(getAccessToken({ interactive: false })).resolves.toBe('tok-abc');

    expect(fakeStore.has('googleAccessToken')).toBe(true);
    expect(JSON.parse(fakeStore.get('googleAccessToken')!).accessToken).toBe('tok-abc');
  });

  it('rehydrates a still-valid token from sessionStorage on a fresh module load, with no auth call needed', async () => {
    const first = await import('./googleAuth');
    nextResponse = { access_token: 'tok-abc', expires_in: 3600 };
    await first.getAccessToken({ interactive: false });

    // Simulate a page reload: fresh module instance, same sessionStorage contents.
    // If the reloaded module needed a fresh auth call, this would make it fail instead
    // of silently succeeding, since the fake client has nothing configured anymore.
    vi.resetModules();
    nextResponse = { error: 'should not be called' };
    const second = await import('./googleAuth');
    await expect(second.getAccessToken({ interactive: false })).resolves.toBe('tok-abc');
  });

  it('does not reuse an expired stored token', async () => {
    fakeStore.set('googleAccessToken', JSON.stringify({ accessToken: 'stale', expiresAt: Date.now() - 1000 }));
    const { getAccessToken } = await import('./googleAuth');
    nextResponse = { access_token: 'tok-fresh', expires_in: 3600 };
    await expect(getAccessToken({ interactive: false })).resolves.toBe('tok-fresh');
  });

  it('clearToken removes the persisted token too', async () => {
    const { getAccessToken, clearToken } = await import('./googleAuth');
    nextResponse = { access_token: 'tok-abc', expires_in: 3600 };
    await getAccessToken({ interactive: false });
    expect(fakeStore.has('googleAccessToken')).toBe(true);

    clearToken();
    expect(fakeStore.has('googleAccessToken')).toBe(false);
  });
});

describe('revokeToken', () => {
  it('asks Google to revoke the current access token', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    const { getAccessToken, revokeToken } = await import('./googleAuth');
    nextResponse = { access_token: 'tok-abc', expires_in: 3600 };
    await getAccessToken({ interactive: false });

    await revokeToken();

    expect(fetchMock).toHaveBeenCalledWith(
      'https://oauth2.googleapis.com/revoke?token=tok-abc',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('is a no-op when there is no current token', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { revokeToken } = await import('./googleAuth');

    await revokeToken();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not throw when the revoke request itself fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('network down')),
    );
    const { getAccessToken, revokeToken } = await import('./googleAuth');
    nextResponse = { access_token: 'tok-abc', expires_in: 3600 };
    await getAccessToken({ interactive: false });

    await expect(revokeToken()).resolves.toBeUndefined();
  });
});
