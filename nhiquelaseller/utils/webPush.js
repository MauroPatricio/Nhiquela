import { Platform } from 'react-native';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushSupported() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  return Boolean(
    'Notification' in window &&
      'serviceWorker' in navigator &&
      'PushManager' in window
  );
}

export function getNotificationPermission() {
  if (!isWebPushSupported()) return 'unsupported';
  return window.Notification.permission || 'default';
}

export async function syncExistingWebPush({ api, userId } = {}) {
  try {
    if (!isWebPushSupported() || window.Notification.permission !== 'granted') return null;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub && api) {
      const { data } = await api.get('/notifications/vapid-public-key');
      if (!data?.publicKey) return null;
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(data.publicKey),
      });
    }
    if (sub && api) {
      await api.post('/notifications/web-subscribe', {
        subscription: sub.toJSON ? sub.toJSON() : sub,
        userId: userId || null,
      });
    }
    return sub;
  } catch (e) {
    return null;
  }
}

export async function subscribeToWebPush({ api, userId } = {}) {
  if (!isWebPushSupported()) {
    return { ok: false, reason: 'unsupported' };
  }

  const permission = await window.Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, reason: permission };
  }

  const reg = await navigator.serviceWorker.register('/sw.js').catch(() => navigator.serviceWorker.ready);
  const readyReg = reg?.pushManager ? reg : await navigator.serviceWorker.ready;

  let sub = await readyReg.pushManager.getSubscription();
  if (!sub) {
    const { data } = await api.get('/notifications/vapid-public-key');
    if (!data?.publicKey) {
      return { ok: false, reason: 'missing_vapid' };
    }
    sub = await readyReg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(data.publicKey),
    });
  }

  await api.post('/notifications/web-subscribe', {
    subscription: sub.toJSON ? sub.toJSON() : sub,
    userId: userId || null,
  });

  return { ok: true, subscription: sub };
}
