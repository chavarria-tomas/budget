import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  createSpreadsheet,
  getValues,
  appendValues,
  updateValues,
  clearValues,
  listSheetTitles,
  ensureSheetExists,
  ensureEventsHeader,
  SheetsApiError,
} from './sheetsClient';
import { EVENTS_HEADER } from './eventsSheetFormat';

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

  it('listSheetTitles returns the tab names', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ sheets: [{ properties: { title: 'Events' } }, { properties: { title: 'Overview' } }] }),
      }),
    );
    expect(await listSheetTitles('token', 'sheet-1')).toEqual(['Events', 'Overview']);
  });

  it('ensureSheetExists is a no-op when the sheet already exists', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ sheets: [{ properties: { title: 'Archive-2024' } }] }) });
    vi.stubGlobal('fetch', fetchMock);
    await ensureSheetExists('token', 'sheet-1', 'Archive-2024');
    expect(fetchMock).toHaveBeenCalledTimes(1); // only the list call, no batchUpdate
  });

  it('ensureSheetExists creates the sheet when missing', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ sheets: [{ properties: { title: 'Events' } }] }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
    await ensureSheetExists('token', 'sheet-1', 'Archive-2024');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain(':batchUpdate');
    const body = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(body.requests[0].addSheet.properties.title).toBe('Archive-2024');
  });

  it('ensureEventsHeader writes the header row when the Events tab is completely empty', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) }).mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
    await ensureEventsHeader('token', 'sheet-1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain('A1%3AA1');
    expect(fetchMock.mock.calls[1][1].method).toBe('PUT');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).values).toEqual([EVENTS_HEADER]);
  });

  it('ensureEventsHeader is a no-op when row 1 already has anything in it', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ values: [['id']] }) });
    vi.stubGlobal('fetch', fetchMock);
    await ensureEventsHeader('token', 'sheet-1');
    expect(fetchMock).toHaveBeenCalledTimes(1); // only the read, no write
  });

  it('throws a SheetsApiError carrying the HTTP status on a non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));
    await expect(getValues('token', 'sheet-1', 'Events!A2:J')).rejects.toMatchObject({
      status: 401,
    });
    await expect(getValues('token', 'sheet-1', 'Events!A2:J')).rejects.toBeInstanceOf(SheetsApiError);
  });

  it('includes Google\'s own error message in the thrown error, when the response body has one', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: { message: 'Unable to parse range: Events!A2:A' } }),
      }),
    );
    await expect(getValues('token', 'sheet-1', 'Events!A2:A')).rejects.toMatchObject({
      message: 'Sheets API request failed: 400: Unable to parse range: Events!A2:A',
    });
  });

  it('falls back to just the status when the error body is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => { throw new Error('not json'); } }));
    await expect(getValues('token', 'sheet-1', 'Events!A2:J')).rejects.toMatchObject({
      message: 'Sheets API request failed: 500',
    });
  });
});
