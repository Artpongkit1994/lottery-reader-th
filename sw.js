// service worker ของเว็บส่องเลขสลาก
// 1. เก็บไฟล์ไว้ในเครื่อง โหลดครั้งแรกแล้วใช้ต่อได้แม้ไม่มีอินเทอร์เน็ต
// 2. เติมหัว COOP/COEP ให้ทุกไฟล์ เพราะ GitHub Pages ตั้งหัวเองไม่ได้ ตัวอ่านเลขจะได้ใช้หลายเธรด
// build.mjs ใส่ VERSION และ FILES ให้ทุกครั้งที่สร้างใหม่ เบราว์เซอร์จึงรู้ว่ามีรุ่นใหม่
const VERSION = 'eac49d66da8d';
const FILES = ["./","THIRD_PARTY_NOTICES.txt","js/app.js","js/ocr-worker.js","manifest.webmanifest","models/PP-OCRv6_tiny_det.tar","models/PP-OCRv6_tiny_rec.tar","ort/ort-wasm-simd-threaded.mjs","ort/ort-wasm-simd-threaded.wasm","style.css","zxing/zxing_reader.wasm"];
const CACHE = 'lotto-' + VERSION;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('lotto-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// หน้าเว็บขอให้เก็บไฟล์ที่ยังไม่มีให้ครบ (ทำหลังหน้าเว็บโหลดเสร็จ จะได้ไม่โหลดซ้ำซ้อน)
self.addEventListener('message', (e) => {
  if (e.data !== 'fill') return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const f of FILES) {
      const url = new URL(f, self.registration.scope).href;
      if (!(await cache.match(url, { ignoreSearch: true }))) {
        try { await cache.add(url); } catch { /* ลองใหม่ครั้งหน้า */ }
      }
    }
  })());
});

function isolate(res) {
  if (!res || res.status === 0 || res.type === 'opaque') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = url.pathname.endsWith('/') ? url.href : req;
    let res = await cache.match(key, { ignoreSearch: true });
    if (!res) {
      try {
        res = await fetch(req);
        if (res.ok && res.type === 'basic') cache.put(key, res.clone());
      } catch (err) {
        // ไม่มีอินเทอร์เน็ตและยังไม่เคยเก็บไฟล์นี้
        if (req.mode === 'navigate') res = await cache.match(new URL('./', self.registration.scope).href);
        if (!res) throw err;
      }
    }
    return isolate(res);
  })());
});
