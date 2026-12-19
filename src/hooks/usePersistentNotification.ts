import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import type { AlertEvent, SonometerConfig, ZoneType } from '../types/sonometer';
import {
  getZoneMeta,
  renderDynamicStatusIconDataUrl,
  renderMonochromeBadgeDataUrl,
} from '../utils/zoneHelpers';

type ExtendedNotificationOptions = NotificationOptions & {
  renotify?: boolean;
  vibrate?: number[];
};

export type NotificationPermissionState = NotificationPermission | 'unsupported';

function requestNotificationPermissionCompat(): Promise<NotificationPermission> {
  return new Promise((resolve, reject) => {
    try {
      const maybePromise = Notification.requestPermission((legacyResult) => {
        resolve(legacyResult);
      });
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

export function usePersistentNotification() {
  const [permission, setPermission] = useState<NotificationPermissionState>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [isInIframe] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  });

  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastLivePushRef = useRef<number>(0);
  const lastLiveZoneRef = useRef<ZoneType | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          if (registration) {
            swRegRef.current = registration;
          }
        },
      });
    } catch {
      // SW registration may be skipped in restricted contexts
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (reg) swRegRef.current = reg;
        })
        .catch(() => {});

      navigator.serviceWorker.ready
        .then((reg) => {
          swRegRef.current = reg;
        })
        .catch(() => {});
    }

    if ('permissions' in navigator && navigator.permissions?.query) {
      let permStatus: PermissionStatus | null = null;
      navigator.permissions
        .query({ name: 'notifications' })
        .then((status) => {
          permStatus = status;
          if ('Notification' in window) {
            setPermission(Notification.permission);
          }
          status.onchange = () => {
            if ('Notification' in window) {
              setPermission(Notification.permission);
            }
          };
        })
        .catch(() => {});

      return () => {
        if (permStatus) permStatus.onchange = null;
      };
    }
  }, []);

  const showSystemNotification = useCallback(
    async (title: string, options: ExtendedNotificationOptions) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return false;
      if (Notification.permission !== 'granted') return false;

      try {
        let reg = swRegRef.current;
        if (!reg && 'serviceWorker' in navigator) {
          reg = (await navigator.serviceWorker.getRegistration().catch(() => undefined)) ?? null;
          if (!reg) {
            reg = await Promise.race([
              navigator.serviceWorker.ready,
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
            ]);
          }
          if (reg) swRegRef.current = reg;
        }

        if (reg && 'showNotification' in reg) {
          await reg.showNotification(title, options);
          setNotificationError(null);
          setLastSyncedAt(Date.now());
          return true;
        }

        // Standard desktop fallback without SW-only options (renotify/vibrate)
        const { renotify: _r, vibrate: _v, ...desktopOpts } = options;
        new Notification(title, desktopOpts);
        setNotificationError(null);
        setLastSyncedAt(Date.now());
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo publicar en la barra de notificaciones del sistema.';
        setNotificationError(msg);
        return false;
      }
    },
    []
  );

  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported');
      setNotificationError('Este navegador no soporta la API de notificaciones.');
      return false;
    }

    try {
      const result = await requestNotificationPermissionCompat();
      setPermission(result);

      if (result === 'granted') {
        setNotificationError(null);
        await showSystemNotification('Sonómetro AV · Barra Activa', {
          body: 'La alerta de color permanecerá activa en tu barra de notificaciones mientras monitoreas.',
          tag: 'av-sonometer-live',
          icon: renderDynamicStatusIconDataUrl('ideal', 65),
          badge: renderMonochromeBadgeDataUrl(),
          silent: true,
          renotify: false,
        });
        return true;
      }

      if (isInIframe) {
        setNotificationError(
          'El navegador bloquea los permisos de notificación dentro de la vista previa integrada. Abre la app en una pestaña nueva o instálala como PWA.'
        );
      } else {
        setNotificationError(
          'Permiso bloqueado en el navegador. Haz clic en el icono de candado junto a la URL para permitir Notificaciones.'
        );
      }
      return false;
    } catch {
      setNotificationError(
        isInIframe
          ? 'No se pueden pedir permisos dentro de esta vista previa. Abre la app en una pestaña nueva.'
          : 'No se pudo solicitar permiso de notificaciones en este navegador.'
      );
      return false;
    }
  }, [isInIframe, showSystemNotification]);

  const syncDocumentTabIndicator = useCallback(
    (isActive: boolean, zone: ZoneType, db: number) => {
      if (typeof document === 'undefined') return;
      const faviconEl = document.getElementById('dynamic-favicon') as HTMLLinkElement | null;

      if (!isActive) {
        document.title = 'Sonómetro AV Auditorio';
        if (faviconEl) {
          faviconEl.type = 'image/svg+xml';
          faviconEl.href = '/icon.svg';
        }
        return;
      }

      const meta = getZoneMeta(zone);
      const colorSymbol = zone === 'ideal' ? '🟢' : zone === 'low' ? '🟠' : '🔴';
      document.title = `${colorSymbol} ${Math.round(db)} dB · ${meta.shortLabel} | Sonómetro AV`;

      if (faviconEl) {
        faviconEl.type = 'image/png';
        faviconEl.href = renderDynamicStatusIconDataUrl(zone, db);
      }
    },
    []
  );

  const syncPersistentLiveNotification = useCallback(
    async (params: {
      isActive: boolean;
      db: number;
      avgDb: number;
      zone: ZoneType;
      avgZone: ZoneType;
      config: SonometerConfig;
    }) => {
      const { isActive, db, avgDb, zone, avgZone, config } = params;
      syncDocumentTabIndicator(isActive, zone, db);

      if (!isActive || !config.persistentNotificationEnabled || permission !== 'granted') {
        return;
      }

      const now = Date.now();
      const zoneChanged = lastLiveZoneRef.current !== zone;
      const elapsed = now - lastLivePushRef.current;

      if (!zoneChanged && elapsed < 1800) {
        return;
      }

      lastLivePushRef.current = now;
      lastLiveZoneRef.current = zone;

      const meta = getZoneMeta(zone);
      const avgMeta = getZoneMeta(avgZone);
      const colorSquare = zone === 'ideal' ? '🟩' : zone === 'low' ? '🟧' : '🟥';
      const title = `${colorSquare} ${meta.statusTag.toUpperCase()} ${meta.shortLabel} · ${Math.round(db)} dB`;
      const body = `Prom. ${config.avgWindowSec}s: ${avgDb.toFixed(1)} dB (${avgMeta.shortLabel}) · Rango ideal ${config.lowThresholdDb}–${config.highThresholdDb} dB`;

      await showSystemNotification(title, {
        body,
        tag: 'av-sonometer-live',
        icon: renderDynamicStatusIconDataUrl(zone, db),
        badge: renderMonochromeBadgeDataUrl(),
        silent: true,
        renotify: false,
      });
    },
    [permission, showSystemNotification, syncDocumentTabIndicator]
  );

  const pushThresholdAlertNotification = useCallback(
    async (alert: AlertEvent, enabled: boolean) => {
      if (!enabled || permission !== 'granted') return;
      const meta = getZoneMeta(alert.zone);
      const symbol = alert.zone === 'low' ? '🟠' : '🔴';

      await showSystemNotification(`${symbol} ALERTA AV · ${meta.alertTitle}`, {
        body: alert.message,
        tag: 'av-sonometer-alert',
        icon: renderDynamicStatusIconDataUrl(alert.zone, alert.avgDb),
        badge: renderMonochromeBadgeDataUrl(),
        silent: false,
        renotify: true,
        vibrate: [180, 90, 180],
      });
    },
    [permission, showSystemNotification]
  );

  const clearNotifications = useCallback(async () => {
    syncDocumentTabIndicator(false, 'ideal', 0);
    lastLiveZoneRef.current = null;

    if (!swRegRef.current) return;
    try {
      const notifications = await swRegRef.current.getNotifications({
        tag: 'av-sonometer-live',
      });
      notifications.forEach((n) => n.close());
      const alerts = await swRegRef.current.getNotifications({
        tag: 'av-sonometer-alert',
      });
      alerts.forEach((n) => n.close());
    } catch {
      // Ignore cleanup errors
    }
  }, [syncDocumentTabIndicator]);

  return {
    permission,
    notificationError,
    lastSyncedAt,
    isInIframe,
    requestPermission,
    syncPersistentLiveNotification,
    pushThresholdAlertNotification,
    clearNotifications,
  };
}
