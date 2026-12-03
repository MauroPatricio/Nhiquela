export const RESULTS = {
  UNAVAILABLE: 'unavailable',
  DENIED: 'denied',
  BLOCKED: 'blocked',
  GRANTED: 'granted',
  LIMITED: 'limited',
};

export const PERMISSIONS = {
  ANDROID: {},
  IOS: {},
};

export async function check() {
  return RESULTS.GRANTED;
}

export async function request() {
  return RESULTS.GRANTED;
}

export async function openSettings() {
  return undefined;
}

export default {
  RESULTS,
  PERMISSIONS,
  check,
  request,
  openSettings,
};
