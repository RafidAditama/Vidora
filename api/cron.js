// Dipanggil berkala (cron-job.org): cek video baru / live lalu kirim push.
const L = require('./_lib');
const PER_RUN = 30; // channel per pemanggilan, bergiliran, supaya kuota YouTube hemat

async function yt(path, params) {
  const url = new URL('https://www.googleapis.com/youtube/v3/' + path);
  Object.entries({ ...params, key: L.env.YT_API_KEY }).forEach(([k, v]) => url.searchParams.set(k, v));
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  const d = await r.json();
  if (!r.ok) { const e = new Error(d.error?.message || 'YouTube gagal'); e.status = r.status; throw e; }
  return d;
}

// Bandingkan dengan data lama. Channel yang baru pertama dicek tidak membanjiri notifikasi.
function compare(old, videos, now = Date.now()) {
  const map = { ...old }, events = [], first = !old;
  for (const v of videos.slice().reverse()) {
    const was = map[v.id], state = v.snippet.liveBroadcastContent;
    const recent = now - new Date(v.snippet.publishedAt) < 2 * 86400000;
    if (state === 'live') {
      if (was !== 'live') events.push({ v, live: true });
      map[v.id] = 'live';
    } else if (state === 'upcoming') map[v.id] = 'soon';
    else {
      if (!first && (!was ? recent : was === 'soon')) events.push({ v, live: false });
      map[v.id] = 'done';
    }
  }
  return { map: Object.fromEntries(Object.entries(map).slice(-30)), events };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const given = req.query.key || String(req.headers.authorization || '').replace(/^Bearer /, '');
  const lack = L.missing(['YT_API_KEY']);
  if (lack.length) return res.status(503).json({ error: 'Belum diatur: ' + lack.join(', ') });
  if (!L.secretOk(given)) return res.status(401).json({ error: 'Kunci salah.' });
  try {
    const devices = await L.devices();
    const channels = [...new Set(devices.flatMap(d => d.channels))].sort();
    if (!channels.length) return res.status(200).json({ checked: 0, sent: 0 });

    const cursor = Number(await L.redis('GET', 'vidora:cursor') || 0) % channels.length;
    const batch = [...channels.slice(cursor), ...channels.slice(0, cursor)].slice(0, PER_RUN);
    await L.redis('SET', 'vidora:cursor', String(cursor + batch.length));

    const uploads = await Promise.all(batch.map(async c => {
      try {
        const d = await yt('playlistItems', { part: 'contentDetails', playlistId: 'UU' + c.slice(2), maxResults: 5 });
        return { c, ids: d.items.map(i => i.contentDetails.videoId) };
      } catch (e) { if (e.status === 404) return { c, ids: [] }; return null; }
    }));
    const good = uploads.filter(Boolean);
    if (!good.length) throw new Error('YouTube tidak bisa dihubungi. Cek YT_API_KEY dan kuota.');
    const ids = good.flatMap(u => u.ids), videos = new Map();
    for (let i = 0; i < ids.length; i += 50) {
      const d = await yt('videos', { part: 'snippet', id: ids.slice(i, i + 50).join(',') });
      d.items.forEach(v => videos.set(v.id, v));
    }

    const events = [];
    for (const { c, ids: list } of good) {
      const old = JSON.parse(await L.redis('HGET', 'vidora:seen', c) || 'null');
      const r = compare(old, list.map(id => videos.get(id)).filter(Boolean));
      await L.redis('HSET', 'vidora:seen', c, JSON.stringify(r.map));
      events.push(...r.events.map(e => ({ ...e, c })));
    }

    let sent = 0;
    for (const d of devices) {
      const mine = events.filter(e => d.channels.includes(e.c)).sort((a, b) => b.live - a.live).slice(0, 5);
      const results = await Promise.all(mine.map(({ v, live }) => L.send(d, {
        title: (live ? '🔴 LIVE: ' : 'Video baru: ') + v.snippet.channelTitle,
        body: v.snippet.title,
        icon: v.snippet.thumbnails?.medium?.url,
        url: './#/watch/' + v.id,
        tag: v.id + (live ? ':live' : '')
      })));
      sent += results.filter(Boolean).length;
    }
    res.status(200).json({ checked: good.length, sent });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
};
module.exports.compare = compare;
