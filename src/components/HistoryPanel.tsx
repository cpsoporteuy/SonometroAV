import React, { useState } from 'react';
import { Download, Save, Trash2 } from 'lucide-react';
import type { AlertEvent, SamplePoint, SavedSession } from '../types/sonometer';
import { formatDateTime, formatDuration, formatTimeShort } from '../utils/zoneHelpers';
import { LiveTimelineChart } from './LiveTimelineChart';

interface HistoryPanelProps {
  isActive: boolean;
  currentSamples: SamplePoint[];
  currentAlerts: AlertEvent[];
  lowThresholdDb: number;
  highThresholdDb: number;
  avgWindowSec: number;
  sessions: SavedSession[];
  onSaveCurrentSession: (name: string) => SavedSession | null;
  onDeleteSession: (id: string) => void;
  onClearAllSessions: () => void;
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  isActive,
  currentSamples,
  currentAlerts,
  lowThresholdDb,
  highThresholdDb,
  avgWindowSec,
  sessions,
  onSaveCurrentSession,
  onDeleteSession,
  onClearAllSessions,
}) => {
  const [sessionName, setSessionName] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(sessions[0]?.id ?? null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const selectedSession =
    sessions.find((s) => s.id === selectedId) ?? sessions[0] ?? null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = onSaveCurrentSession(sessionName);
    if (saved) {
      setSelectedId(saved.id);
      setSessionName('');
      setSaveNotice(`Sesión "${saved.name}" guardada en el historial.`);
      window.setTimeout(() => setSaveNotice(null), 3500);
    }
  };

  const exportSessionCSV = (session: SavedSession) => {
    const header = 'timestamp_iso,hora,db_instantaneo,db_promedio,zona\n';
    const rows = session.samples
      .map((s) => {
        const iso = new Date(s.timestamp).toISOString();
        const hora = formatTimeShort(s.timestamp);
        const zonaLabel =
          s.zone === 'ideal' ? 'Verde_Ideal' : s.zone === 'low' ? 'Naranja_Bajo' : 'Rojo_Alto';
        return `${iso},${hora},${s.db.toFixed(1)},${s.avgDb.toFixed(1)},${zonaLabel}`;
      })
      .join('\n');
    const safeName = session.name.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();
    downloadFile(`${safeName || 'sonometro_av'}.csv`, header + rows, 'text/csv;charset=utf-8');
  };

  const exportSessionJSON = (session: SavedSession) => {
    const safeName = session.name.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();
    downloadFile(
      `${safeName || 'sonometro_av'}.json`,
      JSON.stringify(session, null, 2),
      'application/json'
    );
  };

  return (
    <div className="space-y-6">
      {/* Save Current Active Recording */}
      {currentSamples.length >= 2 && (
        <form
          onSubmit={handleSave}
          className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#0E1420] p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex-1">
            <label htmlFor="session-name-input" className="block text-xs font-medium text-slate-300">
              {isActive ? 'Captura en curso' : 'Última captura lista'} ({currentSamples.length} muestras · {currentAlerts.length} alertas)
            </label>
            <input
              id="session-name-input"
              type="text"
              value={sessionName}
              onChange={(e) => setSessionName(e.target.value)}
              placeholder="Ej. Auditorio Principal · Ponencia inaugural"
              className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
          >
            <Save className="h-4 w-4" />
            Guardar en historial
          </button>
        </form>
      )}

      {saveNotice && (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-2.5 text-xs font-medium text-emerald-300">
          {saveNotice}
        </div>
      )}

      {/* Main Split: Sessions List & Selected Session Inspector */}
      {sessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-[#0E1420] px-6 py-14 text-center">
          <h2 className="text-base font-semibold text-slate-200">
            Aún no hay sesiones guardadas en el historial
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
            Cuando inicies el monitoreo con micrófono o simulador y lo detengas (o pulses Guardar en historial), la curva de ruido y todas las alertas quedarán registradas aquí.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sessions List (4 cols) */}
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-semibold text-slate-100">
                Sesiones registradas ({sessions.length})
              </h2>
              <button
                type="button"
                onClick={onClearAllSessions}
                className="text-xs font-medium text-slate-400 hover:text-rose-400 transition-colors"
              >
                Limpiar todo
              </button>
            </div>

            <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
              {sessions.map((s) => {
                const isSelected = selectedSession?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedId(s.id)}
                    className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                      isSelected
                        ? 'border-emerald-500/50 bg-emerald-500/10'
                        : 'border-slate-800 bg-[#0E1420] hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100 truncate">
                        {s.name}
                      </span>
                      <span className="font-mono text-xs font-semibold text-slate-200 shrink-0">
                        {s.avgDb.toFixed(1)} dB
                      </span>
                    </div>

                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                      <span>{formatDateTime(s.startedAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{formatDuration(s.durationSec)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{s.alertCount} alertas</span>
                    </div>

                    {/* Proportional 3-color time bar */}
                    <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        style={{ width: `${s.pctLow}%` }}
                        className="bg-amber-500"
                        title={`Bajo: ${s.pctLow}%`}
                      />
                      <div
                        style={{ width: `${s.pctIdeal}%` }}
                        className="bg-emerald-500"
                        title={`Ideal: ${s.pctIdeal}%`}
                      />
                      <div
                        style={{ width: `${s.pctHigh}%` }}
                        className="bg-rose-500"
                        title={`Alto: ${s.pctHigh}%`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Session Details (8 cols) */}
          {selectedSession && (
            <div className="lg:col-span-8 space-y-4">
              <div className="rounded-2xl border border-slate-800 bg-[#0E1420] p-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-100">
                      {selectedSession.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      {formatDateTime(selectedSession.startedAt)} · Duración{' '}
                      <span className="font-mono text-slate-200">
                        {formatDuration(selectedSession.durationSec)}
                      </span>{' '}
                      · Rango verde {selectedSession.lowThresholdDb}–{selectedSession.highThresholdDb} dB
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => exportSessionCSV(selectedSession)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => exportSessionJSON(selectedSession)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteSession(selectedSession.id);
                        setSelectedId(null);
                      }}
                      aria-label="Eliminar sesión"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Eliminar
                    </button>
                  </div>
                </div>

                {/* KPI Strip */}
                <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-5">
                  <div>
                    <div className="text-[11px] text-slate-400">Promedio</div>
                    <div className="mt-0.5 font-mono text-xl font-semibold text-slate-100">
                      {selectedSession.avgDb.toFixed(1)} dB
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Mínimo / Máximo</div>
                    <div className="mt-0.5 font-mono text-xl font-semibold text-slate-100">
                      {selectedSession.minDb.toFixed(0)} / {selectedSession.maxDb.toFixed(0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-emerald-400">Verde · Ideal</div>
                    <div className="mt-0.5 font-mono text-xl font-semibold text-emerald-400">
                      {selectedSession.pctIdeal}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-amber-400">Naranja · Bajo</div>
                    <div className="mt-0.5 font-mono text-xl font-semibold text-amber-400">
                      {selectedSession.pctLow}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-rose-400">Rojo · Alto</div>
                    <div className="mt-0.5 font-mono text-xl font-semibold text-rose-400">
                      {selectedSession.pctHigh}%
                    </div>
                  </div>
                </div>
              </div>

              {/* Session Timeline Chart */}
              <LiveTimelineChart
                samples={selectedSession.samples}
                alerts={selectedSession.alerts}
                lowThresholdDb={selectedSession.lowThresholdDb}
                highThresholdDb={selectedSession.highThresholdDb}
                avgWindowSec={selectedSession.avgWindowSec}
                title="Curva acústica de la sesión"
              />

              {/* Session Alert Events Log */}
              <div className="rounded-2xl border border-slate-800 bg-[#0E1420] p-5">
                <h4 className="text-sm font-semibold text-slate-100">
                  Registro de alertas por promedio ({selectedSession.alerts.length})
                </h4>
                {selectedSession.alerts.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-400">
                    Sin excursiones sostenidas fuera del rango ideal durante esta sesión.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-800/80 max-h-60 overflow-y-auto">
                    {selectedSession.alerts.map((al) => (
                      <div
                        key={al.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`font-mono font-semibold ${
                              al.zone === 'high' ? 'text-rose-400' : 'text-amber-400'
                            }`}
                          >
                            {al.zone === 'high' ? 'ROJO ALTO' : 'NARANJA BAJO'}
                          </span>
                          <span className="text-slate-300 truncate">{al.message}</span>
                        </div>
                        <span className="font-mono text-slate-400 shrink-0">
                          {formatTimeShort(al.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Current Live Alerts Feed when monitoring */}
      {currentAlerts.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-[#0E1420] p-5">
          <h3 className="text-sm font-semibold text-slate-100">
            Alertas de la sesión activa ({currentAlerts.length})
          </h3>
          <div className="mt-3 divide-y divide-slate-800/80 max-h-52 overflow-y-auto">
            {currentAlerts.map((al) => (
              <div key={al.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`font-mono font-semibold shrink-0 ${
                      al.zone === 'high' ? 'text-rose-400' : 'text-amber-400'
                    }`}
                  >
                    {al.avgDb.toFixed(1)} dB
                  </span>
                  <span className="text-slate-300 truncate">{al.message}</span>
                </div>
                <span className="font-mono text-slate-400 shrink-0">
                  {formatTimeShort(al.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hidden reference to keep prop usage clean */}
      <span className="sr-only">
        Umbrales actuales {lowThresholdDb} a {highThresholdDb} dB, promedio {avgWindowSec} s.
      </span>
    </div>
  );
};
