import React, { useEffect } from 'react';
import {
  Bell,
  Mic,
  Minus,
  PictureInPicture2,
  Play,
  Plus,
  Smartphone,
  X,
} from 'lucide-react';
import type { MicPermissionState } from '../hooks/useAudioSonometer';
import type { FloatingMode } from '../hooks/useFloatingMeter';
import type { NotificationPermissionState } from '../hooks/usePersistentNotification';
import {
  AUDITORIUM_PRESETS,
  type AudioSourceMode,
  type SimulatorScenario,
  type SonometerConfig,
} from '../types/sonometer';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: SonometerConfig;
  sourceMode: AudioSourceMode;
  simulatorScenario: SimulatorScenario;
  micPermission: MicPermissionState;
  notificationPermission: NotificationPermissionState;
  notificationError: string | null;
  isInIframe: boolean;
  floatingMode: FloatingMode;
  wakeLockActive: boolean;
  onUpdateConfig: (patch: Partial<SonometerConfig>) => void;
  onRequestMicPermission: () => void;
  onRequestNotificationPermission: () => void;
  onToggleFloatingWindow: () => void;
  onStartSimulator: (scenario: SimulatorScenario) => void;
  onChangeSimulatorScenario: (scenario: SimulatorScenario) => void;
}

const AVG_WINDOW_OPTIONS = [2, 3, 4, 5, 8, 12];

function formatPermLabel(state: string): { text: string; tone: string } {
  if (state === 'granted') return { text: 'Concedido', tone: 'text-emerald-400' };
  if (state === 'denied') return { text: 'Denegado', tone: 'text-rose-400' };
  if (state === 'unsupported') return { text: 'No soportado', tone: 'text-slate-500' };
  return { text: 'Pendiente', tone: 'text-amber-400' };
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  config,
  sourceMode,
  simulatorScenario,
  micPermission,
  notificationPermission,
  notificationError,
  isInIframe,
  floatingMode,
  wakeLockActive,
  onUpdateConfig,
  onRequestMicPermission,
  onRequestNotificationPermission,
  onToggleFloatingWindow,
  onStartSimulator,
  onChangeSimulatorScenario,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const micStatus = formatPermLabel(micPermission);
  const notifStatus = formatPermLabel(notificationPermission);

  const applyPreset = (presetId: string) => {
    const preset = AUDITORIUM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onUpdateConfig({
      lowThresholdDb: preset.lowThresholdDb,
      highThresholdDb: preset.highThresholdDb,
      avgWindowSec: preset.avgWindowSec,
    });
  };

  const handleSimulatorSelect = (scenario: SimulatorScenario) => {
    if (sourceMode === 'simulator') {
      onChangeSimulatorScenario(scenario);
    } else {
      onStartSimulator(scenario);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-slate-800 bg-[#0E1420] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 id="settings-modal-title" className="text-base font-semibold text-slate-100">
            Configuración del Sonómetro AV
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Options Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* 1. Permisos y Ventana Flotante */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Permisos y ventana flotante
            </h3>

            {/* Micrófono */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <Mic className="h-4 w-4 text-slate-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-100">Permiso de micrófono</div>
                  <div className={`text-xs ${micStatus.tone}`}>{micStatus.text}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={onRequestMicPermission}
                className="min-h-[40px] rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-white whitespace-nowrap shrink-0"
              >
                {micPermission === 'granted' ? 'Verificar' : 'Permitir micrófono'}
              </button>
            </div>

            {/* Notificaciones en barra */}
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Bell className="h-4 w-4 text-slate-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-100">
                      Alertas en barra de notificaciones
                    </div>
                    <div className={`text-xs ${notifStatus.tone}`}>{notifStatus.text}</div>
                  </div>
                </div>

                {notificationPermission !== 'granted' ? (
                  <button
                    type="button"
                    onClick={onRequestNotificationPermission}
                    className="min-h-[40px] rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-white whitespace-nowrap shrink-0"
                  >
                    Permitir alertas
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        persistentNotificationEnabled: !config.persistentNotificationEnabled,
                      })
                    }
                    className={`min-h-[40px] rounded-xl border px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
                      config.persistentNotificationEnabled
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-700 bg-slate-800 text-slate-300'
                    }`}
                  >
                    {config.persistentNotificationEnabled ? 'Activa en barra' : 'Pausada'}
                  </button>
                )}
              </div>
              {notificationError && (
                <div className="space-y-2">
                  <p className="text-xs text-amber-300">{notificationError}</p>
                  {isInIframe && (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      Abrir en pestaña independiente
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Ventana flotante */}
            <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <PictureInPicture2 className="h-4 w-4 text-slate-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-100">Ventana flotante (PiP)</div>
                    <div className="text-xs text-slate-400">
                      Mantiene la barra de color visible sobre otras apps
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleFloatingWindow}
                  className={`min-h-[40px] rounded-xl border px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    floatingMode !== 'none'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
                  }`}
                >
                  {floatingMode !== 'none' ? 'Cerrar flotante' : 'Abrir flotante'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => onUpdateConfig({ autoStartFloating: !config.autoStartFloating })}
                className="flex w-full min-h-[38px] items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/50 px-3 py-2 text-left"
              >
                <span className="text-xs text-slate-300">
                  Iniciar automáticamente en modo flotante
                </span>
                <span
                  className={`font-mono text-xs font-semibold ${
                    config.autoStartFloating ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                >
                  {config.autoStartFloating ? 'SÍ' : 'NO'}
                </span>
              </button>
            </div>
          </section>

          {/* 2. Rangos de Color y Promedio */}
          <section className="space-y-4 border-t border-slate-800 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Rangos para discurso (dB)
              </h3>
              <span className="font-mono text-xs text-emerald-400">
                Verde {config.lowThresholdDb}–{config.highThresholdDb} dB
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {AUDITORIUM_PRESETS.map((preset) => {
                const isSelected =
                  config.lowThresholdDb === preset.lowThresholdDb &&
                  config.highThresholdDb === preset.highThresholdDb;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-emerald-500/50 bg-emerald-500/12 text-slate-100'
                        : 'border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{preset.name}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                      {preset.lowThresholdDb}–{preset.highThresholdDb} dB · {preset.avgWindowSec} s
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Umbral Bajo */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="cfg-low-th" className="text-xs font-medium text-amber-300">
                  Umbral Bajo (Naranja debajo de)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Disminuir umbral bajo"
                    onClick={() =>
                      onUpdateConfig({ lowThresholdDb: Math.max(35, config.lowThresholdDb - 1) })
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-14 text-center font-mono text-sm font-semibold text-slate-100">
                    {config.lowThresholdDb} dB
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar umbral bajo"
                    onClick={() =>
                      onUpdateConfig({ lowThresholdDb: Math.min(80, config.lowThresholdDb + 1) })
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <input
                id="cfg-low-th"
                type="range"
                min={35}
                max={80}
                value={config.lowThresholdDb}
                onChange={(e) => onUpdateConfig({ lowThresholdDb: Number(e.target.value) })}
                className="av-slider w-full"
              />
            </div>

            {/* Umbral Alto */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="cfg-high-th" className="text-xs font-medium text-rose-300">
                  Umbral Alto (Rojo encima de)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Disminuir umbral alto"
                    onClick={() =>
                      onUpdateConfig({ highThresholdDb: Math.max(50, config.highThresholdDb - 1) })
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-14 text-center font-mono text-sm font-semibold text-slate-100">
                    {config.highThresholdDb} dB
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar umbral alto"
                    onClick={() =>
                      onUpdateConfig({ highThresholdDb: Math.min(100, config.highThresholdDb + 1) })
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <input
                id="cfg-high-th"
                type="range"
                min={50}
                max={100}
                value={config.highThresholdDb}
                onChange={(e) => onUpdateConfig({ highThresholdDb: Number(e.target.value) })}
                className="av-slider w-full"
              />
            </div>

            {/* Ventana de Promedio */}
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">Segundos de promedio para alerta</span>
                <span className="font-mono text-sky-400">{config.avgWindowSec} s</span>
              </div>
              <div className="mt-2 grid grid-cols-6 gap-1 rounded-xl bg-slate-900 p-1">
                {AVG_WINDOW_OPTIONS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => onUpdateConfig({ avgWindowSec: sec })}
                    className={`min-h-[36px] rounded-lg font-mono text-xs font-medium transition-colors ${
                      config.avgWindowSec === sec
                        ? 'bg-slate-100 text-slate-950'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 3. Calibración y Comportamiento */}
          <section className="space-y-4 border-t border-slate-800 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Calibración y sistema
              </h3>
              <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ responseMode: 'fast' })}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    config.responseMode === 'fast'
                      ? 'bg-slate-100 text-slate-950'
                      : 'text-slate-400'
                  }`}
                >
                  Rápida
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ responseMode: 'slow' })}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    config.responseMode === 'slow'
                      ? 'bg-slate-100 text-slate-950'
                      : 'text-slate-400'
                  }`}
                >
                  Lenta
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="cfg-cal" className="font-medium text-slate-300">
                  Ajuste de calibración del micrófono
                </label>
                <span className="font-mono font-semibold text-slate-100">
                  {config.calibrationTrimDb >= 0
                    ? `+${config.calibrationTrimDb}`
                    : config.calibrationTrimDb}{' '}
                  dB
                </span>
              </div>
              <input
                id="cfg-cal"
                type="range"
                min={-25}
                max={25}
                value={config.calibrationTrimDb}
                onChange={(e) => onUpdateConfig({ calibrationTrimDb: Number(e.target.value) })}
                className="av-slider mt-2 w-full"
              />
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onUpdateConfig({ vibrateOnAlert: !config.vibrateOnAlert })}
                className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-slate-800 bg-slate-900/40 px-3.5 py-2.5 text-left"
              >
                <div className="flex items-center gap-2.5">
                  <Smartphone className="h-4 w-4 text-slate-400" />
                  <span className="text-xs font-medium text-slate-100">
                    Vibración en alerta (móvil)
                  </span>
                </div>
                <span
                  className={`font-mono text-xs font-semibold ${
                    config.vibrateOnAlert ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                >
                  {config.vibrateOnAlert ? 'SÍ' : 'NO'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateConfig({ keepScreenAwake: !config.keepScreenAwake })}
                className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-slate-800 bg-slate-900/40 px-3.5 py-2.5 text-left"
              >
                <span className="text-xs font-medium text-slate-100">
                  Mantener pantalla encendida {wakeLockActive ? '(activo)' : ''}
                </span>
                <span
                  className={`font-mono text-xs font-semibold ${
                    config.keepScreenAwake ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                >
                  {config.keepScreenAwake ? 'SÍ' : 'NO'}
                </span>
              </button>
            </div>
          </section>

          {/* 4. Simulador de Prueba AV */}
          <section className="space-y-2.5 border-t border-slate-800 pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Simulador de prueba (sin micrófono)
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'dynamic_test' as const, label: 'Ciclo 3 colores' },
                { id: 'speech_ideal' as const, label: 'Verde · Ideal' },
                { id: 'speech_low' as const, label: 'Naranja · Bajo' },
                { id: 'speech_high' as const, label: 'Rojo · Alto' },
              ].map((item) => {
                const active = sourceMode === 'simulator' && simulatorScenario === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSimulatorSelect(item.id)}
                    className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                      active
                        ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <Play className="h-3 w-3" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 5. PWA Install */}
          <div className="flex items-center justify-between border-t border-slate-800 pt-4">
            <span className="text-xs text-slate-400">Instalación como app</span>
            <PWAInstallButton />
          </div>
        </div>
      </div>
    </div>
  );
};
