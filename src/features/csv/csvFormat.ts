/** Minimal RFC-4180-ish CSV serialize/parse — no dependency, since this is a small, fully-controlled format. */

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
