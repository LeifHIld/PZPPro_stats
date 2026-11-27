// Самообновление (R-21): iPhone держит Stats в памяти, поэтому проверяем новую версию
// при каждом возвращении в приложение и раз в 30 минут. Новый service worker сразу берёт
// управление (skipWaiting + clients.claim), и тогда приложение перезапускается само.
// Если человек в этот момент что-то вводит — не мешаем: показываем плашку «Обновить».

const CHECK_EVERY = 30 * 60 * 1000;

/** Сейчас перезапуск помешал бы: курсор в поле ввода. */
export function isBusy(doc: Document = document): boolean {
  const el = doc.activeElement;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable === true;
}

function showBanner(): void {
  if (document.getElementById('update-banner')) return;
  const box = document.createElement('div');
  box.id = 'update-banner';
  box.setAttribute('role', 'status');
  box.innerHTML = '<span>Есть новая версия Stats</span><button type="button">Обновить</button>';
  box.querySelector('button')!.addEventListener('click', () => location.reload());
  document.body.appendChild(box);
}

export function setupAutoUpdate(): void {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller; // первый запуск — перезапуск не нужен
  let reloading = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    if (isBusy()) {
      showBanner();
      return;
    }
    reloading = true;
    location.reload();
  });

  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      const check = () => void reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      window.addEventListener('pageshow', check);
      setInterval(check, CHECK_EVERY);
    })
    .catch(() => {});
}
