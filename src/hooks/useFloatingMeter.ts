import { useCallback, useEffect, useRef, useState } from 'react';
import type { ZoneType } from '../types/sonometer';
import { getZoneMeta } from '../utils/zoneHelpers';

interface DocumentPictureInPictureAPI {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureAPI;
  }
}

export type FloatingMode = 'none' | 'document-pip' | 'video-pip' | 'inline';
export type FloatingOpenResult = 'document-pip' | 'video-pip' | 'inline' | 'closed' | 'needs-gesture';

export interface FloatingTelemetry {
  isActive: boolean;
  db: number;
  avgDb: number;
  zone: ZoneType;
  avgZone: ZoneType;
  lowThresholdDb: number;
  highThresholdDb: number;
  avgWindowSec: number;
}

const MIN_SCALE = 30;
const MAX_SCALE = 105;

function dbToPercent(db: number): number {
  const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, db));
  return ((clamped - MIN_SCALE) / (MAX_SCALE - MIN_SCALE)) * 100;
}

export function useFloatingMeter() {
  const [floatingMode, setFloatingMode] = useState<FloatingMode>('none');
  const [floatingNotice, setFloatingNotice] = useState<string | null>(null);

  const pipWindowRef = useRef<Window | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const latestTelemetryRef = useRef<FloatingTelemetry>({
    isActive: false,
    db: 0,
    avgDb: 0,
    zone: 'ideal',
    avgZone: 'ideal',
    lowThresholdDb: 55,
    highThresholdDb: 75,
    avgWindowSec: 4,
  });

  // High-resolution 640x260 Canvas renderer for Video Picture-in-Picture
  const drawCanvasFrame = useCallback((t: FloatingTelemetry) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width; // 640
    const h = canvas.height; // 260
    const meta = getZoneMeta(t.isActive ? t.zone : 'ideal');
    const avgMeta = getZoneMeta(t.isActive ? t.avgZone : 'ideal');
    const isOutOfRange = t.isActive && t.avgZone !== 'ideal';

    // Background
    ctx.fillStyle = '#090D14';
    ctx.fillRect(0, 0, w, h);

    // Outer rounded frame
    ctx.fillStyle = '#0E1420';
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, h - 20, 20);
    ctx.fill();

    ctx.strokeStyle = t.isActive ? meta.colorHex : '#1E293B';
    ctx.lineWidth = isOutOfRange ? 5 : 3;
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, h - 20, 20);
    ctx.stroke();

    // Top-left: Big tabular dB value
    ctx.fillStyle = t.isActive ? '#F8FAFC' : '#64748B';
    ctx.font = 'bold 74px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const dbText = t.isActive ? `${t.db.toFixed(1)}` : '--.-';
    ctx.fillText(dbText, 30, 26);

    const dbWidth = ctx.measureText(dbText).width;
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 24px monospace';
    ctx.fillText('dB', 30 + dbWidth + 10, 68);

    // Top-right: Semantic Zone Badge & Rolling Average
    ctx.fillStyle = t.isActive ? meta.colorHex : '#94A3B8';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      t.isActive ? `${meta.statusTag.toUpperCase()} · ${meta.shortLabel}` : 'EN ESPERA',
      w - 30,
      32
    );

    ctx.fillStyle = t.isActive ? avgMeta.colorHex : '#94A3B8';
    ctx.font = '600 20px monospace';
    ctx.fillText(
      t.isActive
        ? `Prom. ${t.avgWindowSec}s: ${t.avgDb.toFixed(1)} dB`
        : `Ideal: ${t.lowThresholdDb}–${t.highThresholdDb} dB`,
      w - 30,
      70
    );

    // Rectangular Meter Track
    const barX = 30;
    const barY = 126;
    const barW = w - 60;
    const barH = 66;
    const lowPct = dbToPercent(t.lowThresholdDb) / 100;
    const highPct = dbToPercent(t.highThresholdDb) / 100;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 14);
    ctx.clip();

    // Base track
    ctx.fillStyle = '#141C2B';
    ctx.fillRect(barX, barY, barW, barH);

    // Subtle zone bands
    ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.fillRect(barX, barY, barW * lowPct, barH);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
    ctx.fillRect(barX + barW * lowPct, barY, barW * (highPct - lowPct), barH);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
    ctx.fillRect(barX + barW * highPct, barY, barW * (1 - highPct), barH);

    // Active level fill bar
    if (t.isActive) {
      const fillPct = dbToPercent(t.db) / 100;
      const fillW = Math.max(8, barW * fillPct);
      ctx.fillStyle = meta.colorHex;
      ctx.beginPath();
      ctx.roundRect(barX + 6, barY + 8, Math.max(4, fillW - 12), barH - 16, 8);
      ctx.fill();
    }

    // Crisp LED vertical segment dividers
    ctx.fillStyle = 'rgba(9, 13, 20, 0.52)';
    for (let x = barX + 18; x < barX + barW; x += 20) {
      ctx.fillRect(x, barY, 4, barH);
    }

    ctx.restore();

    // Border around rectangular track
    ctx.strokeStyle = '#263247';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 14);
    ctx.stroke();

    // Threshold divider ticks
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(barX + barW * lowPct - 1.5, barY - 4, 3, barH + 8);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(barX + barW * highPct - 1.5, barY - 4, 3, barH + 8);

    // Rolling Average Marker
    if (t.isActive) {
      const avgX = barX + barW * (dbToPercent(t.avgDb) / 100);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(avgX - 2.5, barY - 6, 5, barH + 12);
    }

    // Scale labels below rectangular bar
    ctx.font = '600 17px monospace';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'left';
    ctx.fillText(`${MIN_SCALE}`, barX, 206);

    ctx.fillStyle = '#FBBF24';
    ctx.textAlign = 'center';
    ctx.fillText(`${t.lowThresholdDb} dB`, barX + barW * lowPct, 206);

    ctx.fillStyle = '#FB7185';
    ctx.fillText(`${t.highThresholdDb} dB`, barX + barW * highPct, 206);

    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'right';
    ctx.fillText(`${MAX_SCALE}`, barX + barW, 206);
  }, []);

  const renderDocumentPiP = useCallback((t: FloatingTelemetry) => {
    const win = pipWindowRef.current;
    if (!win || win.closed) return;

    const doc = win.document;
    const dbEl = doc.getElementById('pip-db');
    const zoneEl = doc.getElementById('pip-zone');
    const avgEl = doc.getElementById('pip-avg');
    const fillEl = doc.getElementById('pip-fill');
    const avgMarkerEl = doc.getElementById('pip-avg-marker');
    const lowGuideEl = doc.getElementById('pip-low-guide');
    const idealGuideEl = doc.getElementById('pip-ideal-guide');
    const highGuideEl = doc.getElementById('pip-high-guide');
    const lowTickEl = doc.getElementById('pip-low-tick');
    const highTickEl = doc.getElementById('pip-high-tick');
    const lowLabelEl = doc.getElementById('pip-low-label');
    const highLabelEl = doc.getElementById('pip-high-label');
    const cardEl = doc.getElementById('pip-card');

    if (!dbEl || !zoneEl || !avgEl || !fillEl || !avgMarkerEl || !cardEl) return;

    const meta = getZoneMeta(t.isActive ? t.zone : 'ideal');
    const avgMeta = getZoneMeta(t.isActive ? t.avgZone : 'ideal');
    const lowPct = dbToPercent(t.lowThresholdDb);
    const highPct = dbToPercent(t.highThresholdDb);
    const fillPct = t.isActive ? dbToPercent(t.db) : 0;
    const avgPct = t.isActive ? dbToPercent(t.avgDb) : 0;

    cardEl.style.borderColor = t.isActive ? meta.colorHex : '#1E293B';
    cardEl.style.boxShadow =
      t.isActive && t.avgZone !== 'ideal' ? `0 0 0 1px ${meta.colorHex}55` : 'none';

    dbEl.textContent = t.isActive ? `${t.db.toFixed(1)}` : '--.-';
    dbEl.style.color = t.isActive ? '#F8FAFC' : '#64748B';

    zoneEl.textContent = t.isActive
      ? `${meta.statusTag.toUpperCase()} · ${meta.shortLabel}`
      : 'EN ESPERA';
    zoneEl.style.color = t.isActive ? meta.colorHex : '#94A3B8';

    avgEl.textContent = t.isActive
      ? `Prom. ${t.avgWindowSec}s: ${t.avgDb.toFixed(1)} dB`
      : `Ideal ${t.lowThresholdDb}–${t.highThresholdDb} dB`;
    avgEl.style.color = t.isActive ? avgMeta.colorHex : '#94A3B8';

    if (lowGuideEl && idealGuideEl && highGuideEl) {
      lowGuideEl.style.width = `${lowPct}%`;
      idealGuideEl.style.left = `${lowPct}%`;
      idealGuideEl.style.width = `${Math.max(2, highPct - lowPct)}%`;
      highGuideEl.style.left = `${highPct}%`;
      highGuideEl.style.width = `${Math.max(0, 100 - highPct)}%`;
    }

    if (lowTickEl && highTickEl && lowLabelEl && highLabelEl) {
      lowTickEl.style.left = `${lowPct}%`;
      highTickEl.style.left = `${highPct}%`;
      lowLabelEl.style.left = `${lowPct}%`;
      lowLabelEl.textContent = `${t.lowThresholdDb} dB`;
      highLabelEl.style.left = `${highPct}%`;
      highLabelEl.textContent = `${t.highThresholdDb} dB`;
    }

    fillEl.style.width = `calc(${fillPct}% - ${fillPct > 3 ? '8px' : '0px'})`;
    fillEl.style.backgroundColor = meta.colorHex;
    avgMarkerEl.style.left = `${avgPct}%`;
    avgMarkerEl.style.opacity = t.isActive ? '1' : '0';
  }, []);

  const closeFloating = useCallback(async () => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      pipWindowRef.current = null;
    }

    if (document.pictureInPictureElement) {
      try {
        await document.exitPictureInPicture();
      } catch {
        // Ignore
      }
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.remove();
      videoRef.current = null;
    }
    if (canvasRef.current) {
      canvasRef.current.remove();
      canvasRef.current = null;
    }

    setFloatingMode('none');
  }, []);

  const openFloating = useCallback(
    async (
      telemetry: FloatingTelemetry,
      options?: { autoAttempt?: boolean }
    ): Promise<FloatingOpenResult> => {
      setFloatingNotice(null);
      latestTelemetryRef.current = telemetry;

      if (!options?.autoAttempt && floatingMode !== 'none') {
        await closeFloating();
        return 'closed';
      }

      if (options?.autoAttempt && floatingMode !== 'none') {
        return floatingMode as FloatingOpenResult;
      }

      let gestureBlocked = false;

      // 1. Try Document Picture-in-Picture (crisp HTML floating always-on-top window)
      if (typeof window !== 'undefined' && window.documentPictureInPicture) {
        try {
          const pipWin = await window.documentPictureInPicture.requestWindow({
            width: 390,
            height: 162,
          });

          pipWin.document.head.innerHTML = `
            <title>Sonómetro AV</title>
            <style>
              * { box-sizing: border-box; margin: 0; padding: 0; }
              body {
                background: #090D14;
                color: #F1F5F9;
                font-family: system-ui, -apple-system, sans-serif;
                padding: 8px;
                overflow: hidden;
                user-select: none;
              }
              #pip-card {
                border: 2px solid #1E293B;
                border-radius: 14px;
                background: #0E1420;
                padding: 12px 14px 10px;
                height: calc(100vh - 16px);
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                transition: border-color 150ms ease;
              }
              .top {
                display: flex;
                align-items: flex-end;
                justify-content: space-between;
                gap: 8px;
              }
              .db-wrap {
                display: flex;
                align-items: baseline;
                gap: 5px;
              }
              #pip-db {
                font-family: ui-monospace, SFMono-Regular, monospace;
                font-size: 34px;
                line-height: 1;
                font-weight: 700;
                font-variant-numeric: tabular-nums;
              }
              .unit {
                font-family: ui-monospace, SFMono-Regular, monospace;
                font-size: 12px;
                color: #94A3B8;
                font-weight: 600;
              }
              .meta { text-align: right; }
              #pip-zone { font-size: 12px; font-weight: 700; letter-spacing: 0.02em; }
              #pip-avg {
                font-family: ui-monospace, SFMono-Regular, monospace;
                font-size: 11px;
                color: #94A3B8;
                margin-top: 2px;
                font-variant-numeric: tabular-nums;
              }
              .track {
                position: relative;
                height: 36px;
                width: 100%;
                border-radius: 10px;
                background: #141C2B;
                border: 1px solid #263247;
                overflow: hidden;
              }
              .zone-band {
                position: absolute;
                top: 0;
                bottom: 0;
                opacity: 0.22;
              }
              #pip-fill {
                position: absolute;
                top: 4px;
                bottom: 4px;
                left: 4px;
                border-radius: 6px;
                width: 0%;
                transition: width 110ms linear, background-color 140ms ease;
              }
              .led-grid {
                position: absolute;
                inset: 0;
                pointer-events: none;
                background-image: repeating-linear-gradient(
                  to right,
                  transparent,
                  transparent 11px,
                  rgba(9, 13, 20, 0.52) 11px,
                  rgba(9, 13, 20, 0.52) 14px
                );
              }
              .th-tick {
                position: absolute;
                top: 0;
                bottom: 0;
                width: 2px;
                opacity: 0.85;
              }
              #pip-avg-marker {
                position: absolute;
                top: 0;
                bottom: 0;
                width: 3px;
                background: #38BDF8;
                box-shadow: 0 0 8px rgba(56, 189, 248, 0.85);
                transform: translateX(-50%);
              }
              .scale {
                position: relative;
                height: 15px;
                font-family: ui-monospace, SFMono-Regular, monospace;
                font-size: 10px;
                color: #64748B;
              }
              .scale span { position: absolute; top: 0; }
              #pip-low-label { transform: translateX(-50%); color: #FBBF24; }
              #pip-high-label { transform: translateX(-50%); color: #FB7185; }
            </style>
          `;

          pipWin.document.body.innerHTML = `
            <div id="pip-card">
              <div class="top">
                <div class="db-wrap">
                  <span id="pip-db">--.-</span>
                  <span class="unit">dB</span>
                </div>
                <div class="meta">
                  <div id="pip-zone">EN ESPERA</div>
                  <div id="pip-avg">Ideal ${telemetry.lowThresholdDb}–${telemetry.highThresholdDb} dB</div>
                </div>
              </div>
              <div class="track">
                <div id="pip-low-guide" class="zone-band" style="left:0;background:#F59E0B"></div>
                <div id="pip-ideal-guide" class="zone-band" style="background:#10B981"></div>
                <div id="pip-high-guide" class="zone-band" style="background:#EF4444"></div>
                <div id="pip-fill"></div>
                <div class="led-grid"></div>
                <div id="pip-low-tick" class="th-tick" style="background:#F59E0B"></div>
                <div id="pip-high-tick" class="th-tick" style="background:#EF4444"></div>
                <div id="pip-avg-marker"></div>
              </div>
              <div class="scale">
                <span style="left:0">${MIN_SCALE}</span>
                <span id="pip-low-label">${telemetry.lowThresholdDb} dB</span>
                <span id="pip-high-label">${telemetry.highThresholdDb} dB</span>
                <span style="right:0">${MAX_SCALE}</span>
              </div>
            </div>
          `;

          pipWindowRef.current = pipWin;
          setFloatingMode('document-pip');
          renderDocumentPiP(telemetry);

          pipWin.addEventListener('pagehide', () => {
            pipWindowRef.current = null;
            setFloatingMode('none');
          });
          return 'document-pip';
        } catch (err) {
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            gestureBlocked = true;
          }
        }
      }

      // 2. Try Canvas -> Video Picture-in-Picture fallback
      if (
        typeof document !== 'undefined' &&
        'pictureInPictureEnabled' in document &&
        document.pictureInPictureEnabled
      ) {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 248;
          canvasRef.current = canvas;
          drawCanvasFrame(telemetry);

          const stream = canvas.captureStream(12);
          streamRef.current = stream;

          const video = document.createElement('video');
          video.muted = true;
          video.playsInline = true;
          video.srcObject = stream;
          video.style.position = 'fixed';
          video.style.width = '1px';
          video.style.height = '1px';
          video.style.opacity = '0.01';
          video.style.pointerEvents = 'none';
          document.body.appendChild(video);
          videoRef.current = video;

          await video.play();
          await video.requestPictureInPicture();

          setFloatingMode('video-pip');
          video.addEventListener('leavepictureinpicture', () => {
            closeFloating();
          });
          return 'video-pip';
        } catch (err) {
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            gestureBlocked = true;
          }
          await closeFloating();
        }
      }

      // If autoAttempt was blocked purely because the browser requires a user tap for PiP,
      // signal 'needs-gesture' so we can activate it immediately on the first click/tap!
      if (options?.autoAttempt && gestureBlocked) {
        return 'needs-gesture';
      }

      // 3. Fallback to compact pinned mini-window inside the viewport
      setFloatingMode('inline');
      setFloatingNotice(
        'Ventana PiP del sistema no disponible en este contexto; se activó el mini-monitor flotante en pantalla.'
      );
      return 'inline';
    },
    [closeFloating, drawCanvasFrame, floatingMode, renderDocumentPiP]
  );

  const syncFloatingMeter = useCallback(
    (telemetry: FloatingTelemetry) => {
      latestTelemetryRef.current = telemetry;
      if (floatingMode === 'document-pip') {
        renderDocumentPiP(telemetry);
      } else if (floatingMode === 'video-pip') {
        drawCanvasFrame(telemetry);
      }
    },
    [drawCanvasFrame, floatingMode, renderDocumentPiP]
  );

  useEffect(() => {
    return () => {
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  return {
    floatingMode,
    floatingNotice,
    openFloating,
    closeFloating,
    syncFloatingMeter,
  };
}
