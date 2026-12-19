import type { ZoneType } from '../types/sonometer';

export interface ZoneMeta {
  zone: ZoneType;
  label: string;
  shortLabel: string;
  statusTag: string;
  colorHex: string;
  bgTintClass: string;
  borderClass: string;
  textClass: string;
  solidBgClass: string;
  advice: string;
  alertTitle: string;
}

export function classifyZone(db: number, lowThresholdDb: number, highThresholdDb: number): ZoneType {
  if (db < lowThresholdDb) return 'low';
  if (db > highThresholdDb) return 'high';
  return 'ideal';
}

export function getZoneMeta(zone: ZoneType): ZoneMeta {
  switch (zone) {
    case 'low':
      return {
        zone: 'low',
        label: 'Nivel Bajo · Poco Audible',
        shortLabel: 'BAJO',
        statusTag: 'Naranja',
        colorHex: '#F59E0B',
        bgTintClass: 'bg-amber-500/12',
        borderClass: 'border-amber-500/40',
        textClass: 'text-amber-400',
        solidBgClass: 'bg-amber-500',
        advice: 'Subir ganancia de micrófono, acercar cápsula o elevar fader máster.',
        alertTitle: 'Audio demasiado bajo en auditorio',
      };
    case 'high':
      return {
        zone: 'high',
        label: 'Nivel Alto · Riesgo de Saturación',
        shortLabel: 'ALTO',
        statusTag: 'Rojo',
        colorHex: '#EF4444',
        bgTintClass: 'bg-rose-500/12',
        borderClass: 'border-rose-500/40',
        textClass: 'text-rose-400',
        solidBgClass: 'bg-rose-500',
        advice: 'Reducir ganancia o compresión para evitar fatiga auditiva y acople.',
        alertTitle: 'Exceso de volumen en auditorio',
      };
    case 'ideal':
    default:
      return {
        zone: 'ideal',
        label: 'Rango Ideal · Discurso Óptimo',
        shortLabel: 'IDEAL',
        statusTag: 'Verde',
        colorHex: '#10B981',
        bgTintClass: 'bg-emerald-500/12',
        borderClass: 'border-emerald-500/40',
        textClass: 'text-emerald-400',
        solidBgClass: 'bg-emerald-500',
        advice: 'Inteligibilidad óptima para discurso en el auditorio.',
        alertTitle: 'Discurso en rango ideal',
      };
  }
}

const iconCache = new Map<string, string>();

export function renderDynamicStatusIconDataUrl(zone: ZoneType, db: number): string {
  const roundedDb = Math.round(db);
  const cacheKey = `${zone}-${roundedDb}`;
  const cached = iconCache.get(cacheKey);
  if (cached) return cached;

  if (typeof document === 'undefined') return '/pwa-192x192.png';

  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '/pwa-192x192.png';

  const meta = getZoneMeta(zone);

  // Solid dark rounded background
  ctx.fillStyle = '#090D14';
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, 40);
  ctx.fill();

  // Active semantic color ring
  ctx.strokeStyle = meta.colorHex;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 74, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle inner tint
  ctx.fillStyle = `${meta.colorHex}24`;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 62, 0, Math.PI * 2);
  ctx.fill();

  // Numeric dB value
  ctx.fillStyle = '#F8FAFC';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${roundedDb}`, size / 2, size / 2 - 8);

  // Unit & zone micro label
  ctx.fillStyle = meta.colorHex;
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('dB', size / 2, size / 2 + 40);

  const dataUrl = canvas.toDataURL('image/png');
  if (iconCache.size > 180) {
    iconCache.clear();
  }
  iconCache.set(cacheKey, dataUrl);
  return dataUrl;
}

let badgeCache: string | null = null;

export function renderMonochromeBadgeDataUrl(): string {
  if (badgeCache) return badgeCache;
  if (typeof document === 'undefined') return '/pwa-192x192.png';

  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '/pwa-192x192.png';

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 34, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 12, 0, Math.PI * 2);
  ctx.fill();

  badgeCache = canvas.toDataURL('image/png');
  return badgeCache;
}

export function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatTimeShort(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
