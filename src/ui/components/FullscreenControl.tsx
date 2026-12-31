import { Maximize2, Minimize2, Copy, X } from 'lucide-react';
import type { StudioBridge } from '../lib/bridge';
import type { StudioTab } from '../lib/types';

interface FullscreenControlProps {
  bridge: StudioBridge;
  activeTab: StudioTab;
  activeAppKey?: string | null;
}

export function FullscreenControl({ bridge, activeTab, activeAppKey }: FullscreenControlProps) {
  const label = bridge.canUseHostFullscreen || bridge.mode === 'standalone'
    ? 'Toggle fullscreen'
    : 'Open fullscreen in browser';

  const handleToggleFullscreen = () => {
    void bridge.fullscreenOrPopOut({
      view: activeTab,
      appKey: activeAppKey ?? undefined,
    });
  };

  return (
    <div className="os-fs-wrap">
      <button
        type="button"
        className="os-btn os-btn-ghost"
        onClick={handleToggleFullscreen}
        aria-label={label}
        title={label}
      >
        {bridge.isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        <span>{bridge.isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
      </button>

      {bridge.copyableUrl && (
        <div className="os-copy-popover" role="status">
          <span className="os-copy-label">{bridge.fullscreenError || 'Standalone URL:'}</span>
          <code>{bridge.copyableUrl}</code>
          <button
            type="button"
            className="os-btn os-btn-sm"
            onClick={() => void navigator.clipboard?.writeText(bridge.copyableUrl || '')}
            aria-label="Copy standalone URL"
          >
            <Copy size={13} /> Copy
          </button>
          <button
            type="button"
            className="os-btn os-btn-sm os-btn-ghost"
            onClick={() => bridge.setCopyableUrl(null)}
            aria-label="Dismiss URL"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
