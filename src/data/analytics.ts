// Расчёты для «Аналитики» (задача R-16, макет M-001 «Аналитика»).
// Считаются только траты: доходы и переводы в банки сюда не входят.

import type { Operation } from './types';
import { category } from './categories';
import { spendingByCategory } from './budget';

export const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
export const MONTHS_SHORT = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
export const MONTHS_INSTR = ['январём', 'февралём', 'мартом', 'апрелем', 'маем', 'июнем', 'июлем', 'августом', 'сентябрём', 'октябрём', 'ноябрём', 'декабрём'];

const TOP = 5;

export interface MonthRange {
  from: number;
  to: number; // включительно
  year: number;
  month: number; // 0…11
  current: boolean;
}

/** Месяц со сдвигом назад от текущего: 0 — этот, 1 — прошлый… Для текущего `to` — сейчас. */
export function monthRange(now: number, back: number): MonthRange {
  const d = new Date(now * 1000);
  const start = new Date(d.getFullYear(), d.getMonth() - back, 1);
  const next = new Date(d.getFullYear(), d.getMonth() - back + 1, 1);
  const current = back === 0;
  return {
    from: Math.floor(start.getTime() / 1000),
    to: current ? now : Math.floor(next.getTime() / 1000) - 1,
    year: start.getFullYear(),
    month: start.getMonth(),
    current,
  };
}

/**
 * С чем сравнивать месяц: текущий — с тем же отрезком прошлого (с 1-го по сегодняшнее число),
 * прошедший — с прошлым месяцем целиком.
 */
export function compareRange(now: number, back: number): { from: number; to: number } {
  const prev = monthRange(now, back + 1);
  if (back > 0) return { from: prev.from, to: prev.to };
  const d = new Date(now * 1000);
  const lastDay = new Date(prev.year, prev.month + 1, 0).getDate();
  const to = Math.floor(new Date(prev.year, prev.month, Math.min(d.getDate(), lastDay), d.getHours(), d.getMinutes()).getTime() / 1000);
  return { from: prev.from, to };
}

const inRange = (ops: Operation[], from: number, to: number) => ops.filter((o) => o.time >= from && o.time <= to);
const sumMap = (m: Map<string, number>) => [...m.values()].reduce((s, v) => s + Math.max(0, v), 0);

export interface CategoryShare {
  id: string; // id категории или 'rest' — всё остальное
  name: string;
  color: string;
  spent: number;
  share: number; // доля, %
  delta: number | null; // изменение к прошлому, %; null — в прошлом не было («новое»)
}

export interface MonthAnalytics {
  total: number;
  prevTotal: number;
  diff: number; // total − prevTotal
  diffPct: number | null;
  rows: CategoryShare[];
  grewMost: string | null; // категория, где траты выросли больше всего (в гривнах)
}

export function analyzeMonth(ops: Operation[], now: number, back: number): MonthAnalytics {
  const r = monthRange(now, back);
  const c = compareRange(now, back);
  const cur = spendingByCategory(inRange(ops, r.from, r.to));
  const prev = spendingByCategory(inRange(ops, c.from, c.to));
  const total = sumMap(cur);
  const prevTotal = sumMap(prev);

  const all = [...cur.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const top = all.slice(0, TOP);
  const rest = all.slice(TOP);
  const share = (v: number) => (total ? Math.round((v / total) * 100) : 0);
  const delta = (now_: number, before: number) => (before > 0 ? Math.round(((now_ - before) / before) * 100) : null);
  const rows: CategoryShare[] = top.map(([id, v]) => {
    const cat = category(id);
    return { id, name: cat.name, color: cat.color, spent: v, share: share(v), delta: delta(v, prev.get(id) ?? 0) };
  });
  if (rest.length) {
    const v = rest.reduce((s, [, x]) => s + x, 0);
    const before = rest.reduce((s, [id]) => s + Math.max(0, prev.get(id) ?? 0), 0);
    rows.push({ id: 'rest', name: 'Остальное', color: '#B4B7C6', spent: v, share: share(v), delta: delta(v, before) });
  }

  let grewMost: string | null = null;
  let best = 0;
  for (const [id, v] of cur) {
    const growth = v - (prev.get(id) ?? 0);
    if (growth > best) {
      best = growth;
      grewMost = category(id).name;
    }
  }
  return { total, prevTotal, diff: total - prevTotal, diffPct: prevTotal ? Math.round(((total - prevTotal) / prevTotal) * 100) : null, rows, grewMost };
}

/** Траты по месяцам: `count` месяцев, последний — выбранный. */
export function monthsSeries(ops: Operation[], now: number, back: number, count = 6): { label: string; value: number; selected: boolean }[] {
  const list = [];
  for (let k = back + count - 1; k >= back; k--) {
    const r = monthRange(now, k);
    list.push({ label: MONTHS_SHORT[r.month], value: sumMap(spendingByCategory(inRange(ops, r.from, r.to))), selected: k === back });
  }
  return list;
}

/** Траты по дням выбранного месяца. */
export function daysSeries(ops: Operation[], now: number, back: number): { day: number; value: number }[] {
  const r = monthRange(now, back);
  const days = r.current ? new Date(now * 1000).getDate() : new Date(r.year, r.month + 1, 0).getDate();
  const values = new Array(days).fill(0);
  for (const o of inRange(ops, r.from, r.to)) {
    if (category(o.categoryId).kind !== 'expense') continue;
    values[new Date(o.time * 1000).getDate() - 1] -= o.amount;
  }
  return values.map((v, i) => ({ day: i + 1, value: Math.max(0, v) }));
}
