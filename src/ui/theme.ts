// Тема (R-19): «Светлая», «Как в iPhone» (по умолчанию), «Тёмная».
// Хранится в localStorage, а не в базе — её нужно знать до отрисовки первого кадра (см. index.html).

export type Theme = 'light' | 'auto' | 'dark';
const KEY = 'stats-theme';

export function getTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : 'auto';
  } catch {
    return 'auto';
  }
}

export function applyTheme(t: Theme, doc: Document = document): void {
  if (t === 'auto') delete doc.documentElement.dataset.theme;
  else doc.documentElement.dataset.theme = t;
  // Цвет полосы браузера/статус-бара: при ручной теме — её цвет, иначе — по системе
  doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const forDark = (m.getAttribute('media') ?? '').includes('dark');
    if (t === 'auto') m.content = forDark ? '#0D0E16' : '#F3F4F9';
    else m.content = t === 'dark' ? '#0D0E16' : '#F3F4F9';
  });
}

export function setTheme(t: Theme): void {
  try {
    if (t === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch {
    // приватный режим — тема просто не запомнится
  }
  applyTheme(t);
}
