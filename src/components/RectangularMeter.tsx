import React from 'react';
import { AlertTriangle, CheckCircle2, Volume1 } from 'lucide-react';
import type { ZoneType } from '../types/sonometer';
import { formatDuration, getZoneMeta } from '../utils/zoneHelpers';

interface RectangularMeterProps {
  isActive: boolean;
  currentDb: number;
  rollingAvgDb: number;
  elapsedSec: number;
  avgWindowSec: number;
  lowThresholdDb: number;
  highThresholdDb: number;
  currentZone: ZoneType;
  avgZone: ZoneType;
}

const MIN_SCALE = 30;
const MAX_SCALE = 105;

function dbToPct(db: number): number {
  const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, db));
  return ((clamped - MIN_SCALE) / (MAX_SCALE - MIN_SCALE)) * 100;
}

export const RectangularMeter: React.FC<RectangularMeterProps> = ({
  isActive,
  currentDb,
  rollingAvgDb,
  elapsedSec,
  avgWindowSec,
  lowThresholdDb,
  highThresholdDb,
  currentZone,
  avgZone,
}) => {
  const meta = getZoneMeta(isActive ? currentZone : 'ideal');
  const avgMeta = getZoneMeta(isActive ? avgZone : 'ideal');

  const lowPct = dbToPct(lowThresholdDb);
  const highPct = dbToPct(highThresholdDb);
  const fillPct = isActive ? dbToPct(currentDb) : 0;
  const avgPct = isActive ? dbToPct(rollingAvgDb) : 0;

  const renderZoneIcon = (z: ZoneType) => {
    if (z === 'low') return <Volume1 className="h-4 w-4 sm:h-5 sm:w-5" />;
    if (z === 'high') return <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5" />;
    return <CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5" />;
  };

  return (
    <section
      aria-label="Indicador rectangular de nivel sonoro"
      className={`shrink-0 rounded-2xl border bg-[#0E1420] p-3.5 sm:p-5 transition-colors duration-150 ${
        isActive ? meta.borderClass : 'border-slate-800'
      }`}
    >
      {/* Readout Header: Big dB + Zone Status + Rolling Average */}
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5">
            <span
              className={`font-mono text-4xl sm:text-5xl font-bold leading-none tracking-tight tabular-nums ${
                isActive ? 'text-slate-50' : 'text-slate-500'
              }`}
            >
              {isActive ? currentDb.toFixed(1) : '--.-'}
            </span>
            <span className="font-mono text-xs sm:text-sm font-medium text-slate-400">dB</span>
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <span className={isActive ? meta.textClass : 'text-slate-500'}>
              {renderZoneIcon(isActive ? currentZone : 'ideal')}
            </span>
            <span
              className={`text-xs sm:text-sm font-semibold truncate ${
                isActive ? meta.textClass : 'text-slate-400'
              }`}
            >
              {isActive ? meta.label : 'Sonómetro en espera'}
            </span>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-[11px] text-slate-400">
            Prom. {avgWindowSec} s
          </div>
          <div
            className={`font-mono text-lg sm:text-2xl font-semibold leading-tight tabular-nums ${
              isActive ? avgMeta.textClass : 'text-slate-500'
            }`}
          >
            {isActive ? `${rollingAvgDb.toFixed(1)} dB` : '--.- dB'}
          </div>
          {isActive && (
            <div className="font-mono text-[11px] text-slate-400">
              {formatDuration(elapsedSec)}
            </div>
          )}
        </div>
      </div>

      {/* Rectangular Horizontal Bar Meter */}
      <div className="mt-3 sm:mt-4">
        <div
          role="meter"
          aria-valuemin={MIN_SCALE}
          aria-valuemax={MAX_SCALE}
          aria-valuenow={isActive ? Math.round(currentDb) : 0}
          aria-label="Barra rectangular de nivel sonoro"
          className="relative h-10 sm:h-12 w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900/90"
        >
          {/* Zone reference background bands */}
          <div
            className="absolute inset-y-0 left-0 bg-amber-500/12"
            style={{ width: `${lowPct}%` }}
          />
          <div
            className="absolute inset-y-0 bg-emerald-500/14"
            style={{ left: `${lowPct}%`, width: `${Math.max(2, highPct - lowPct)}%` }}
          />
          <div
            className="absolute inset-y-0 right-0 bg-rose-500/12"
            style={{ left: `${highPct}%` }}
          />

          {/* Active rectangular level bar */}
          <div
            className="absolute inset-y-1 left-1 rounded-lg transition-[width,background-color] duration-100 ease-out"
            style={{
              width: `calc(${fillPct}% - ${fillPct > 2 ? '4px' : '0px'})`,
              backgroundColor: isActive ? meta.colorHex : 'transparent',
            }}
          />

          {/* Subtle LED segment grid overlay */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to right, transparent, transparent 12px, rgba(9, 13, 20, 0.55) 12px, rgba(9, 13, 20, 0.55) 15px)',
            }}
          />

          {/* Threshold Divider Lines */}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 w-0.5 bg-amber-400/80"
            style={{ left: `${lowPct}%` }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-y-0 w-0.5 bg-rose-400/80"
            style={{ left: `${highPct}%` }}
          />

          {/* Rolling Average Vertical Needle Marker */}
          {isActive && (
            <div
              aria-hidden="true"
              className="absolute inset-y-0 w-1 -translate-x-1/2 bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)] transition-[left] duration-150"
              style={{ left: `${avgPct}%` }}
            />
          )}
        </div>

        {/* Scale & Threshold Labels below bar */}
        <div className="relative mt-1.5 h-4 font-mono text-[10px] sm:text-[11px] text-slate-400">
          <span className="absolute left-0">{MIN_SCALE}</span>
          <span
            className="absolute -translate-x-1/2 text-amber-400"
            style={{ left: `${lowPct}%` }}
          >
            {lowThresholdDb} dB
          </span>
          <span
            className="absolute -translate-x-1/2 text-rose-400"
            style={{ left: `${highPct}%` }}
          >
            {highThresholdDb} dB
          </span>
          <span className="absolute right-0">{MAX_SCALE}</span>
        </div>

        {/* Concise Single-Line Color Key */}
        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400 truncate">
          <div className="flex items-center gap-2 truncate">
            <span className="text-amber-400">Bajo &lt;{lowThresholdDb}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-400">
              Ideal {lowThresholdDb}–{highThresholdDb}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-rose-400">Alto &gt;{highThresholdDb}</span>
          </div>
          {isActive && (
            <span className="text-sky-400 shrink-0 hidden sm:inline">
              Línea azul: Prom. {avgWindowSec} s
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
