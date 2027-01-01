// Dipakai bersama oleh push.js dan cron.js (berkas berawalan _ bukan alamat publik).
const crypto = require('crypto');
const webpush = require('web-push');

const env = process.env;
const REDIS_URL = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;

function missing(extra = []) {
  const list = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'PUSH_SECRET', ...extra].filter(k => !env[k]);
  if (!REDIS_URL || !REDIS_TOKEN) list.push('database Redis (KV_REST_API_URL, KV_REST_API_TOKEN)');
  return list;
}

async function redis(...command) {
  const r = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + REDIS_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(command)
  });
  const d = await r.json();
  if (!r.ok || d.error) throw new Error(d.error || 'Redis gagal');
  return d.result;
}

const secretOk = s => {
  const hash = x => crypto.createHash('sha256').update(String(x || '')).digest();
  return !!env.PUSH_SECRET && crypto.timingSafeEqual(hash(s), hash(env.PUSH_SECRET));
};

// Hanya layanan push resmi browser; mencegah server disuruh memanggil alamat lain.
const endpointOk = url => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/.test(u.hostname);
  } catch { return false; }
};

const idOf = endpoint => crypto.createHash('sha256').update(endpoint).digest('hex');

async function devices() {
  const raw = await redis('HGETALL', 'vidora:devices') || [];
  const out = [];
  for (let i = 0; i < raw.length; i += 2) out.push({ id: raw[i], ...JSON.parse(raw[i + 1]) });
  return out;
}

// true bila terkirim; perangkat yang sudah tidak berlaku dihapus.
async function send(device, payload) {
  webpush.setVapidDetails(env.VAPID_SUBJECT || 'mailto:admin@example.com', env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  try {
    await webpush.sendNotification(device.sub, JSON.stringify(payload), { TTL: 6 * 3600, urgency: 'high', timeout: 8000 });
    return true;
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) await redis('HDEL', 'vidora:devices', device.id);
    return false;
  }
}

module.exports = { env, missing, redis, secretOk, endpointOk, idOf, devices, send };
