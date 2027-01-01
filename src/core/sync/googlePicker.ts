import { CLIENT_ID } from './googleAuth';

// Loaded at build time from VITE_GOOGLE_PICKER_API_KEY (local: .env.local, gitignored;
// CI: the GOOGLE_PICKER_API_KEY repo secret, injected in deploy.yml) — kept out of
// source control even though it ends up in the compiled bundle, since the key is
// restricted (HTTP referrer + Picker API only) in Google Cloud Console rather than
// secret. Restriction is the actual security boundary here, not where the string lives.
const PICKER_API_KEY = import.meta.env.VITE_GOOGLE_PICKER_API_KEY;
// The Picker wants the Google Cloud project number, which is the numeric prefix of the
// OAuth client ID — derived rather than duplicated so the two never drift apart.
const APP_ID = CLIENT_ID.split('-')[0];

let gapiLoadPromise: Promise<void> | null = null;

function loadGapiScript(): Promise<void> {
  if (gapiLoadPromise) return gapiLoadPromise;
  gapiLoadPromise = new Promise((resolve, reject) => {
    if (window.gapi?.load) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google API loader script'));
    document.head.appendChild(script);
  });
  return gapiLoadPromise;
}

let pickerLibLoadPromise: Promise<void> | null = null;

async function loadPickerLibrary(): Promise<void> {
  await loadGapiScript();
  if (window.google?.picker) return;
  if (!pickerLibLoadPromise) {
    pickerLibLoadPromise = new Promise((resolve) => {
      window.gapi!.load('picker', () => resolve());
    });
  }
  await pickerLibLoadPromise;
}

/**
 * Opens Google's own file-picker UI, scoped to spreadsheets, authorized with the
 * current access token. Selecting a file here is what grants this app drive.file-level
 * access to it — there is no other way to connect to a pre-existing spreadsheet under
 * that narrow scope. Resolves to the chosen file's id, or null if the user cancels.
 */
export async function pickSpreadsheet(accessToken: string): Promise<string | null> {
  if (!PICKER_API_KEY) {
    throw new Error(
      'VITE_GOOGLE_PICKER_API_KEY is not set — add it to .env.local for local dev, or as a repo secret for CI.',
    );
  }
  await loadPickerLibrary();
  const picker = window.google!.picker!;

  return new Promise((resolve) => {
    const view = new picker.DocsView(picker.ViewId.SPREADSHEETS).setMimeTypes(
      'application/vnd.google-apps.spreadsheet',
    );
    const instance = new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(accessToken)
      .setDeveloperKey(PICKER_API_KEY)
      .setAppId(APP_ID)
      .setCallback((data) => {
        if (data.action === picker.Action.PICKED) {
          resolve(data.docs?.[0]?.id ?? null);
        } else if (data.action === picker.Action.CANCEL) {
          resolve(null);
        }
      })
      .build();
    instance.setVisible(true);
  });
}

export interface PickedFolder {
  id: string;
  name: string;
}

/**
 * Opens the same Picker UI scoped to folders instead of spreadsheets, for choosing
 * where a newly created "Budget App" folder should live. Selecting a folder here
 * grants this app drive.file-level access to just that folder, the same way picking
 * an existing spreadsheet does — browsing is not limited to folders the app already
 * created. Resolves to null if the user cancels (meaning: use Drive's top level).
 *
 * Google's own reference docs for DocsView don't spell out the exact combination that
 * makes a folder itself pickable (confirmed by reading them directly) — this combines
 * every folder-related flag they document: `setIncludeFolders(true)` (without it,
 * folders aren't listed as items at all per the docs), `setMimeTypes(...folder)`
 * (restricts what's selectable to folders), `setSelectFolderEnabled(true)` (lets a
 * folder be the selection instead of only ever being navigated into), and
 * `setParent('root')` (starts the browser at My Drive, not some other default tab).
 * If a folder still can't be selected after this, the flag this needs simply isn't
 * publicly documented — the fallback is to drop this feature and let the user move
 * the auto-created "Budget App" folder themselves afterward, directly in Drive's own
 * UI (which has no scope restrictions at all, since it's the user's own session).
 */
export async function pickFolder(accessToken: string): Promise<PickedFolder | null> {
  if (!PICKER_API_KEY) {
    throw new Error(
      'VITE_GOOGLE_PICKER_API_KEY is not set — add it to .env.local for local dev, or as a repo secret for CI.',
    );
  }
  await loadPickerLibrary();
  const picker = window.google!.picker!;

  return new Promise((resolve) => {
    const view = new picker.DocsView(picker.ViewId.FOLDERS)
      .setParent('root')
      .setIncludeFolders(true)
      .setMimeTypes('application/vnd.google-apps.folder')
      .setSelectFolderEnabled(true);
    const instance = new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(accessToken)
      .setDeveloperKey(PICKER_API_KEY)
      .setAppId(APP_ID)
      .setCallback((data) => {
        if (data.action === picker.Action.PICKED) {
          const doc = data.docs?.[0];
          resolve(doc ? { id: doc.id, name: doc.name ?? 'Untitled folder' } : null);
        } else if (data.action === picker.Action.CANCEL) {
          resolve(null);
        }
      })
      .build();
    instance.setVisible(true);
  });
}
