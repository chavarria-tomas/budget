const DRIVE_BASE = 'https://www.googleapis.com/drive/v3/files';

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
    throw new DriveApiError(`Drive API delete failed: ${res.status}`, res.status);
  }
}
