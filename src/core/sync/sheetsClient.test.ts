import { describe, expect, it, vi, afterEach } from 'vitest';
import { createSpreadsheet, getValues, appendValues, updateValues, clearValues, SheetsApiError } from './sheetsClient';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sheetsClient', () => {
  it('createSpreadsheet sends the Events+Overview sheet structure and returns the id', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ spreadsheetId: 'sheet-123' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const id = await createSpreadsheet('token-abc', 'My Budget');
    expect(id).toBe('sheet-123');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://sheets.googleapis.com/v4/spreadsheets');
    expect(init.headers.Authorization).toBe('Bearer token-abc');
    const body = JSON.parse(init.body);
    expect(body.properties.title).toBe('My Budget');
    expect(body.sheets.map((s: { properties: { title: string } }) => s.properties.title)).toEqual(['Events', 'Overview']);
  });

  it('getValues returns an empty array when the range has no values', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) }));
    expect(await getValues('token', 'sheet-1', 'Events!A2:J')).toEqual([]);
  });

  it('getValues returns rows when present', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ values: [['a', 'b']] }) }),
    );
    expect(await getValues('token', 'sheet-1', 'Events!A2:J')).toEqual([['a', 'b']]);
  });

  it('appendValues and updateValues post the expected body shape', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);

    await appendValues('token', 'sheet-1', 'Events!A:J', [['x', 'y']]);
    expect(fetchMock.mock.calls[0][0]).toContain(':append');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ values: [['x', 'y']] });

    await updateValues('token', 'sheet-1', 'Overview!A1', [['z']]);
    expect(fetchMock.mock.calls[1][1].method).toBe('PUT');
  });

  it('clearValues posts to the :clear endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
    await clearValues('token', 'sheet-1', 'Events!A2:J');
    expect(fetchMock.mock.calls[0][0]).toContain(':clear');
  });

  it('throws a SheetsApiError carrying the HTTP status on a non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));
    await expect(getValues('token', 'sheet-1', 'Events!A2:J')).rejects.toMatchObject({
      status: 401,
    });
    await expect(getValues('token', 'sheet-1', 'Events!A2:J')).rejects.toBeInstanceOf(SheetsApiError);
  });
});
