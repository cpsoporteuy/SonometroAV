import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  ExternalLink,
  History,
  Mic,
  PictureInPicture2,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { AlertBanner } from './components/AlertBanner';
import { HistoryPanel } from './components/HistoryPanel';
import { LiveTimelineChart } from './components/LiveTimelineChart';
import { OfflineIndicator } from './components/PWAInstallButton';
import { RectangularMeter } from './components/RectangularMeter';
import { SettingsModal } from './components/SettingsModal';
import { useAudioSonometer } from './hooks/useAudioSonometer';
import { useFloatingMeter } from './hooks/useFloatingMeter';
import { usePersistentNotification } from './hooks/usePersistentNotification';
import { getZoneMeta } from './utils/zoneHelpers';

export default function App() {
  const [view, setView] = useState<'monitor' | 'history'>('monitor');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [awaitingFloatingGesture, setAwaitingFloatingGesture] = useState(false);

  const {
    permission: notificationPermission,
    notificationError,
    isInIframe,
    requestPermission: requestNotificationPermission,
    syncPersistentLiveNotification,
    pushThresholdAlertNotification,
    clearNotifications,
  } = usePersistentNotification();

  const {
    floatingMode,
    floatingNotice,
    openFloating,
    closeFloating,
    syncFloatingMeter,
  } = useFloatingMeter();

  const {
    config,
    updateConfig,
    sessions,
    saveCurrentSession,
    deleteSession,
    clearAllSessions,
    sourceMode,
    simulatorScenario,
    changeSimulatorScenario,
    micPermission,
    micError,
    currentDb,
    rollingAvgDb,
    elapsedSec,
    currentZone,
    avgZone,
    liveHistory,
    sessionSamples,
    sessionAlerts,
    activeVisualAlert,
    wakeLockActive,
    requestMicrophonePermission,
    startMicrophone,
    startSimulator,
    stopMonitoring,
  } = useAudioSonometer({
    onLiveTelemetry: (telemetry) => {
      syncPersistentLiveNotification(telemetry);
      syncFloatingMeter({
        isActive: telemetry.isActive,
        db: telemetry.db,
        avgDb: telemetry.avgDb,
        zone: telemetry.zone,
        avgZone: telemetry.avgZone,
        lowThresholdDb: telemetry.config.lowThresholdDb,
        highThresholdDb: telemetry.config.highThresholdDb,
        avgWindowSec: telemetry.config.avgWindowSec,
      });
    },
    onAlertTriggered: (alert) => {
      pushThresholdAlertNotification(alert, config.persistentNotificationEnabled);
    },
    onStopCleanup: () => {
      clearNotifications();
      syncFloatingMeter({
        isActive: false,
        db: 0,
        avgDb: 0,
        zone: 'ideal',
        avgZone: 'ideal',
        lowThresholdDb: config.lowThresholdDb,
        highThresholdDb: config.highThresholdDb,
        avgWindowSec: config.avgWindowSec,
      });
    },
  });

  const isActive = sourceMode !== 'idle';
  const didBootRef = useRef(false);
  const userToggledFloatingRef = useRef(false);
  const latestTelemetryRef = useRef({
    isActive,
    db: currentDb,
    avgDb: rollingAvgDb,
    zone: currentZone,
    avgZone,
    lowThresholdDb: config.lowThresholdDb,
    highThresholdDb: config.highThresholdDb,
    avgWindowSec: config.avgWindowSec,
  });

  latestTelemetryRef.current = {
    isActive,
    db: currentDb,
    avgDb: rollingAvgDb,
    zone: currentZone,
    avgZone,
    lowThresholdDb: config.lowThresholdDb,
    highThresholdDb: config.highThresholdDb,
    avgWindowSec: config.avgWindowSec,
  };

  useEffect(() => {
    if (didBootRef.current) return;
    didBootRef.current = true;

    startMicrophone({ silentAutoStart: true });

    if (config.autoStartFloating) {
      openFloating(latestTelemetryRef.current, { autoAttempt: true }).then((res) => {
        if (res === 'needs-gesture') {
          setAwaitingFloatingGesture(true);
        }
      });
    }
  }, [config.autoStartFloating, openFloating, startMicrophone]);

  useEffect(() => {
    if (!awaitingFloatingGesture || userToggledFloatingRef.current) return;

    const launchOnGesture = () => {
      setAwaitingFloatingGesture(false);
      if (userToggledFloatingRef.current || !config.autoStartFloating) return;
      openFloating(latestTelemetryRef.current, { autoAttempt: true });
    };

    window.addEventListener('pointerup', launchOnGesture, { once: true });
    window.addEventListener('keydown', launchOnGesture, { once: true });
    return () => {
      window.removeEventListener('pointerup', launchOnGesture);
      window.removeEventListener('keydown', launchOnGesture);
    };
  }, [awaitingFloatingGesture, config.autoStartFloating, openFloating]);

  useEffect(() => {
    syncFloatingMeter(latestTelemetryRef.current);
  }, [
    avgZone,
    config.avgWindowSec,
    config.highThresholdDb,
    config.lowThresholdDb,
    currentDb,
    currentZone,
    isActive,
    rollingAvgDb,
    syncFloatingMeter,
  ]);

  const handleEnableNotifications = async () => {
    const granted = await requestNotificationPermission();
    if (granted) {
      updateConfig({ persistentNotificationEnabled: true });
    }
  };

  const handlePrimaryToggle = () => {
    if (isActive) {
      stopMonitoring(true);
    } else {
      startMicrophone();
    }
  };

  const handleToggleFloating = () => {
    userToggledFloatingRef.current = true;
    setAwaitingFloatingGesture(false);
    openFloating(latestTelemetryRef.current);
  };

  const needsPermissions =
    micPermission !== 'granted' || notificationPermission !== 'granted';
  const activeMeta = getZoneMeta(isActive ? currentZone : 'ideal');

  return (
    <div
      className={`bg-[#090D14] text-slate-100 flex flex-col ${
        view === 'monitor' ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]'
      }`}
    >
      {/* Compact Single-Row Top Bar */}
      <header className="shrink-0 z-30 border-b border-slate-800/90 bg-[#090D14]/95 backdrop-blur-md">
        <div className="mx-auto flex h-12 sm:h-14 max-w-5xl items-center justify-between gap-2 px-3 sm:px-6">
          <a
            href="#monitor"
            onClick={(e) => {
              e.preventDefault();
              setView('monitor');
            }}
            className="text-sm sm:text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            Sonómetro AV
          </a>

          <nav aria-label="Vistas" className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm font-medium">
            <button
              type="button"
              onClick={() => setView('monitor')}
              className={`min-h-[36px] border-b-2 px-0.5 transition-colors whitespace-nowrap shrink-0 ${
                view === 'monitor'
                  ? 'border-emerald-400 text-slate-100'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              Monitor
            </button>
            <button
              type="button"
              onClick={() => setView('history')}
              className={`inline-flex min-h-[36px] items-center gap-1 border-b-2 px-0.5 transition-colors whitespace-nowrap shrink-0 ${
                view === 'history'
                  ? 'border-emerald-400 text-slate-100'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              <History className="h-3.5 w-3.5 hidden sm:inline" />
              Historial ({sessions.length})
            </button>
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleFloating}
              aria-label="Ventana flotante"
              title="Ventana flotante (PiP)"
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                floatingMode !== 'none'
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <PictureInPicture2 className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Configuración"
              title="Configuración"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-slate-300 transition-colors hover:bg-slate-800 hover:text-slate-100"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handlePrimaryToggle}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-rose-500 text-slate-950 hover:bg-rose-400'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              {isActive ? (
                <>
                  <Square className="h-3 w-3 fill-current" />
                  Detener
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  Iniciar
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`mx-auto w-full max-w-5xl flex-1 px-3 sm:px-6 ${
          view === 'monitor'
            ? 'min-h-0 flex flex-col gap-2.5 sm:gap-4 py-2.5 sm:py-5 overflow-hidden'
            : 'py-5'
        }`}
      >
        {view === 'monitor' ? (
          <>
            {/* Compact Permission Strip */}
            {needsPermissions && (
              <div className="shrink-0 space-y-1.5 rounded-xl border border-slate-800 bg-[#0E1420] px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] sm:text-xs text-slate-300">
                    Permisos requeridos:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {micPermission !== 'granted' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await requestMicrophonePermission();
                          if (ok) startMicrophone();
                        }}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-white"
                      >
                        <Mic className="h-3 w-3" />
                        Micrófono
                      </button>
                    )}
                    {notificationPermission !== 'granted' && (
                      <button
                        type="button"
                        onClick={handleEnableNotifications}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-semibold text-slate-100 hover:bg-slate-800"
                      >
                        <Bell className="h-3 w-3 text-emerald-400" />
                        Notificaciones
                      </button>
                    )}
                    {isInIframe && notificationPermission !== 'granted' && (
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '/'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Pestaña nueva
                      </a>
                    )}
                  </div>
                </div>
                {notificationError && (
                  <p className="text-[11px] text-amber-300 truncate">{notificationError}</p>
                )}
              </div>
            )}

            {micError && (
              <div
                role="alert"
                className="shrink-0 flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-[11px] text-amber-200"
              >
                <span className="truncate">{micError}</span>
                <button
                  type="button"
                  onClick={() => startSimulator('dynamic_test')}
                  className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Simulador
                </button>
              </div>
            )}

            {floatingNotice && (
              <div className="shrink-0 rounded-xl border border-slate-800 bg-[#0E1420] px-3 py-1.5 text-[11px] text-slate-300 truncate">
                {floatingNotice}
              </div>
            )}

            {/* Visual Out-of-Range Alert Banner */}
            <AlertBanner activeVisualAlert={activeVisualAlert} />

            {/* Simplified Rectangular Meter Bar */}
            <RectangularMeter
              isActive={isActive}
              currentDb={currentDb}
              rollingAvgDb={rollingAvgDb}
              elapsedSec={elapsedSec}
              avgWindowSec={config.avgWindowSec}
              lowThresholdDb={config.lowThresholdDb}
              highThresholdDb={config.highThresholdDb}
              currentZone={currentZone}
              avgZone={avgZone}
            />

            {/* Flex-fitting Noise History Timeline */}
            <LiveTimelineChart
              samples={liveHistory}
              alerts={sessionAlerts}
              lowThresholdDb={config.lowThresholdDb}
              highThresholdDb={config.highThresholdDb}
              avgWindowSec={config.avgWindowSec}
              title="Historial del nivel de ruido"
              compact
              className="flex-1 min-h-[120px]"
            />
          </>
        ) : (
          <HistoryPanel
            isActive={isActive}
            currentSamples={sessionSamples}
            currentAlerts={sessionAlerts}
            lowThresholdDb={config.lowThresholdDb}
            highThresholdDb={config.highThresholdDb}
            avgWindowSec={config.avgWindowSec}
            sessions={sessions}
            onSaveCurrentSession={(name) => saveCurrentSession(name)}
            onDeleteSession={deleteSession}
            onClearAllSessions={clearAllSessions}
          />
        )}
      </main>

      {/* Inline Floating Mini-Bar Fallback if OS PiP is unavailable */}
      {floatingMode === 'inline' && (
        <div
          role="region"
          aria-label="Mini-monitor flotante"
          className={`fixed bottom-3 right-3 z-40 w-64 rounded-2xl border bg-[#0E1420]/95 p-3 shadow-2xl backdrop-blur-md ${
            isActive ? activeMeta.borderClass : 'border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-xl font-bold text-slate-100">
                {isActive ? currentDb.toFixed(1) : '--.-'}
              </span>
              <span className="font-mono text-[11px] text-slate-400">dB</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`text-[11px] font-bold ${activeMeta.textClass}`}>
                {isActive ? `${activeMeta.statusTag.toUpperCase()} · ${activeMeta.shortLabel}` : 'ESPERA'}
              </span>
              <button
                type="button"
                onClick={closeFloating}
                aria-label="Cerrar mini-monitor"
                className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="relative mt-2 h-4 w-full overflow-hidden rounded-md border border-slate-800 bg-slate-900">
            <div
              className="absolute inset-y-0.5 left-0.5 rounded transition-[width,background-color] duration-100"
              style={{
                width: `calc(${
                  isActive ? Math.max(4, Math.min(100, ((currentDb - 30) / 75) * 100)) : 0
                }% - 4px)`,
                backgroundColor: activeMeta.colorHex,
              }}
            />
          </div>
        </div>
      )}

      {/* All Options inside Settings Gear Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={config}
        sourceMode={sourceMode}
        simulatorScenario={simulatorScenario}
        micPermission={micPermission}
        notificationPermission={notificationPermission}
        notificationError={notificationError}
        isInIframe={isInIframe}
        floatingMode={floatingMode}
        wakeLockActive={wakeLockActive}
        onUpdateConfig={updateConfig}
        onRequestMicPermission={async () => {
          const ok = await requestMicrophonePermission();
          if (ok) startMicrophone();
        }}
        onRequestNotificationPermission={handleEnableNotifications}
        onToggleFloatingWindow={handleToggleFloating}
        onStartSimulator={startSimulator}
        onChangeSimulatorScenario={changeSimulatorScenario}
      />

      <OfflineIndicator />
    </div>
  );
}
