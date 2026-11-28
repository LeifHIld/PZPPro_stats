import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { analyzeMonth, compareRange, daysSeries, monthRange, monthsSeries } from '../src/data/analytics';
import { openDb } from '../src/data/db';
import { mountAnalytics, _resetAnalytics } from '../src/screens/analytics';
import type { Operation } from '../src/data/types';

const T = Math.floor(new Date(2026, 10, 28, 12).getTime() / 1000); // 28 ноября 2026
const at = (m: number, d: number) => Math.floor(new Date(2026, m, d, 10).getTime() / 1000);
let n = 0;
const op = (categoryId: string, amount: number, time: number): Operation => ({
  id: 'o' + ++n, accountId: 'black', time, amount, description: 'x', merchantKey: 'x', categoryId, source: 'mono',
});

// Ноябрь — 7 категорий (5 крупных + 2 мелких), октябрь — меньше «Дома», «Одежды» не было
const OPS = [
  op('food', -842000, at(10, 5)), op('home', -490000, at(10, 6)), op('clothes', -345000, at(10, 7)),
  op('cafe', -231000, at(10, 8)), op('transport', -154000, at(10, 9)), op('fun', -60000, at(10, 10)), op('health', -40000, at(10, 11)),
  op('income', 4200000, at(10, 25)), op('savings', -600000, at(10, 25)), // не траты
  op('food', -794000, at(9, 5)), op('home', -350000, at(9, 6)), op('cafe', -251000, at(9, 7)), op('transport', -175000, at(9, 8)),
  op('home', -999900, at(9, 30)), // 30 октября — позже «того же числа», в сравнение текущего месяца не входит
  op('food', -500000, at(5, 10)), // июнь
];

describe('аналитика', () => {
  it('месяцы и сравнение «на то же число»', () => {
    expect(monthRange(T, 0)).toMatchObject({ month: 10, current: true, to: T });
    expect(monthRange(T, 1).month).toBe(9);
    expect(new Date(compareRange(T, 0).to * 1000).getDate()).toBe(28);
    expect(compareRange(T, 1)).toEqual({ from: monthRange(T, 2).from, to: monthRange(T, 2).to }); // прошлые — целиком
  });

  it('топ-5 категорий + «Остальное», доли, изменения, «новое»', () => {
    const a = analyzeMonth(OPS, T, 0);
    expect(a.total).toBe(2162000);
    expect(a.prevTotal).toBe(1570000);
    expect(a.diff).toBe(592000);
    expect(a.diffPct).toBe(38);
    expect(a.rows.map((r) => [r.id, r.share, r.delta])).toEqual([
      ['food', 39, 6], ['home', 23, 40], ['clothes', 16, null], ['cafe', 11, -8], ['transport', 7, -12], ['rest', 5, null],
    ]);
    expect(a.grewMost).toBe('Одежда'); // с 0 до 3 450 ₴ — больше, чем «Дом» (+1 400 ₴)
  });

  it('по месяцам (6 последних) и по дням', () => {
    const m = monthsSeries(OPS, T, 0);
    expect(m.map((x) => x.label)).toEqual(['Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя']);
    expect(m[0].value).toBe(500000);
    expect(m[5]).toMatchObject({ value: 2162000, selected: true });
    const d = daysSeries(OPS, T, 0);
    expect(d).toHaveLength(28); // текущий месяц — по сегодня
    expect(d[4].value).toBe(842000);
    expect(daysSeries(OPS, T, 1)).toHaveLength(31);
  });

  it('экран: круг, список, переключение месяца и вида', async () => {
    _resetAnalytics();
    const db = await openDb('an-' + Math.random());
    await db.putOperations(OPS);
    const root = document.createElement('div');
    document.body.appendChild(root);
    mountAnalytics(root, { db, now: () => T });
    const until = async (cond: () => boolean) => {
      for (let i = 0; i < 300 && !cond(); i++) await new Promise((r) => setTimeout(r, 0));
      expect(cond()).toBe(true);
    };
    await until(() => !!root.querySelector('.an-row'));
    expect(root.querySelector('.an-month-name')!.textContent).toBe('Ноябрь 2026');
    expect(root.querySelectorAll('.an-row').length).toBe(6);
    expect(root.querySelector('.an-cmp-text')!.textContent).toContain('«Одежда»');
    expect(root.querySelector<HTMLButtonElement>('#an-next')!.disabled).toBe(true);

    root.querySelector<HTMLButtonElement>('[data-view="days"]')!.click();
    await until(() => root.querySelectorAll('.an-bars-days .an-bar').length === 28);
    root.querySelector<HTMLButtonElement>('#an-prev')!.click();
    await until(() => root.querySelector('.an-month-name')!.textContent === 'Октябрь 2026');
    expect(root.querySelectorAll('.an-bars-days .an-bar').length).toBe(31);
    root.remove();
    db.close();
    _resetAnalytics();
  });
});
