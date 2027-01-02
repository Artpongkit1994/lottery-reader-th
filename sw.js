// service worker ของเว็บส่องเลขสลาก
// 1. เก็บไฟล์ไว้ในเครื่อง โหลดครั้งแรกแล้วใช้ต่อได้แม้ไม่มีอินเทอร์เน็ต
// 2. เติมหัว COOP/COEP ให้ทุกไฟล์ เพราะ GitHub Pages ตั้งหัวเองไม่ได้ ตัวอ่านเลขจะได้ใช้หลายเธรด
// build.mjs ใส่ VERSION และ FILES (ชื่อไฟล์ -> รหัสเนื้อไฟล์) ให้ทุกครั้งที่สร้างใหม่
// เวลามีรุ่นใหม่ โหลดใหม่เฉพาะไฟล์ที่เปลี่ยน ไฟล์ใหญ่ที่ไม่เปลี่ยน (ตัวอ่านเลข โมเดล) ใช้ของเดิมต่อ
const VERSION = 'f04b9a414b80';
const FILES = {"THIRD_PARTY_NOTICES.txt":"b04a210dbb","./":"bdc860015f","js/app.js":"8d327221fc","js/ocr-worker.js":"36707279f5","manifest.webmanifest":"399b951b60","models/PP-OCRv6_tiny_det.tar":"1393069136","models/PP-OCRv6_tiny_rec.tar":"4c8318eb49","ort/ort-wasm-simd-threaded.mjs":"15c3086f3c","ort/ort-wasm-simd-threaded.wasm":"2d9c0f24c8","style.css":"c7e0b61f82","zxing/zxing_reader.wasm":"29189ae825"};
const CACHE = 'lotto-files';

const scope = () => self.registration.scope;
const pathOf = (url) => {
  const rel = url.href.startsWith(scope()) ? url.href.slice(scope().length).split(/[?#]/)[0] : null;
  return rel === '' || rel === 'index.html' ? './' : rel;
};
const keyOf = (path) => new URL(path, scope()).href + '?v=' + FILES[path];

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // ลบแคชแบบเก่า (รุ่นก่อนใช้ชื่อ lotto-<รุ่น>) และไฟล์ที่ไม่ใช่รุ่นปัจจุบัน
    for (const k of await caches.keys()) if (k.startsWith('lotto-') && k !== CACHE) await caches.delete(k);
    const cache = await caches.open(CACHE);
    const keep = new Set(Object.keys(FILES).map(keyOf));
    for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
    await self.clients.claim();
  })());
});

async function fetchAndStore(path) {
  const res = await fetch(new URL(path, scope()).href, { cache: 'no-cache' });
  if (res.ok && res.type === 'basic') await (await caches.open(CACHE)).put(keyOf(path), res.clone());
  return res;
}

// หน้าเว็บขอให้เก็บไฟล์ที่ยังไม่มีให้ครบ (ทำหลังหน้าเว็บโหลดเสร็จ จะได้ไม่โหลดซ้ำซ้อน)
self.addEventListener('message', (e) => {
  if (e.data !== 'fill') return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const path of Object.keys(FILES)) {
      if (!(await cache.match(keyOf(path)))) {
        try { await fetchAndStore(path); } catch { /* ลองใหม่ครั้งหน้า */ }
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
    const path = pathOf(url);
    // หน้าเว็บ: ขอจากเน็ตก่อน จะได้รุ่นล่าสุดเสมอ ถ้าไม่มีเน็ตใช้ของที่เก็บไว้
    if (req.mode === 'navigate') {
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok && path === './' && FILES['./']) cache.put(keyOf('./'), res.clone());
        return isolate(res);
      } catch (err) {
        const old = (await cache.match(keyOf('./'))) || (await cache.match(new URL('./', scope()).href, { ignoreSearch: true }));
        if (old) return isolate(old);
        throw err;
      }
    }
    // ไฟล์ของเว็บ: ใช้ของที่เก็บไว้ถ้าตรงรุ่น ไม่งั้นโหลดใหม่แล้วเก็บ
    if (path && FILES[path]) {
      const hit = await cache.match(keyOf(path));
      if (hit) return isolate(hit);
      return isolate(await fetchAndStore(path));
    }
    return isolate(await fetch(req));
  })());
});
