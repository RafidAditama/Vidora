VIDORA PWA
==========

Cara deploy:
1. Ekstrak seluruh isi ZIP ini.
2. Upload folder/file berikut ke project Vercel: index.html, manifest.webmanifest, sw.js, folder icons, dan folder api (untuk saran pencarian).
3. Deploy menggunakan HTTPS (Vercel menyediakan HTTPS otomatis).
4. Buka URL VIDORA di Chrome Android.
5. Pilih menu browser (⋮) > Install app / Tambahkan ke layar utama.

Catatan:
- PWA hanya bisa di-install dari HTTPS atau localhost.
- Service worker menyimpan kerangka aplikasi agar halaman dapat dibuka kembali saat offline.
- Data video dan pencarian YouTube tetap membutuhkan internet dan API key yang valid.
- Permintaan ke YouTube API dan YouTube Player tidak disimpan di cache service worker.
- Ini adalah aplikasi web installable, bukan APK Android.

PUSH NOTIFIKASI (v37)
---------------------
1. Upload juga: folder api (push.js, cron.js, _lib.js) dan package.json.
2. Vercel > project > Storage / Marketplace > Upstash for Redis (paket Free) > hubungkan ke project.
3. Vercel > Settings > Environment Variables, tambahkan:
   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_SECRET, YT_API_KEY
4. Redeploy (wajib, agar variabel terbaca).
5. Di cron-job.org buat cronjob tiap 15 menit ke:
   https://ALAMAT-APP.vercel.app/api/cron?key=PUSH_SECRET
6. Di VIDORA: Pengaturan > Push notifikasi > isi PUSH_SECRET > Aktifkan.
