import '@fontsource/inter/cyrillic-400.css';
import '@fontsource/inter/cyrillic-500.css';
import '@fontsource/inter/cyrillic-600.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/manrope/cyrillic-700.css';
import '@fontsource/manrope/cyrillic-800.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import './styles.css';
import { renderTabs, tabFromHash, TABS } from './ui/tabs';
import { getDb } from './data/store';

// Открываем хранилище сразу при запуске
getDb().catch((e) => console.error('Хранилище не открылось', e));

// Пока экраны пустые: их наполнят задачи этапов Б–Г.
const NOTES: Record<string, string> = {
  home: 'Здесь будут баланс, траты за месяц и бюджет.',
  accounts: 'Здесь будут карты Monobank и счета, которые вы ведёте вручную.',
  analytics: 'Здесь будут траты по категориям и по месяцам.',
  goals: 'Здесь будут банки Monobank с прогрессом до цели.',
};

const screen = document.getElementById('screen')!;
const tabs = document.getElementById('tabs')!;

function show(): void {
  if (location.hash === '#/add') {
    // Шторка «Новая операция» — задача R-10
    history.replaceState(null, '', '#/' + tabFromHash(sessionStorage.getItem('lastTab') ?? ''));
  }
  const id = tabFromHash(location.hash);
  sessionStorage.setItem('lastTab', id);
  const tab = TABS.find((t) => t.id === id)!;
  screen.innerHTML = `<h1 class="screen-title">${tab.label}</h1><p class="screen-note">${NOTES[id]}</p>`;
  tabs.innerHTML = renderTabs(id);
  document.title = `${tab.label} · Stats`;
}

window.addEventListener('hashchange', show);
show();

// Работа без сети — только в собранной версии (в разработке кэш мешал бы правкам)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
