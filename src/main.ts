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
import './styles-workouts.css';
import { renderTabs, tabFromHash, TABS, type TabId } from './ui/tabs';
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
import { mountWork } from './screens/work';
import { mountWorkoutToday } from './screens/workoutToday';
import { mountWorkoutHistory, mountWorkoutProgress } from './screens/workoutHistory';
import { mountPrograms, mountProgramEdit } from './screens/programs';
import { mountWorkout } from './screens/workout';
import { rememberRoute, renderSwitcher, renderWorkoutTabs, routeFromHash, startHash, WORKOUT_TABS, type Route } from './ui/sections';

const screen = document.getElementById('screen')!;
const tabs = document.getElementById('tabs')!;
const sections = document.getElementById('sections')!;

let closeSheet: (() => void) | null = null;
let unmount: (() => void) | null = null;
let renderSeq = 0;

type DbT = Awaited<ReturnType<typeof getDb>>;
type Mount = (root: HTMLElement, db: DbT) => () => void;

// Экраны без своей вкладки: «Категории», «Бюджет», «Операции», «Настройки»
const PAGES: Record<string, { title: string; mount: Mount }> = {
  '#/categories': { title: 'Категории', mount: (root, db) => mountCategories(root, { db }) },
  '#/budget': { title: 'Бюджет', mount: (root, db) => mountBudget(root, { db }) },
  '#/operations': { title: 'Операции', mount: (root, db) => mountOperations(root, { db }) },
  '#/settings': { title: 'Настройки', mount: (root, db) => mountSettings(root, { db }) },
};

// Вкладки «Денег»
const MONEY: Record<TabId, Mount> = {
  home: (root, db) => mountHome(root, { db }),
  accounts: (root, db) => mountAccounts(root, { db }),
  analytics: (root, db) => mountAnalytics(root, { db }),
  goals: (root, db) => mountGoals(root, { db }),
};

// Вкладки тренировок (план 002)
const WORKOUTS: Record<string, Mount> = {
  today: (root, db) => mountWorkoutToday(root, { db }),
  history: (root, db) => mountWorkoutHistory(root, { db }),
  progress: (root, db) => mountWorkoutProgress(root, { db }),
  programs: (root, db) => mountPrograms(root, { db }),
};
const WORK: Mount = (root, db) => mountWork(root, { db });

function mountInto(fn: Mount): void {
  unmount?.();
  unmount = null;
  const seq = ++renderSeq; // если за время открытия базы сменили экран — не рисуем старый
  screen.innerHTML = '';
  getDb().then((db) => {
    if (seq === renderSeq) unmount = fn(screen, db);
  });
}

function setChrome(section: Route['section'] | null, tabsHtml: string | null): void {
  sections.hidden = section === null;
  document.body.classList.toggle('has-sections', section !== null);
  if (section) sections.innerHTML = renderSwitcher(section);
  document.body.classList.toggle('tabs-hidden', tabsHtml === null);
  if (tabsHtml !== null) tabs.innerHTML = tabsHtml;
}

function show(): void {
  if (document.body.classList.contains('no-tabs')) return;
  if (location.hash === '#/add') {
    // Шторка «Новая операция» поверх текущей вкладки денег (R-10)
    const last = tabFromHash(sessionStorage.getItem('lastTab') ?? '');
    if (!screen.hasChildNodes()) renderRoute({ section: 'money', tab: last, hash: '#/' + last });
    if (!closeSheet) {
      closeSheet = () => {}; // занято, пока открывается
      getDb().then((db) => {
        closeSheet = mountAddSheet(document.body, {
          db,
          onClose: () => {
            closeSheet = null;
            if (location.hash === '#/add') history.replaceState(null, '', '#/' + last);
            show(); // перерисовать — новая операция видна сразу
          },
        });
      });
    }
    return;
  }
  closeSheet?.(); // ушли со шторки кнопкой «назад»

  const page = PAGES[location.hash];
  if (page) {
    mountInto(page.mount);
    setChrome(null, renderTabs(tabFromHash(sessionStorage.getItem('lastTab') ?? '')));
    document.title = `${page.title} · Stats`;
    window.scrollTo(0, 0);
    return;
  }

  // Идущая тренировка: «+», «Начать …», «Продолжить» (R-26) — на весь экран, без вкладок
  const startM = location.hash.match(/^#\/w\/start(?:\/([\w-]+))?$/);
  if (startM) {
    mountInto((root, db) => mountWorkout(root, { db, start: startM[1] ?? '', go: (h) => (location.hash = h) }));
    setChrome(null, null);
    document.title = 'Тренировка · Stats';
    window.scrollTo(0, 0);
    return;
  }
  // Правка программы (R-25)
  const progM = location.hash.match(/^#\/w\/program\/([\w-]+)$/);
  if (progM) {
    mountInto((root, db) => mountProgramEdit(root, { db, id: progM[1] }));
    setChrome(null, null);
    document.title = 'Программа · Stats';
    window.scrollTo(0, 0);
    return;
  }

  const route = routeFromHash(location.hash);
  if (!route) {
    // Пустой или незнакомый адрес — туда, где были в прошлый раз
    history.replaceState(null, '', startHash());
    show();
    return;
  }
  renderRoute(route);
}

function renderRoute(route: Route): void {
  rememberRoute(route);
  if (route.section === 'money') {
    const id = route.tab as TabId;
    sessionStorage.setItem('lastTab', id);
    mountInto(MONEY[id]);
    setChrome('money', renderTabs(id));
    document.title = `${TABS.find((t) => t.id === id)!.label} · Stats`;
  } else if (route.section === 'workouts') {
    mountInto(WORKOUTS[route.tab]);
    setChrome('workouts', renderWorkoutTabs(route.tab));
    document.title = `${WORKOUT_TABS.find((t) => t.id === route.tab)!.label} · Stats`;
  } else {
    mountInto(WORK);
    setChrome('work', null);
    document.title = 'Работа · Stats';
  }
  window.scrollTo(0, 0);
}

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
