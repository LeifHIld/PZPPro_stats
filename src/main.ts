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
import { META_MODE, mountOnboarding } from './screens/onboarding';
import { mountHome, startHistory } from './screens/home';
import { setupAutoUpdate } from './ui/update';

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
  if (document.body.classList.contains('no-tabs')) return;
  if (location.hash === '#/add') {
    // Шторка «Новая операция» — задача R-10
    history.replaceState(null, '', '#/' + tabFromHash(sessionStorage.getItem('lastTab') ?? ''));
  }
  const id = tabFromHash(location.hash);
  sessionStorage.setItem('lastTab', id);
  const tab = TABS.find((t) => t.id === id)!;
  unmount?.();
  unmount = null;
  if (id === 'home') {
    screen.innerHTML = '';
    getDb().then((db) => {
      if (tabFromHash(location.hash) === 'home') unmount = mountHome(screen, { db });
    });
  } else {
    screen.innerHTML = `<h1 class="screen-title">${tab.label}</h1><p class="screen-note">${NOTES[id]}</p>`;
  }
  tabs.innerHTML = renderTabs(id);
  document.title = `${tab.label} · Stats`;
}

let unmount: (() => void) | null = null;

async function start(): Promise<void> {
  window.addEventListener('hashchange', show);
  try {
    const db = await getDb();
    if (!(await db.getMeta(META_MODE))) {
      // Первый запуск — сначала подключение Monobank или ручной режим
      document.body.classList.add('no-tabs');
      document.title = 'Stats';
      mountOnboarding(screen, {
        db,
        onDone: () => {
          document.body.classList.remove('no-tabs');
          history.replaceState(null, '', '#/home');
          show();
          void startHistory(db);
        },
      });
      return;
    }
    // История за выбранные месяцы: начать или продолжить с того же места
    void startHistory(db);
  } catch (e) {
    console.error('Хранилище не открылось', e);
  }
  show();
}

void start();

// Работа без сети — только в собранной версии (в разработке кэш мешал бы правкам)
// и самообновление при возвращении в приложение (R-21)
if (import.meta.env.PROD) setupAutoUpdate();
