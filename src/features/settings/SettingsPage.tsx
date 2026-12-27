import PinSettings from './PinSettings';
import CsvSettings from '../csv/CsvSettings';

export default function SettingsPage() {
  return (
    <div>
      <h1>Settings</h1>
      <PinSettings />
      <CsvSettings />
      <h2>Sync</h2>
      <p className="hint">Google Sheets sync connection lands here later.</p>
    </div>
  );
}
