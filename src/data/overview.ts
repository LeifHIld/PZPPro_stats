// Расчёты для Главной (задача R-14, макет M-001 «Главная»): баланс и его график, итоги месяца.

import type { Account, Operation } from './types';
import { category } from './categories';

const DAY = 86400;

/** Счета, которые входят в «Общий баланс»: гривневые карты и ручные счета (без банок — они в «Целях»). */
export function inTotal(a: Account): boolean {
  return a.kind !== 'mono-jar' && a.currency === 980;
}

export function totalBalance(accounts: Account[]): number {
  return accounts.filter(inTotal).reduce((s, a) => s + a.balance, 0);
}

/**
 * Баланс на конец каждого дня за последние `days` дней (последняя точка — сейчас).
 * Считаем назад от текущего остатка: баланс в момент x = сейчас − сумма операций после x.
 */
export function balanceSeries(accounts: Account[], ops: Operation[], now: number, days: number): { t: number; v: number }[] {
  const ids = new Set(accounts.filter(inTotal).map((a) => a.id));
  const relevant = ops.filter((o) => ids.has(o.accountId)).sort((a, b) => b.time - a.time);
  const end = new Date(now * 1000);
  const todayStart = Math.floor(new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime() / 1000);
  let v = totalBalance(accounts);
  let i = 0;
  const points: { t: number; v: number }[] = [{ t: now, v }];
  for (let k = 0; k < days; k++) {
    const dayEnd = todayStart - k * DAY; // конец предыдущего дня = начало этого
    while (i < relevant.length && relevant[i].time >= dayEnd) v -= relevant[i++].amount;
    points.push({ t: dayEnd, v });
  }
  return points.reverse();
}

export interface Totals {
  income: number;
  expense: number; // положительное число: сколько потрачено
  savings: number; // сколько ушло в банки (минус — сняли)
}

export function totals(ops: Operation[], from: number, to: number): Totals {
  const r: Totals = { income: 0, expense: 0, savings: 0 };
  for (const o of ops) {
    if (o.time < from || o.time > to) continue;
    const kind = category(o.categoryId).kind;
    if (kind === 'income') r.income += o.amount;
    else if (kind === 'savings') r.savings -= o.amount;
    else r.expense -= o.amount;
  }
  return r;
}

/** Тот же отрезок прошлого месяца: с 1-го числа по сегодняшнее число (для честного сравнения). */
export function prevMonthSpan(now: number): { from: number; to: number; monthStart: number } {
  const d = new Date(now * 1000);
  const monthStart = Math.floor(new Date(d.getFullYear(), d.getMonth(), 1).getTime() / 1000);
  const from = Math.floor(new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime() / 1000);
  const lastDayPrev = new Date(d.getFullYear(), d.getMonth(), 0).getDate();
  const day = Math.min(d.getDate(), lastDayPrev);
  const to = Math.floor(new Date(d.getFullYear(), d.getMonth() - 1, day, d.getHours(), d.getMinutes()).getTime() / 1000);
  return { from, to, monthStart };
}

/** Изменение в процентах; null — сравнивать не с чем. */
export function changePct(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / Math.abs(before)) * 100);
}

/** SVG-путь плавной линии по точкам, вписанной в w×h с отступом. */
export function chartPath(values: number[], w: number, h: number, pad = 6): { d: string; last: [number, number] } {
  if (values.length < 2) return { d: '', last: [w, h / 2] };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, pad + (1 - (v - min) / span) * (h - pad * 2)] as [number, number]);
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    d += ` C${cx.toFixed(1)} ${y0.toFixed(1)} ${cx.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return { d, last: pts[pts.length - 1] };
}
