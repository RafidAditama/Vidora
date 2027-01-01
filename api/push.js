// Daftar / berhenti / tes push notifikasi.
const L = require('./_lib');
const MAX_DEVICES = 5;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (code, error) => res.status(code).json({ error });
  const lack = L.missing();
  if (lack.length) return fail(503, 'Server belum diatur: ' + lack.join(', '));
  if (req.method === 'GET') return res.status(200).json({ key: L.env.VAPID_PUBLIC_KEY });
  if (req.method !== 'POST') return fail(405, 'Metode tidak didukung.');

  const { action, code, sub, channels } = req.body || {};
  if (!L.secretOk(code)) return fail(401, 'Kode push salah.');
  if (!sub || !L.endpointOk(sub.endpoint) || !sub.keys) return fail(400, 'Data langganan tidak valid.');
  const id = L.idOf(sub.endpoint);
  try {
    if (action === 'unsub') {
      await L.redis('HDEL', 'vidora:devices', id);
    } else if (action === 'test') {
      const ok = await L.send({ id, sub }, { title: 'VIDORA', body: 'Push notifikasi aktif 🎉', url: './#/following', tag: 'tes' });
      if (!ok) return fail(502, 'Tes gagal dikirim. Matikan lalu aktifkan lagi.');
    } else if (action === 'sub') {
      const all = await L.devices();
      if (all.length >= MAX_DEVICES && !all.some(d => d.id === id)) return fail(409, 'Sudah ' + MAX_DEVICES + ' perangkat terdaftar.');
      const list = (Array.isArray(channels) ? channels : []).filter(c => /^UC[\w-]{22}$/.test(c)).slice(0, 150);
      await L.redis('HSET', 'vidora:devices', id, JSON.stringify({ sub: { endpoint: sub.endpoint, keys: sub.keys }, channels: list }));
    } else return fail(400, 'Aksi tidak dikenal.');
    res.status(200).json({ ok: true });
  } catch {
    fail(502, 'Database atau layanan push gagal dihubungi.');
  }
};
