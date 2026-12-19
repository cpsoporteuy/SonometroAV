import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_CONFIG,
  type AlertEvent,
  type AudioSourceMode,
  type SamplePoint,
  type SavedSession,
  type SimulatorScenario,
  type SonometerConfig,
  type ZoneType,
} from '../types/sonometer';
import { classifyZone } from '../utils/zoneHelpers';

export type MicPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

const CONFIG_STORAGE_KEY = 'av_sonometer_config_v1';
const SESSIONS_STORAGE_KEY = 'av_sonometer_sessions_v1';
const MAX_LIVE_CHART_SECONDS = 90;
const MAX_SESSION_SAMPLES = 7200; // 2 hours at 1Hz

function loadConfig(): SonometerConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function loadSessions(): SavedSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export interface ActiveVisualAlert {
  zone: 'low' | 'high';
  avgDb: number;
  windowSec: number;
  thresholdDb: number;
  startedAt: number;
  message: string;
}

interface UseAudioSonometerParams {
  onLiveTelemetry?: (data: {
    isActive: boolean;
    db: number;
    avgDb: number;
    zone: ZoneType;
    avgZone: ZoneType;
    config: SonometerConfig;
  }) => void;
  onAlertTriggered?: (alert: AlertEvent) => void;
  onStopCleanup?: () => void;
}

export function useAudioSonometer({
  onLiveTelemetry,
  onAlertTriggered,
  onStopCleanup,
}: UseAudioSonometerParams) {
  const [config, setConfig] = useState<SonometerConfig>(loadConfig);
  const [sessions, setSessions] = useState<SavedSession[]>(loadSessions);

  const [sourceMode, setSourceMode] = useState<AudioSourceMode>('idle');
  const [simulatorScenario, setSimulatorScenario] = useState<SimulatorScenario>('dynamic_test');
  const [micPermission, setMicPermission] = useState<MicPermissionState>(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return 'unsupported';
    }
    return 'prompt';
  });
  const [micError, setMicError] = useState<string | null>(null);

  const [currentDb, setCurrentDb] = useState<number>(0);
  const [rollingAvgDb, setRollingAvgDb] = useState<number>(0);
  const [peakDb, setPeakDb] = useState<number>(0);
  const [minSessionDb, setMinSessionDb] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  const [liveHistory, setLiveHistory] = useState<SamplePoint[]>([]);
  const [sessionSamples, setSessionSamples] = useState<SamplePoint[]>([]);
  const [sessionAlerts, setSessionAlerts] = useState<AlertEvent[]>([]);
  const [activeVisualAlert, setActiveVisualAlert] = useState<ActiveVisualAlert | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);

  // Refs for real-time audio loop
  const configRef = useRef<SonometerConfig>(config);
  const sourceModeRef = useRef<AudioSourceMode>(sourceMode);
  const simulatorScenarioRef = useRef<SimulatorScenario>(simulatorScenario);
  const onLiveTelemetryRef = useRef(onLiveTelemetry);
  const onAlertTriggeredRef = useRef(onAlertTriggered);
  const onStopCleanupRef = useRef(onStopCleanup);

  configRef.current = config;
  sourceModeRef.current = sourceMode;
  simulatorScenarioRef.current = simulatorScenario;
  onLiveTelemetryRef.current = onLiveTelemetry;
  onAlertTriggeredRef.current = onAlertTriggered;
  onStopCleanupRef.current = onStopCleanup;

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const intervalRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const smoothedDbRef = useRef<number>(58);
  const rollingBufferRef = useRef<Array<{ t: number; db: number }>>([]);
  const sessionStartRef = useRef<number>(0);
  const lastSampleRecordedAtRef = useRef<number>(0);
  const lastAlertFiredAtRef = useRef<number>(0);
  const outOfRangeSinceRef = useRef<{ zone: 'low' | 'high'; since: number } | null>(null);
  const sessionSamplesRef = useRef<SamplePoint[]>([]);
  const sessionAlertsRef = useRef<AlertEvent[]>([]);
  const peakDbRef = useRef<number>(0);
  const minDbRef = useRef<number>(999);

  // Query microphone permission status when supported
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    let permStatus: PermissionStatus | null = null;
    navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then((status) => {
        permStatus = status;
        setMicPermission(status.state as MicPermissionState);
        status.onchange = () => {
          setMicPermission(status.state as MicPermissionState);
        };
      })
      .catch(() => {
        // Permissions API for microphone not supported on all browsers (e.g. Safari)
      });
    return () => {
      if (permStatus) {
        permStatus.onchange = null;
      }
    };
  }, []);

  // Persist config
  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore quota errors
    }
  }, [config]);

  // Persist sessions
  useEffect(() => {
    try {
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
    } catch {
      // Ignore quota errors
    }
  }, [sessions]);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // Ignore
      }
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (!configRef.current.keepScreenAwake) return;
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        setWakeLockActive(false);
      });
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const buildSessionObject = useCallback(
    (customName?: string): SavedSession | null => {
      const samples = sessionSamplesRef.current;
      if (samples.length < 2) return null;

      const cfg = configRef.current;
      const endedAt = Date.now();
      const startedAt = sessionStartRef.current || samples[0].timestamp;
      const durationSec = Math.max(1, Math.round((endedAt - startedAt) / 1000));

      let sum = 0;
      let idealCount = 0;
      let lowCount = 0;
      let highCount = 0;
      let minVal = 999;
      let maxVal = 0;

      for (const s of samples) {
        sum += s.db;
        if (s.db < minVal) minVal = s.db;
        if (s.db > maxVal) maxVal = s.db;
        if (s.zone === 'ideal') idealCount++;
        else if (s.zone === 'low') lowCount++;
        else highCount++;
      }

      const total = samples.length;
      const defaultTitle = `Auditorio · ${new Date(startedAt).toLocaleString('es-ES', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })}`;

      return {
        id: `sess-${startedAt}-${Math.random().toString(36).slice(2, 7)}`,
        name: customName?.trim() || defaultTitle,
        startedAt,
        endedAt,
        durationSec,
        lowThresholdDb: cfg.lowThresholdDb,
        highThresholdDb: cfg.highThresholdDb,
        avgWindowSec: cfg.avgWindowSec,
        avgDb: Number((sum / total).toFixed(1)),
        minDb: Number(minVal.toFixed(1)),
        maxDb: Number(maxVal.toFixed(1)),
        pctIdeal: Math.round((idealCount / total) * 100),
        pctLow: Math.round((lowCount / total) * 100),
        pctHigh: Math.round((highCount / total) * 100),
        alertCount: sessionAlertsRef.current.length,
        samples: [...samples],
        alerts: [...sessionAlertsRef.current],
      };
    },
    []
  );

  const saveCurrentSession = useCallback(
    (customName?: string) => {
      const built = buildSessionObject(customName);
      if (!built) return null;
      setSessions((prev) => [built, ...prev].slice(0, 40));
      return built;
    },
    [buildSessionObject]
  );

  const stopMonitoring = useCallback(
    (autoSave = true) => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }

      analyserRef.current = null;
      dataArrayRef.current = null;

      if (autoSave && sessionSamplesRef.current.length >= 3) {
        saveCurrentSession();
      }

      setSourceMode('idle');
      sourceModeRef.current = 'idle';
      setActiveVisualAlert(null);
      outOfRangeSinceRef.current = null;
      releaseWakeLock();
      onStopCleanupRef.current?.();
    },
    [releaseWakeLock, saveCurrentSession]
  );

  const startLoop = useCallback(
    (mode: 'microphone' | 'simulator') => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
      }

      const now = Date.now();
      sessionStartRef.current = now;
      lastSampleRecordedAtRef.current = 0;
      lastAlertFiredAtRef.current = 0;
      outOfRangeSinceRef.current = null;
      rollingBufferRef.current = [];
      sessionSamplesRef.current = [];
      sessionAlertsRef.current = [];
      peakDbRef.current = 0;
      minDbRef.current = 999;

      setSessionSamples([]);
      setSessionAlerts([]);
      setLiveHistory([]);
      setPeakDb(0);
      setMinSessionDb(0);
      setElapsedSec(0);
      setActiveVisualAlert(null);

      // Initialize baseline smoothing
      smoothedDbRef.current =
        mode === 'simulator'
          ? (configRef.current.lowThresholdDb + configRef.current.highThresholdDb) / 2
          : 55;

      intervalRef.current = window.setInterval(() => {
        const cfg = configRef.current;
        const tickNow = Date.now();
        let instantRawDb = 55;

        if (sourceModeRef.current === 'microphone' && analyserRef.current && dataArrayRef.current) {
          analyserRef.current.getFloatTimeDomainData(dataArrayRef.current);
          const buf = dataArrayRef.current;
          let sumSquares = 0;
          for (let i = 0; i < buf.length; i++) {
            sumSquares += buf[i] * buf[i];
          }
          const rms = Math.sqrt(sumSquares / buf.length);
          const dbfs = 20 * Math.log10(Math.max(rms, 1e-6));
          // Map dBFS (-95..0) to estimated auditorium SPL (default +95 dB base + user trim)
          instantRawDb = dbfs + 95 + cfg.calibrationTrimDb;
        } else if (sourceModeRef.current === 'simulator') {
          const tSec = (tickNow - sessionStartRef.current) / 1000;
          const scenario = simulatorScenarioRef.current;
          const mid = (cfg.lowThresholdDb + cfg.highThresholdDb) / 2;

          if (scenario === 'speech_ideal') {
            instantRawDb = mid + Math.sin(tSec * 2.4) * 3.5 + (Math.random() - 0.5) * 2.5;
          } else if (scenario === 'speech_low') {
            instantRawDb =
              cfg.lowThresholdDb - 8 + Math.sin(tSec * 1.9) * 2.5 + (Math.random() - 0.5) * 2;
          } else if (scenario === 'speech_high') {
            instantRawDb =
              cfg.highThresholdDb + 9 + Math.sin(tSec * 3.2) * 3 + (Math.random() - 0.5) * 3;
          } else {
            // Dynamic cycle: Ideal -> Low -> Ideal -> High so user can see every color & alert
            const phase = tSec % 28;
            if (phase < 7) {
              instantRawDb = mid + Math.sin(tSec * 2.3) * 3 + (Math.random() - 0.5) * 2;
            } else if (phase < 14) {
              instantRawDb = cfg.lowThresholdDb - 9 + Math.sin(tSec * 1.7) * 2 + (Math.random() - 0.5) * 2;
            } else if (phase < 20) {
              instantRawDb = mid + 1 + Math.sin(tSec * 2.5) * 3 + (Math.random() - 0.5) * 2;
            } else {
              instantRawDb = cfg.highThresholdDb + 10 + Math.sin(tSec * 3.4) * 3 + (Math.random() - 0.5) * 2.5;
            }
          }
        }

        const clampedDb = Math.max(25, Math.min(115, instantRawDb));
        const alpha = cfg.responseMode === 'fast' ? 0.34 : 0.12;
        const smoothed = smoothedDbRef.current * (1 - alpha) + clampedDb * alpha;
        smoothedDbRef.current = smoothed;

        // Rolling N-second average window
        const windowMs = cfg.avgWindowSec * 1000;
        rollingBufferRef.current.push({ t: tickNow, db: smoothed });
        rollingBufferRef.current = rollingBufferRef.current.filter(
          (item) => tickNow - item.t <= windowMs
        );

        const avgSum = rollingBufferRef.current.reduce((acc, item) => acc + item.db, 0);
        const avgDb = avgSum / Math.max(1, rollingBufferRef.current.length);

        const zone = classifyZone(smoothed, cfg.lowThresholdDb, cfg.highThresholdDb);
        const avgZone = classifyZone(avgDb, cfg.lowThresholdDb, cfg.highThresholdDb);

        if (smoothed > peakDbRef.current) {
          peakDbRef.current = smoothed;
          setPeakDb(smoothed);
        }
        if (smoothed < minDbRef.current) {
          minDbRef.current = smoothed;
          setMinSessionDb(smoothed);
        }

        setCurrentDb(smoothed);
        setRollingAvgDb(avgDb);
        setElapsedSec(Math.floor((tickNow - sessionStartRef.current) / 1000));

        // Sustained out-of-range check on rolling N-second average
        const bufferSpanMs =
          rollingBufferRef.current.length > 1
            ? tickNow - rollingBufferRef.current[0].t
            : 0;
        const hasWarmup = bufferSpanMs >= Math.min(windowMs * 0.75, 2000);

        if (hasWarmup && avgZone !== 'ideal') {
          if (!outOfRangeSinceRef.current || outOfRangeSinceRef.current.zone !== avgZone) {
            outOfRangeSinceRef.current = { zone: avgZone, since: tickNow };
          }

          const thresholdDb = avgZone === 'low' ? cfg.lowThresholdDb : cfg.highThresholdDb;
          const message =
            avgZone === 'low'
              ? `Promedio de ${cfg.avgWindowSec}s en ${avgDb.toFixed(1)} dB (bajo el umbral de ${thresholdDb} dB). Subir ganancia de voz.`
              : `Promedio de ${cfg.avgWindowSec}s en ${avgDb.toFixed(1)} dB (sobre el límite de ${thresholdDb} dB). Reducir nivel para evitar saturación.`;

          setActiveVisualAlert({
            zone: avgZone,
            avgDb,
            windowSec: cfg.avgWindowSec,
            thresholdDb,
            startedAt: outOfRangeSinceRef.current.since,
            message,
          });

          const cooldownMs = cfg.alertCooldownSec * 1000;
          if (tickNow - lastAlertFiredAtRef.current >= cooldownMs) {
            lastAlertFiredAtRef.current = tickNow;
            const alertEvent: AlertEvent = {
              id: `alert-${tickNow}-${Math.random().toString(36).slice(2, 6)}`,
              timestamp: tickNow,
              zone: avgZone,
              avgDb: Number(avgDb.toFixed(1)),
              windowSec: cfg.avgWindowSec,
              thresholdDb,
              message,
            };

            sessionAlertsRef.current = [alertEvent, ...sessionAlertsRef.current].slice(0, 200);
            setSessionAlerts(sessionAlertsRef.current);

            if (cfg.vibrateOnAlert && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try {
                navigator.vibrate(avgZone === 'high' ? [200, 80, 200] : [140]);
              } catch {
                // Ignore vibration restrictions
              }
            }

            onAlertTriggeredRef.current?.(alertEvent);
          }
        } else {
          outOfRangeSinceRef.current = null;
          setActiveVisualAlert(null);
        }

        // Record 1Hz sample into live timeline & session log
        if (tickNow - lastSampleRecordedAtRef.current >= 1000) {
          lastSampleRecordedAtRef.current = tickNow;
          const sample: SamplePoint = {
            timestamp: tickNow,
            db: Number(smoothed.toFixed(1)),
            avgDb: Number(avgDb.toFixed(1)),
            zone,
          };

          sessionSamplesRef.current = [
            ...sessionSamplesRef.current.slice(-(MAX_SESSION_SAMPLES - 1)),
            sample,
          ];
          setSessionSamples(sessionSamplesRef.current);
          setLiveHistory((prev) => [...prev.slice(-(MAX_LIVE_CHART_SECONDS - 1)), sample]);
        }

        onLiveTelemetryRef.current?.({
          isActive: true,
          db: smoothed,
          avgDb,
          zone,
          avgZone,
          config: cfg,
        });
      }, 120);
    },
    []
  );

  const startMicrophone = useCallback(
    async (options?: { silentAutoStart?: boolean }) => {
      if (!options?.silentAutoStart) {
        setMicError(null);
      }
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (!options?.silentAutoStart) {
          setMicError(
            'Tu navegador no permite acceso al micrófono en este contexto. Usa el Modo Prueba AV o abre en HTTPS.'
          );
        }
        return false;
      }

      try {
        stopMonitoring(false);
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });

        const AudioContextCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audioCtx = new AudioContextCtor();
        if (audioCtx.state === 'suspended') {
          audioCtx.resume().catch(() => {
            // Will resume on first user interaction
          });
          const resumeOnInteract = () => {
            if (audioCtx.state === 'suspended') {
              audioCtx.resume().catch(() => {});
            }
            window.removeEventListener('pointerdown', resumeOnInteract);
            window.removeEventListener('keydown', resumeOnInteract);
          };
          window.addEventListener('pointerdown', resumeOnInteract, { once: true });
          window.addEventListener('keydown', resumeOnInteract, { once: true });
        }

        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.25;
        source.connect(analyser);

        streamRef.current = stream;
        audioCtxRef.current = audioCtx;
        analyserRef.current = analyser;
        dataArrayRef.current = new Float32Array(analyser.fftSize) as Float32Array<ArrayBuffer>;

        setMicError(null);
        setMicPermission('granted');
        setSourceMode('microphone');
        sourceModeRef.current = 'microphone';
        acquireWakeLock();
        startLoop('microphone');
        return true;
      } catch (err) {
        const denied =
          err instanceof Error &&
          (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
        if (denied) {
          setMicPermission('denied');
        }
        if (!options?.silentAutoStart) {
          const message = denied
            ? 'Permiso de micrófono denegado. Habilita el micrófono en tu navegador o usa el Simulador AV.'
            : 'No se encontró micrófono disponible. Puedes probar todas las alertas con el Simulador AV.';
          setMicError(message);
        }
        return false;
      }
    },
    [acquireWakeLock, startLoop, stopMonitoring]
  );

  const requestMicrophonePermission = useCallback(async () => {
    setMicError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      setMicError('Tu navegador no soporta acceso al micrófono en este contexto.');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMicPermission('granted');
      return true;
    } catch (err) {
      const denied =
        err instanceof Error &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      if (denied) setMicPermission('denied');
      setMicError(
        denied
          ? 'Permiso de micrófono denegado. Actívalo desde el icono de candado del navegador.'
          : 'No se pudo acceder al micrófono del dispositivo.'
      );
      return false;
    }
  }, []);

  const startSimulator = useCallback(
    (scenario: SimulatorScenario = 'dynamic_test') => {
      setMicError(null);
      stopMonitoring(false);
      setSimulatorScenario(scenario);
      simulatorScenarioRef.current = scenario;
      setSourceMode('simulator');
      sourceModeRef.current = 'simulator';
      acquireWakeLock();
      startLoop('simulator');
    },
    [acquireWakeLock, startLoop, stopMonitoring]
  );

  const changeSimulatorScenario = useCallback((scenario: SimulatorScenario) => {
    setSimulatorScenario(scenario);
    simulatorScenarioRef.current = scenario;
  }, []);

  const deleteSession = useCallback((sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
  }, []);

  const clearAllSessions = useCallback(() => {
    setSessions([]);
  }, []);

  const updateConfig = useCallback((patch: Partial<SonometerConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      // Ensure at least 6 dB gap between low and high thresholds
      if (next.lowThresholdDb >= next.highThresholdDb - 5) {
        if ('lowThresholdDb' in patch) {
          next.lowThresholdDb = next.highThresholdDb - 6;
        } else {
          next.highThresholdDb = next.lowThresholdDb + 6;
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const currentZone = classifyZone(currentDb, config.lowThresholdDb, config.highThresholdDb);
  const avgZone = classifyZone(rollingAvgDb, config.lowThresholdDb, config.highThresholdDb);

  return {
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
    peakDb,
    minSessionDb,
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
  };
}
