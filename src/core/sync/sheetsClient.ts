import { EVENTS_HEADER } from './eventsSheetFormat';

const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

/** Google's own reason for a failing request (e.g. "Unable to parse range: ..."), when the error body parses as JSON. */
async function errorDetail(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message ? `: ${body.error.message}` : '';
  } catch {
    return '';
  }
}

export class SheetsApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function sheetsFetch(accessToken: string, path: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(`${SHEETS_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });
  if (!res.ok) {
    throw new SheetsApiError(`Sheets API request failed: ${res.status}${await errorDetail(res)}`, res.status);
  }
  if (res.status === 204) return null;
  return res.json();
}

export async function createSpreadsheetWithSheets(
  accessToken: string,
  title: string,
  sheetTitles: string[],
): Promise<string> {
  const data = (await sheetsFetch(accessToken, '', {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: sheetTitles.map((sheetTitle) => ({ properties: { title: sheetTitle } })),
    }),
  })) as { spreadsheetId: string };
  return data.spreadsheetId;
}

export async function createSpreadsheet(accessToken: string, title: string): Promise<string> {
  return createSpreadsheetWithSheets(accessToken, title, ['Events', 'Overview']);
}

/** Confirms a spreadsheet exists and is reachable with the current token (used when connecting to an existing one). */
export async function getSpreadsheetTitle(accessToken: string, spreadsheetId: string): Promise<string> {
  const data = (await sheetsFetch(accessToken, `/${spreadsheetId}?fields=properties.title`)) as {
    properties: { title: string };
  };
  return data.properties.title;
}

export async function getValues(accessToken: string, spreadsheetId: string, range: string): Promise<string[][]> {
  const data = (await sheetsFetch(accessToken, `/${spreadsheetId}/values/${encodeURIComponent(range)}`)) as {
    values?: string[][];
  };
  return data.values ?? [];
}

export async function appendValues(
  accessToken: string,
  spreadsheetId: string,
  range: string,
  values: unknown[][],
): Promise<void> {
  await sheetsFetch(
    accessToken,
    `/${spreadsheetId}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: 'POST', body: JSON.stringify({ values }) },
  );
}

export async function updateValues(
  accessToken: string,
  spreadsheetId: string,
  range: string,
  values: unknown[][],
): Promise<void> {
  await sheetsFetch(accessToken, `/${spreadsheetId}/values/${encodeURIComponent(range)}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values }),
  });
}

export async function clearValues(accessToken: string, spreadsheetId: string, range: string): Promise<void> {
  await sheetsFetch(accessToken, `/${spreadsheetId}/values/${encodeURIComponent(range)}:clear`, { method: 'POST' });
}

export async function listSheetTitles(accessToken: string, spreadsheetId: string): Promise<string[]> {
  const data = (await sheetsFetch(accessToken, `/${spreadsheetId}?fields=sheets.properties.title`)) as {
    sheets: { properties: { title: string } }[];
  };
  return data.sheets.map((s) => s.properties.title);
}

/** No-op if a sheet with this title already exists (idempotent, since compaction can safely re-run). */
export async function ensureSheetExists(accessToken: string, spreadsheetId: string, title: string): Promise<void> {
  const titles = await listSheetTitles(accessToken, spreadsheetId);
  if (titles.includes(title)) return;
  await sheetsFetch(accessToken, `/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] }),
  });
}

/**
 * Writes the header row into a completely empty Events tab. Without this, the very
 * first-ever push to a blank tab would land its first row at row 1 — but every pull
 * always starts reading from row 2 (pullEngine.ts treats row 1 as the header
 * unconditionally), so that first event would be silently invisible to every future
 * pull, from any device, forever. No-op if the tab already has anything in row 1 —
 * never overwrites real data on a spreadsheet that's already in use.
 */
export async function ensureEventsHeader(accessToken: string, spreadsheetId: string): Promise<void> {
  const existing = await getValues(accessToken, spreadsheetId, 'Events!A1:A1');
  if (existing.length > 0) return;
  await updateValues(accessToken, spreadsheetId, 'Events!A1:J1', [EVENTS_HEADER]);
}
