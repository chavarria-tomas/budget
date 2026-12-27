import PinSettings from './PinSettings';
import CsvSettings from '../csv/CsvSettings';
import SyncSettings from './SyncSettings';

export default function SettingsPage() {
  return (
    <div>
      <h1>Settings</h1>
      <SyncSettings />
      <PinSettings />
      <CsvSettings />
    </div>
  );
}
