/** Minimal RFC-4180-ish CSV serialize/parse — no dependency, since this is a small, fully-controlled format. */

// Characters that Excel/Sheets/LibreOffice treat as "this cell is a formula" when they
// lead a field — without neutralizing them, a payee/note/envelope name crafted like
// `=HYPERLINK(...)` would execute the moment someone opens an exported CSV (CSV/formula
// injection, CWE-1236). Only applied to genuinely free-text fields (payee, notes,
// envelope/account names) — never to amounts, which legitimately start with `-` and
// must round-trip as plain numbers for importCsv's `Number(...)` parsing.
const RISKY_LEADING_CHARS = /^[=+\-@\t\r]/;

/**
 * Prepends a `'` to neutralize a risky leading character, same technique spreadsheet
 * apps themselves use to mark a cell as "literal text, not a formula" — Excel hides the
 * apostrophe in the cell's display, it only shows in the formula bar.
 */
export function escapeSpreadsheetFormula(field: string): string {
  return RISKY_LEADING_CHARS.test(field) ? `'${field}` : field;
}

/**
 * Reverses escapeSpreadsheetFormula when re-importing this app's own export. Only
 * strips the leading `'` when it's immediately followed by one of the risky
 * characters — i.e. only when it looks like one we added — so a field a user
 * genuinely typed starting with an apostrophe is left alone. (A field deliberately
 * typed as an apostrophe directly followed by one of those characters is the one
 * unavoidable edge case this can't distinguish — a known, accepted tradeoff of this
 * technique.)
 */
export function unescapeSpreadsheetFormula(field: string): string {
  return field[0] === "'" && RISKY_LEADING_CHARS.test(field.slice(1)) ? field.slice(1) : field;
}

export function serializeRow(fields: string[]): string {
  return fields
    .map((field) => {
      const needsQuoting = /[",\n\r]/.test(field);
      const escaped = field.replace(/"/g, '""');
      return needsQuoting ? `"${escaped}"` : escaped;
    })
    .join(',');
}

export function serializeCsv(rows: string[][]): string {
  return rows.map(serializeRow).join('\r\n');
}

/** Parses full CSV text into rows of string fields, handling quoted fields with embedded commas/newlines/escaped quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  while (i < text.length) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += char;
      i++;
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (char === ',') {
      row.push(field);
      field = '';
      i++;
      continue;
    }
    if (char === '\r') {
      i++;
      continue;
    }
    if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
      continue;
    }
    field += char;
    i++;
  }

  // Final field/row if the text doesn't end with a trailing newline
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}
