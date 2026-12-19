import React, { useMemo, useState } from 'react';
import type { AlertEvent, SamplePoint } from '../types/sonometer';
import { formatTimeShort, getZoneMeta } from '../utils/zoneHelpers';

interface LiveTimelineChartProps {
  samples: SamplePoint[];
  alerts?: AlertEvent[];
  lowThresholdDb: number;
  highThresholdDb: number;
  avgWindowSec: number;
  title?: string;
  emptyMessage?: string;
  compact?: boolean;
  className?: string;
}

const CHART_W = 720;
const PAD_L = 36;
const PAD_R = 12;
const PAD_T = 10;
const PAD_B = 22;
const Y_MIN = 30;
const Y_MAX = 105;

export const LiveTimelineChart: React.FC<LiveTimelineChartProps> = ({
  samples,
  alerts = [],
  lowThresholdDb,
  highThresholdDb,
  avgWindowSec,
  title = 'Historial reciente (últimos 90 s)',
  emptyMessage = 'Inicia el sonómetro para registrar la curva temporal de nivel sonoro.',
  compact = false,
  className = '',
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chartH = compact ? 155 : 220;
  const plotW = CHART_W - PAD_L - PAD_R;
  const plotH = chartH - PAD_T - PAD_B;

  const yToPx = (db: number) => {
    const clamped = Math.max(Y_MIN, Math.min(Y_MAX, db));
    const ratio = (clamped - Y_MIN) / (Y_MAX - Y_MIN);
    return PAD_T + plotH * (1 - ratio);
  };

  const xToPx = (idx: number, total: number) => {
    if (total <= 1) return PAD_L;
    return PAD_L + (idx / (total - 1)) * plotW;
  };

  const yHigh = yToPx(highThresholdDb);
  const yLow = yToPx(lowThresholdDb);

  const { instantPath, avgPath } = useMemo(() => {
    if (samples.length === 0) return { instantPath: '', avgPath: '' };
    const instPts: string[] = [];
    const avgPts: string[] = [];
    for (let i = 0; i < samples.length; i++) {
      const x = xToPx(i, samples.length).toFixed(1);
      const yInst = yToPx(samples[i].db).toFixed(1);
      const yAvg = yToPx(samples[i].avgDb).toFixed(1);
      instPts.push(`${i === 0 ? 'M' : 'L'} ${x} ${yInst}`);
      avgPts.push(`${i === 0 ? 'M' : 'L'} ${x} ${yAvg}`);
    }
    return { instantPath: instPts.join(' '), avgPath: avgPts.join(' ') };
  }, [samples, plotH]);

  const activeHover =
    hoverIdx !== null && samples[hoverIdx] ? samples[hoverIdx] : null;
  const activeHoverMeta = activeHover ? getZoneMeta(activeHover.zone) : null;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (samples.length < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * CHART_W;
    const clamped = Math.max(PAD_L, Math.min(PAD_L + plotW, relX));
    const ratio = (clamped - PAD_L) / plotW;
    const idx = Math.round(ratio * (samples.length - 1));
    setHoverIdx(Math.max(0, Math.min(samples.length - 1, idx)));
  };

  const yTicks = compact ? [40, 60, 80, 100] : [40, 55, 70, 85, 100];

  return (
    <section
      className={`rounded-2xl border border-slate-800 bg-[#0E1420] ${
        compact ? 'flex flex-col p-3.5 sm:p-4' : 'p-4 sm:p-5'
      } ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 shrink-0">
        <div className="flex items-center gap-2">
          <h2 className="text-xs sm:text-sm font-semibold text-slate-100">{title}</h2>
          <span className="font-mono text-[11px] text-slate-400">
            ({samples.length})
          </span>
        </div>

        {/* Crosshair HUD or Legend */}
        {activeHover && activeHoverMeta ? (
          <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
            <span className="text-slate-400">{formatTimeShort(activeHover.timestamp)}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-200">{activeHover.db.toFixed(1)}</span>
            <span aria-hidden="true" className="text-slate-600">/</span>
            <span className="text-sky-400">{activeHover.avgDb.toFixed(1)} dB</span>
            <span className={activeHoverMeta.textClass}>{activeHoverMeta.shortLabel}</span>
          </div>
        ) : (
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <span className="inline-block h-0.5 w-2.5 bg-slate-300" />
              Inst.
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-0.5 w-2.5 bg-sky-400" />
              Prom. ({avgWindowSec}s)
            </span>
          </div>
        )}
      </div>

      {samples.length === 0 ? (
        <div
          className={`flex items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-900/30 px-4 text-center text-xs sm:text-sm text-slate-400 ${
            compact ? 'flex-1 min-h-[110px]' : 'h-[200px]'
          }`}
        >
          {emptyMessage}
        </div>
      ) : (
        <div className={compact ? 'flex-1 min-h-0 w-full flex items-center' : 'w-full overflow-hidden'}>
          <svg
            viewBox={`0 0 ${CHART_W} ${chartH}`}
            className={`w-full cursor-crosshair select-none touch-none ${
              compact ? 'h-full max-h-[210px]' : 'h-auto'
            }`}
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoverIdx(null)}
          >
            {/* High Red Zone */}
            <rect
              x={PAD_L}
              y={PAD_T}
              width={plotW}
              height={Math.max(0, yHigh - PAD_T)}
              fill="#EF4444"
              fillOpacity="0.09"
            />
            {/* Ideal Green Zone */}
            <rect
              x={PAD_L}
              y={yHigh}
              width={plotW}
              height={Math.max(0, yLow - yHigh)}
              fill="#10B981"
              fillOpacity="0.11"
            />
            {/* Low Orange Zone */}
            <rect
              x={PAD_L}
              y={yLow}
              width={plotW}
              height={Math.max(0, PAD_T + plotH - yLow)}
              fill="#F59E0B"
              fillOpacity="0.09"
            />

            {/* Y Gridlines */}
            {yTicks.map((tick) => {
              const y = yToPx(tick);
              return (
                <g key={tick}>
                  <line
                    x1={PAD_L}
                    y1={y}
                    x2={PAD_L + plotW}
                    y2={y}
                    stroke="#1E293B"
                    strokeWidth="1"
                  />
                  <text
                    x={PAD_L - 6}
                    y={y}
                    textAnchor="end"
                    dominantBaseline="middle"
                    fill="#64748B"
                    fontSize="10"
                    className="font-mono"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Threshold Lines */}
            <line
              x1={PAD_L}
              y1={yHigh}
              x2={PAD_L + plotW}
              y2={yHigh}
              stroke="#EF4444"
              strokeOpacity="0.7"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />
            <line
              x1={PAD_L}
              y1={yLow}
              x2={PAD_L + plotW}
              y2={yLow}
              stroke="#F59E0B"
              strokeOpacity="0.7"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />

            {/* Instantaneous Polyline */}
            <path
              d={instantPath}
              fill="none"
              stroke="#CBD5E1"
              strokeOpacity="0.55"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />

            {/* Rolling Average Polyline */}
            <path
              d={avgPath}
              fill="none"
              stroke="#38BDF8"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />

            {/* Alert Markers along timeline */}
            {alerts.length > 0 &&
              samples.length > 1 &&
              alerts.map((al) => {
                const startT = samples[0].timestamp;
                const endT = samples[samples.length - 1].timestamp;
                if (al.timestamp < startT || al.timestamp > endT || endT === startT) return null;
                const ratio = (al.timestamp - startT) / (endT - startT);
                const x = PAD_L + ratio * plotW;
                return (
                  <circle
                    key={al.id}
                    cx={x}
                    cy={yToPx(al.avgDb)}
                    r="4"
                    fill={al.zone === 'high' ? '#EF4444' : '#F59E0B'}
                    stroke="#090D14"
                    strokeWidth="1.5"
                  />
                );
              })}

            {/* Interactive Crosshair */}
            {hoverIdx !== null && activeHover && (
              <g>
                <line
                  x1={xToPx(hoverIdx, samples.length)}
                  y1={PAD_T}
                  x2={xToPx(hoverIdx, samples.length)}
                  y2={PAD_T + plotH}
                  stroke="#94A3B8"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
                <circle
                  cx={xToPx(hoverIdx, samples.length)}
                  cy={yToPx(activeHover.avgDb)}
                  r="4.5"
                  fill="#38BDF8"
                  stroke="#090D14"
                  strokeWidth="1.5"
                />
              </g>
            )}

            {/* Start / End Time Labels */}
            <text
              x={PAD_L}
              y={chartH - 5}
              fill="#64748B"
              fontSize="10"
              className="font-mono"
            >
              {formatTimeShort(samples[0].timestamp)}
            </text>
            <text
              x={PAD_L + plotW}
              y={chartH - 5}
              textAnchor="end"
              fill="#64748B"
              fontSize="10"
              className="font-mono"
            >
              {formatTimeShort(samples[samples.length - 1].timestamp)}
            </text>
          </svg>
        </div>
      )}
    </section>
  );
};
