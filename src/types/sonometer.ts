export type ZoneType = 'low' | 'ideal' | 'high';

export type AudioSourceMode = 'idle' | 'microphone' | 'simulator';

export type SimulatorScenario = 'speech_ideal' | 'speech_low' | 'speech_high' | 'dynamic_test';

export type AppView = 'monitor' | 'history' | 'settings';

export interface SonometerConfig {
  lowThresholdDb: number;
  highThresholdDb: number;
  avgWindowSec: number;
  calibrationTrimDb: number;
  responseMode: 'fast' | 'slow';
  persistentNotificationEnabled: boolean;
  alertCooldownSec: number;
  vibrateOnAlert: boolean;
  keepScreenAwake: boolean;
  autoStartFloating: boolean;
}

export interface SamplePoint {
  timestamp: number;
  db: number;
  avgDb: number;
  zone: ZoneType;
}

export interface AlertEvent {
  id: string;
  timestamp: number;
  zone: 'low' | 'high';
  avgDb: number;
  windowSec: number;
  thresholdDb: number;
  message: string;
}

export interface SavedSession {
  id: string;
  name: string;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  lowThresholdDb: number;
  highThresholdDb: number;
  avgWindowSec: number;
  avgDb: number;
  minDb: number;
  maxDb: number;
  pctIdeal: number;
  pctLow: number;
  pctHigh: number;
  alertCount: number;
  samples: SamplePoint[];
  alerts: AlertEvent[];
}

export interface AuditoriumPreset {
  id: string;
  name: string;
  description: string;
  lowThresholdDb: number;
  highThresholdDb: number;
  avgWindowSec: number;
}

export const DEFAULT_CONFIG: SonometerConfig = {
  lowThresholdDb: 55,
  highThresholdDb: 75,
  avgWindowSec: 4,
  calibrationTrimDb: 0,
  responseMode: 'fast',
  persistentNotificationEnabled: false,
  alertCooldownSec: 8,
  vibrateOnAlert: true,
  keepScreenAwake: true,
  autoStartFloating: true,
};

export const AUDITORIUM_PRESETS: AuditoriumPreset[] = [
  {
    id: 'standard_auditorium',
    name: 'Auditorio Estándar',
    description: 'Discurso principal y ponencias con refuerzo sonoro',
    lowThresholdDb: 55,
    highThresholdDb: 75,
    avgWindowSec: 4,
  },
  {
    id: 'conference_room',
    name: 'Sala de Conferencias',
    description: 'Sala mediana con acústica controlada',
    lowThresholdDb: 50,
    highThresholdDb: 68,
    avgWindowSec: 3,
  },
  {
    id: 'large_venue',
    name: 'Gran Auditorio / Evento',
    description: 'Aforo amplio con ruido ambiente moderado',
    lowThresholdDb: 60,
    highThresholdDb: 80,
    avgWindowSec: 4,
  },
  {
    id: 'quiet_lecture',
    name: 'Aula / Lectura',
    description: 'Voz cercana sin amplificación agresiva',
    lowThresholdDb: 45,
    highThresholdDb: 64,
    avgWindowSec: 5,
  },
];
