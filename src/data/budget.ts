// Бюджет на месяц по категориям (задача R-13, макет M-002 «Бюджет»).
// Считаются только траты: доходы и переводы в банки (накопления) в бюджет не входят (решение D-02).

import type { Budget, Operation } from './types';
import { CATEGORIES, category } from './categories';

export const WARN_AT = 0.9; // от 90 % полоска оранжевая

export interface BudgetRow {
  categoryId: string;
  spent: number; // копейки
  limit: number;
  pct: number; // 0…100+ (может быть больше 100 — перерасход)
  warn: boolean;
}

export interface BudgetSummary {
  rows: BudgetRow[]; // с лимитом
  free: { categoryId: string; spent: number }[]; // траты без лимита
  spent: number; // по категориям с лимитом
  limit: number;
  left: number; // может быть минус
  perDay: number; // сколько в среднем можно тратить в день до конца месяца
  daysLeft: number; // включая сегодня
}

/** Начало текущего месяца (секунды) и сколько дней осталось, включая сегодня. */
export function monthInfo(now: number): { start: number; daysLeft: number } {
  const d = new Date(now * 1000);
  const start = Math.floor(new Date(d.getFullYear(), d.getMonth(), 1).getTime() / 1000);
  const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return { start, daysLeft: days - d.getDate() + 1 };
}

/** Траты по категориям за набор операций (возвраты уменьшают траты). */
export function spendingByCategory(ops: Operation[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const o of ops) {
    const c = category(o.categoryId);
    if (c.kind !== 'expense') continue;
    m.set(c.id, (m.get(c.id) ?? 0) - o.amount);
  }
  return m;
}

export function budgetSummary(budgets: Budget[], monthOps: Operation[], now: number): BudgetSummary {
  const spending = spendingByCategory(monthOps);
  const limits = new Map(budgets.filter((b) => b.limit > 0).map((b) => [b.categoryId, b.limit]));
  const order = CATEGORIES.map((c) => c.id);
  const rows: BudgetRow[] = [...limits.entries()]
    .map(([categoryId, limit]) => {
      const spent = Math.max(0, spending.get(categoryId) ?? 0);
      return { categoryId, spent, limit, pct: Math.round((spent / limit) * 100), warn: spent / limit >= WARN_AT };
    })
    .sort((a, b) => order.indexOf(a.categoryId) - order.indexOf(b.categoryId));
  const free = CATEGORIES.filter((c) => c.kind === 'expense' && !limits.has(c.id))
    .map((c) => ({ categoryId: c.id, spent: Math.max(0, spending.get(c.id) ?? 0) }))
    .filter((f) => f.spent > 0)
    .sort((a, b) => b.spent - a.spent);
  const spent = rows.reduce((s, r) => s + r.spent, 0);
  const limit = rows.reduce((s, r) => s + r.limit, 0);
  const { daysLeft } = monthInfo(now);
  const left = limit - spent;
  // В день — целыми гривнами, вниз
  const perDay = left > 0 ? Math.floor(left / daysLeft / 100) * 100 : 0;
  return { rows, free, spent, limit, left, perDay, daysLeft };
}
