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
import { mountAddSheet } from './screens/add';
import { mountAccounts } from './screens/accounts';
import { mountGoals } from './screens/goals';
import { mountCategories } from './screens/categories';
import { mountBudget } from './screens/budget';
import { mountOperations } from './screens/operations';
import { mountAnalytics } from './screens/analytics';
import { mountSettings } from './screens/settings';

// Пока экраны пустые: их наполнят задачи этапов Б–Г.
const NOTES: Record<string, string> = {
  home: 'Здесь будут баланс, траты за месяц и бюджет.',
  accounts: 'Здесь будут карты Monobank и счета, которые вы ведёте вручную.',
  analytics: 'Здесь будут траты по категориям и по месяцам.',
  goals: 'Здесь будут банки Monobank с прогрессом до цели.',
};

const screen = document.getElementById('screen')!;
const tabs = document.getElementById('tabs')!;

let closeSheet: (() => void) | null = null;

type DbT = Awaited<ReturnType<typeof getDb>>;
const PAGES: Record<string, { title: string; mount: (root: HTMLElement, db: DbT) => () => void }> = {
  '#/categories': { title: 'Категории', mount: (root, db) => mountCategories(root, { db }) },
  '#/budget': { title: 'Бюджет', mount: (root, db) => mountBudget(root, { db }) },
  '#/operations': { title: 'Операции', mount: (root, db) => mountOperations(root, { db }) },
  '#/settings': { title: 'Настройки', mount: (root, db) => mountSettings(root, { db }) },
};

function show(): void {
  if (document.body.classList.contains('no-tabs')) return;
  if (location.hash === '#/add') {
    // Шторка «Новая операция» поверх текущей вкладки (R-10)
    const last = tabFromHash(sessionStorage.getItem('lastTab') ?? '');
    if (!screen.hasChildNodes()) renderTab(last);
    if (!closeSheet) {
      closeSheet = () => {}; // занято, пока открывается
      getDb().then((db) => {
        closeSheet = mountAddSheet(document.body, {
          db,
          onClose: () => {
            closeSheet = null;
            if (location.hash === '#/add') history.replaceState(null, '', '#/' + last);
            renderTab(tabFromHash(location.hash)); // перерисовать — новая операция видна сразу
          },
        });
      });
    }
    return;
  }
  closeSheet?.(); // ушли со шторки кнопкой «назад»
  // Экраны без своей вкладки: «Категории», «Бюджет»
  const page = PAGES[location.hash];
  if (page) {
    unmount?.();
    unmount = null;
    const seq = ++renderSeq;
    screen.innerHTML = '';
    getDb().then((db) => {
      if (seq === renderSeq) unmount = page.mount(screen, db);
    });
    tabs.innerHTML = renderTabs(tabFromHash(sessionStorage.getItem('lastTab') ?? ''));
    document.title = `${page.title} · Stats`;
    window.scrollTo(0, 0);
    return;
  }
  renderTab(tabFromHash(location.hash));
}

function renderTab(id: ReturnType<typeof tabFromHash>): void {
  sessionStorage.setItem('lastTab', id);
  const tab = TABS.find((t) => t.id === id)!;
  unmount?.();
  unmount = null;
  const seq = ++renderSeq; // если за время открытия базы сменили вкладку — не рисуем старую
  const mount = (fn: (db: Awaited<ReturnType<typeof getDb>>) => () => void) => {
    screen.innerHTML = '';
    getDb().then((db) => {
      if (seq === renderSeq) unmount = fn(db);
    });
  };
  if (id === 'home') {
    mount((db) => mountHome(screen, { db }));
  } else if (id === 'accounts') {
    mount((db) => mountAccounts(screen, { db }));
  } else if (id === 'analytics') {
    mount((db) => mountAnalytics(screen, { db }));
  } else if (id === 'goals') {
    mount((db) => mountGoals(screen, { db }));
  } else {
    screen.innerHTML = `<h1 class="screen-title">${tab.label}</h1><p class="screen-note">${NOTES[id]}</p>`;
  }
  tabs.innerHTML = renderTabs(id);
  document.title = `${tab.label} · Stats`;
}

let unmount: (() => void) | null = null;
let renderSeq = 0;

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
