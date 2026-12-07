import * as webpushModule from 'web-push';
const webpush = webpushModule.default || webpushModule;
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VAPID_FILE = path.resolve(__dirname, '../.vapid-keys.json');

let vapidConfigured = false;
let cachedPublicKey = null;

function initVapid() {
  if (vapidConfigured) return cachedPublicKey;

  let publicKey = process.env.VAPID_PUBLIC_KEY;
  let privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:nhiquelaservicos@gmail.com';

  if (!publicKey || !privateKey) {
    if (fs.existsSync(VAPID_FILE)) {
      try {
        const saved = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'));
        publicKey = saved.publicKey;
        privateKey = saved.privateKey;
      } catch (e) {
        console.warn('[WebPush] Falha ao ler .vapid-keys.json:', e.message);
      }
    }
  }

  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    try {
      fs.writeFileSync(
        VAPID_FILE,
        JSON.stringify({ publicKey, privateKey, createdAt: new Date().toISOString() }, null, 2),
        'utf8'
      );
      console.log('[WebPush] Novas chaves VAPID geradas em backend/.vapid-keys.json');
    } catch (e) {
      console.warn('[WebPush] Nao foi possivel guardar .vapid-keys.json:', e.message);
    }
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  cachedPublicKey = publicKey;
  vapidConfigured = true;
  return cachedPublicKey;
}

export function getVapidPublicKey() {
  return initVapid();
}

export function parseWebPushToken(deviceToken) {
  if (!deviceToken || typeof deviceToken !== 'string') return null;
  let raw = deviceToken;
  if (raw.startsWith('webpush:')) {
    raw = raw.slice('webpush:'.length);
  } else if (!raw.trim().startsWith('{')) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.endpoint && parsed.keys?.p256dh && parsed.keys?.auth) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export async function sendWebPush(subscription, { title = 'Nhiquela', body = '', data = {}, tag, url = '/' }) {
  initVapid();

  const payload = JSON.stringify({
    title: title || 'Nhiquela',
    body: body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: tag || (data?.orderId ? `order-${data.orderId}` : 'nhiquela-notif'),
    data: {
      ...data,
      url: data?.url || url || '/',
    },
  });

  try {
    const response = await webpush.sendNotification(subscription, payload);
    return { success: true, statusCode: response?.statusCode || 201 };
  } catch (error) {
    const statusCode = error?.statusCode;
    const expired = statusCode === 404 || statusCode === 410;
    console.warn(`[WebPush] Falha ao enviar (${statusCode || 'ERR'}):`, error?.message || error);
    return { success: false, expired, statusCode, error: error?.message || String(error) };
  }
}
