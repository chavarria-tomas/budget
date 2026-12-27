import { usePwaUpdate } from '../core/pwa/usePwaUpdate';

export default function UpdateBanner() {
  const { needRefresh, applyUpdate } = usePwaUpdate();

  if (!needRefresh) return null;

  return (
    <div className="update-banner">
      <span>A new version is available.</span>
      <button type="button" onClick={applyUpdate}>
        Reload
      </button>
    </div>
  );
}
