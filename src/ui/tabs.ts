// Нижние вкладки по макету M-001: Главная, Счета, «+», Аналитика, Цели.

export type TabId = 'home' | 'accounts' | 'analytics' | 'goals';

export interface Tab {
  id: TabId;
  label: string;
  icon: string;
}

const svg = (body: string, extra = '') =>
  `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ${extra} aria-hidden="true">${body}</svg>`;

export const TABS: Tab[] = [
  { id: 'home', label: 'Главная', icon: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>') },
  { id: 'accounts', label: 'Счета', icon: svg('<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>', 'stroke-linejoin="round"') },
  { id: 'analytics', label: 'Аналитика', icon: svg('<path d="M5 20V12M10 20V6M15 20v-9M20 20V9"/>', 'stroke-linecap="round"') },
  { id: 'goals', label: 'Цели', icon: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8" fill="currentColor"/>') },
];

const PLUS = svg('<path d="M12 5v14M5 12h14"/>', 'stroke-width="2.2" stroke-linecap="round"');

/** Вкладка из адреса: «#/accounts» → accounts; всё незнакомое → home. */
export function tabFromHash(hash: string): TabId {
  const id = hash.replace(/^#\/?/, '').split('/')[0];
  return (TABS.some((t) => t.id === id) ? id : 'home') as TabId;
}

/** Разметка панели вкладок; активная помечена aria-current="page". */
export function renderTabs(active: TabId): string {
  const link = (t: Tab) =>
    `<a class="tab" href="#/${t.id}"${t.id === active ? ' aria-current="page"' : ''}>${t.icon}${t.label}</a>`;
  const [home, accounts, analytics, goals] = TABS;
  return [
    link(home),
    link(accounts),
    `<a class="tab-add" href="#/add" aria-label="Добавить операцию"><span>${PLUS}</span></a>`,
    link(analytics),
    link(goals),
  ].join('');
}
