import PinSettings from './PinSettings';
import CsvSettings from '../csv/CsvSettings';
import SyncSettings from './SyncSettings';
import CurrencySettings from './CurrencySettings';

export default function SettingsPage() {
  return (
    <div>
      <h1>Settings</h1>
      <SyncSettings />
      <CurrencySettings />
      <PinSettings />
      <CsvSettings />
    </div>
  );
}
