// Типы: tsconfig.sw.json (WebWorker)
// Работа без сети: при установке сохраняем все файлы приложения, потом отдаём их из кэша.
// Список файлов и версию подставляет сборка (плагин swPlugin в vite.config.ts).
// Запросы в Monobank и любые другие адреса не трогаем — они идут в сеть как есть.

export {}; // модуль — иначе нельзя переопределить тип self
declare const self: ServiceWorkerGlobalScope;
declare const __PRECACHE__: string[];
declare const __VERSION__: string;

const CACHE = `stats-${__VERSION__}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(__PRECACHE__)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('stats-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Страница: свежая из сети, без сети — сохранённая
    event.respondWith(
      fetch(req).catch(() => caches.match('./index.html', { ignoreSearch: true }).then((r) => r ?? Response.error())),
    );
    return;
  }
  // Файлы приложения: из кэша, иначе из сети
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r ?? fetch(req)));
});
