import React from 'react';
import { AlertTriangle, Volume1 } from 'lucide-react';
import type { ActiveVisualAlert } from '../hooks/useAudioSonometer';
import { formatTimeShort } from '../utils/zoneHelpers';

interface AlertBannerProps {
  activeVisualAlert: ActiveVisualAlert | null;
}

export const AlertBanner: React.FC<AlertBannerProps> = ({ activeVisualAlert }) => {
  if (!activeVisualAlert) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`shrink-0 flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 sm:px-4 sm:py-2.5 ${
        activeVisualAlert.zone === 'high'
          ? 'border-rose-500/60 bg-rose-500/15 text-rose-100'
          : 'border-amber-500/60 bg-amber-500/15 text-amber-100'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
            activeVisualAlert.zone === 'high'
              ? 'bg-rose-500 text-slate-950'
              : 'bg-amber-500 text-slate-950'
          }`}
        >
          {activeVisualAlert.zone === 'high' ? (
            <AlertTriangle className="h-4 w-4" />
          ) : (
            <Volume1 className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold truncate">
            <span>
              {activeVisualAlert.zone === 'high' ? 'Audio muy alto' : 'Audio muy bajo'}
            </span>
            <span className="font-mono opacity-90">
              Prom. {activeVisualAlert.windowSec}s: {activeVisualAlert.avgDb.toFixed(1)} dB
            </span>
          </div>
          <p className="text-[11px] opacity-90 truncate">{activeVisualAlert.message}</p>
        </div>
      </div>

      <span className="font-mono text-[11px] whitespace-nowrap shrink-0 opacity-85 hidden sm:inline">
        {formatTimeShort(activeVisualAlert.startedAt)}
      </span>
    </div>
  );
};
