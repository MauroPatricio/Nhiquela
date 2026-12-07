// Web-safe shim for expo-notifications on PWA / browser environments
export const AndroidImportance = {
  UNKNOWN: 0,
  UNSPECIFIED: 1,
  NONE: 2,
  MIN: 3,
  LOW: 4,
  DEFAULT: 5,
  HIGH: 6,
  MAX: 7,
};

export const AndroidNotificationPriority = {
  MIN: 'min',
  LOW: 'low',
  DEFAULT: 'default',
  HIGH: 'high',
  MAX: 'max',
};

export const AndroidNotificationVisibility = {
  UNKNOWN: 0,
  PUBLIC: 1,
  PRIVATE: 2,
  SECRET: 3,
};

export function setNotificationHandler() {}

export async function setNotificationChannelAsync() {
  return null;
}

export async function setNotificationCategoryAsync() {
  return null;
}

export async function registerTaskAsync() {
  return null;
}

export async function unregisterTaskAsync() {
  return null;
}

export async function getPermissionsAsync() {
  if (typeof window !== 'undefined' && 'Notification' in window) {
    const perm = window.Notification.permission;
    return {
      status: perm === 'granted' ? 'granted' : perm === 'denied' ? 'denied' : 'undetermined',
      granted: perm === 'granted',
      canAskAgain: perm !== 'denied',
    };
  }
  return { status: 'denied', granted: false, canAskAgain: false };
}

export async function requestPermissionsAsync() {
  if (typeof window !== 'undefined' && 'Notification' in window && typeof window.Notification.requestPermission === 'function') {
    try {
      const perm = await window.Notification.requestPermission();
      return {
        status: perm === 'granted' ? 'granted' : perm === 'denied' ? 'denied' : 'undetermined',
        granted: perm === 'granted',
        canAskAgain: perm !== 'denied',
      };
    } catch {
      return { status: 'denied', granted: false, canAskAgain: false };
    }
  }
  return { status: 'denied', granted: false, canAskAgain: false };
}

export async function getDevicePushTokenAsync() {
  return { type: 'web', data: null };
}

export async function getExpoPushTokenAsync() {
  return { type: 'expo', data: null };
}

export async function getPresentedNotificationsAsync() {
  return [];
}

export async function scheduleNotificationAsync(request) {
  try {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'granted' &&
      request?.content?.title
    ) {
      const title = request.content.title;
      const body = request.content.body || '';
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.ready;
          if (reg && typeof reg.showNotification === 'function') {
            await reg.showNotification(title, { body, icon: '/icon-192.png', badge: '/icon-192.png' });
            return 'web-sw';
          }
        } catch {
          // fallback below
        }
      }
      new window.Notification(title, { body, icon: '/icon-192.png' });
    }
  } catch {
    // Ignore browser notification errors in restricted contexts
  }
  return 'web-noop';
}

export async function dismissNotificationAsync() {}
export async function dismissAllNotificationsAsync() {}
export async function cancelScheduledNotificationAsync() {}
export async function cancelAllScheduledNotificationsAsync() {}
export async function setBadgeCountAsync() { return true; }

export function addNotificationReceivedListener() {
  return { remove: () => {} };
}

export function addNotificationResponseReceivedListener() {
  return { remove: () => {} };
}

export function removeNotificationSubscription() {}
