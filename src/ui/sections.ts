// Разделы приложения (план 002, R-22): «Деньги | Тренировки | Работа».
// У каждого раздела свои вкладки внизу; выбранный раздел и вкладка запоминаются.

import { tabFromHash, TABS, type TabId } from './tabs';

export type Section = 'money' | 'workouts' | 'work';
export type WorkoutTab = 'today' | 'history' | 'progress' | 'programs';

export interface Route {
  section: Section;
  tab: string; // вкладка внутри раздела
  hash: string;
}

export const SECTIONS: { id: Section; label: string }[] = [
  { id: 'money', label: 'Деньги' },
  { id: 'workouts', label: 'Тренировки' },
  { id: 'work', label: 'Работа' },
];

const svg = (body: string, extra = '') =>
  `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra} aria-hidden="true">${body}</svg>`;

export const WORKOUT_TABS: { id: WorkoutTab; label: string; icon: string }[] = [
  { id: 'today', label: 'Сегодня', icon: svg('<path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10"/>') },
  { id: 'history', label: 'История', icon: svg('<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>') },
  { id: 'progress', label: 'Прогресс', icon: svg('<path d="M4 17l5-5 4 4 7-7"/><path d="M14 9h6v6"/>') },
  { id: 'programs', label: 'Программы', icon: svg('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>') },
];
const PLUS = svg('<path d="M12 5v14M5 12h14"/>', 'stroke-width="2.2"');

const DEFAULT_HASH: Record<Section, string> = { money: '#/home', workouts: '#/w/today', work: '#/work' };
const KEY_SECTION = 'stats-section';
const keyTab = (s: Section) => `stats-tab-${s}`;

/** Главный экран раздела по адресу; null — это не главный экран (настройки, бюджет…) или адрес незнакомый. */
export function routeFromHash(hash: string): Route | null {
  if (hash === '#/work') return { section: 'work', tab: 'work', hash };
  const w = hash.match(/^#\/w\/([a-z]+)$/);
  if (w) return WORKOUT_TABS.some((t) => t.id === w[1]) ? { section: 'workouts', tab: w[1], hash } : null;
  const m = hash.replace(/^#\/?/, '').split('/')[0];
  if (TABS.some((t) => t.id === m)) return { section: 'money', tab: m, hash: '#/' + m };
  return null;
}

function store(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function rememberRoute(r: Route): void {
  store()?.setItem(KEY_SECTION, r.section);
  store()?.setItem(keyTab(r.section), r.hash);
}

/** Куда вести раздел: на вкладку, где были в прошлый раз. */
export function sectionHash(s: Section): string {
  const saved = store()?.getItem(keyTab(s));
  return saved && routeFromHash(saved)?.section === s ? saved : DEFAULT_HASH[s];
}

/** С чего открыть приложение: последний раздел и вкладка. */
export function startHash(): string {
  const s = store()?.getItem(KEY_SECTION) as Section | null;
  return sectionHash(s && DEFAULT_HASH[s] ? s : 'money');
}

export function renderSwitcher(active: Section): string {
  return '<div class="secs" role="tablist" aria-label="Раздел">' + SECTIONS.map((s) =>
    s.id === active
      ? `<a class="sec is-on" role="tab" aria-selected="true" href="${sectionHash(s.id)}">${s.label}</a>`
      : `<a class="sec" role="tab" aria-selected="false" href="${sectionHash(s.id)}">${s.label}</a>`,
  ).join('') + '</div>';
}

export function renderWorkoutTabs(active: WorkoutTab | string): string {
  const link = (t: (typeof WORKOUT_TABS)[number]) =>
    `<a class="tab" href="#/w/${t.id}"${t.id === active ? ' aria-current="page"' : ''}>${t.icon}${t.label}</a>`;
  const [today, hist, prog, programs] = WORKOUT_TABS;
  return [link(today), link(hist), `<a class="tab-add" href="#/w/start" aria-label="Начать тренировку"><span>${PLUS}</span></a>`, link(prog), link(programs)].join('');
}

export { tabFromHash, type TabId };
