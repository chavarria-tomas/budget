const DRIVE_BASE = 'https://www.googleapis.com/drive/v3/files';

/** Google's own reason for a failing request, when the error body parses as JSON. */
async function errorDetail(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message ? `: ${body.error.message}` : '';
  } catch {
    return '';
  }
}

export class DriveApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * Deletes a file this app created (covered by the drive.file scope — never used on
 * the main spreadsheet, which predates that scope). A 404 is treated as success: the
 * file is already gone, which is exactly the end state we wanted.
 */
export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_BASE}/${fileId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok && res.status !== 404) {
    throw new DriveApiError(`Drive API delete failed: ${res.status}${await errorDetail(res)}`, res.status);
  }
}

const APP_FOLDER_NAME = 'Budget App';

/**
 * Finds the shared folder this app keeps its own Drive files in, creating it on first
 * use. Under the drive.file scope, a search only ever sees folders this app itself
 * created, so once the folder exists the same lookup finds it again on any device
 * signed into the same Google account — `parentId` (where to create it, if it doesn't
 * exist yet) is then irrelevant and ignored, since the folder already has a location.
 */
export async function findOrCreateFolder(accessToken: string, name: string, parentId?: string): Promise<string> {
  const query = `mimeType='application/vnd.google-apps.folder' and name='${name}' and trashed=false`;
  const res = await fetch(`${DRIVE_BASE}?q=${encodeURIComponent(query)}&fields=files(id)`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new DriveApiError(`Drive API folder lookup failed: ${res.status}${await errorDetail(res)}`, res.status);
  }
  const data = (await res.json()) as { files?: { id: string }[] };
  if (data.files && data.files.length > 0) return data.files[0].id;

  const createRes = await fetch(DRIVE_BASE, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!createRes.ok) {
    throw new DriveApiError(`Drive API folder creation failed: ${createRes.status}${await errorDetail(createRes)}`, createRes.status);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

/** Re-parents a freshly created file (still sitting at Drive root) into the given folder. */
export async function moveFileIntoFolder(accessToken: string, fileId: string, folderId: string): Promise<void> {
  const res = await fetch(`${DRIVE_BASE}/${fileId}?addParents=${folderId}&removeParents=root`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new DriveApiError(`Drive API move failed: ${res.status}${await errorDetail(res)}`, res.status);
  }
}

/**
 * Groups a spreadsheet this app just created into the shared app folder, rather than
 * leaving it loose at Drive root. `parentId`, if given, only matters the first time —
 * it's where the "Budget App" folder itself gets created, when it doesn't exist yet.
 */
export async function moveIntoAppFolder(accessToken: string, fileId: string, parentId?: string): Promise<void> {
  const folderId = await findOrCreateFolder(accessToken, APP_FOLDER_NAME, parentId);
  await moveFileIntoFolder(accessToken, fileId, folderId);
}
