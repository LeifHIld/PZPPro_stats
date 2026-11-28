import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { balanceSeries, changePct, chartPath, prevMonthSpan, totalBalance, totals } from '../src/data/overview';
import { dayTitle, mountOperations, selectOps } from '../src/screens/operations';
import { openDb } from '../src/data/db';
import type { Account, Operation } from '../src/data/types';

const T = Math.floor(new Date(2026, 10, 28, 12).getTime() / 1000);
const DAY = 86400;
const ACC: Account[] = [
  { id: 'black', kind: 'mono-card', name: 'Чёрная карта', balance: 2438000, currency: 980, updatedAt: T },
  { id: 'cash', kind: 'manual', name: 'Наличные', balance: 120000, currency: 980, updatedAt: T },
  { id: 'jar', kind: 'mono-jar', name: 'Отпуск', balance: 1840000, currency: 980, updatedAt: T },
  { id: 'usd', kind: 'mono-card', name: 'USD', balance: 5000, currency: 840, updatedAt: T },
];
let n = 0;
const op = (categoryId: string, amount: number, time: number, description = 'x', accountId = 'black', comment?: string): Operation => ({
  id: 'o' + ++n, accountId, time, amount, description, merchantKey: description.toLowerCase(), categoryId, source: 'mono', comment,
});

describe('Главная: баланс и итоги', () => {
  it('общий баланс — гривневые карты и ручные счета', () => {
    expect(totalBalance(ACC)).toBe(2558000);
  });

  it('график назад во времени: трата вчера поднимает баланс до неё', () => {
    const ops = [op('food', -100000, T - DAY), op('income', 500000, T - 3 * DAY), op('food', -1, T - DAY, 'x', 'usd')];
    const s = balanceSeries(ACC, ops, T, 7);
    expect(s).toHaveLength(8);
    expect(s.at(-1)!.v).toBe(2558000); // сейчас
    expect(s.at(-2)!.v).toBe(2558000); // на начало сегодняшнего дня
    expect(s.at(-3)!.v).toBe(2658000); // до вчерашней траты
    expect(s[0].v).toBe(2158000); // до зарплаты
  });

  it('доходы, расходы, накопления; сравнение с тем же отрезком прошлого месяца', () => {
    const p = prevMonthSpan(T);
    expect(new Date(p.from * 1000).getMonth()).toBe(9);
    expect(new Date(p.to * 1000).getDate()).toBe(28);
    const ops = [op('income', 4200000, T - DAY), op('food', -100000, T - DAY), op('savings', -600000, T - DAY), op('food', -80000, p.from + DAY), op('food', -999999, p.to + DAY)];
    expect(totals(ops, p.monthStart, T)).toEqual({ income: 4200000, expense: 100000, savings: 600000 });
    expect(totals(ops, p.from, p.to).expense).toBe(80000); // трата после 28 октября не считается
    expect(changePct(100000, 80000)).toBe(25);
    expect(changePct(5, 0)).toBeNull();
  });

  it('линия графика — через все точки, последняя справа', () => {
    const { d, last } = chartPath([10, 20, 15], 300, 100);
    expect(d.startsWith('M0.0')).toBe(true);
    expect(last[0]).toBe(300);
    expect(chartPath([1], 300, 100).d).toBe('');
  });
});

describe('«Все операции»', () => {
  const ops = [
    op('food', -124800, T - 3600, 'Сільпо'),
    op('cafe', -9500, T - DAY, 'Aroma Kava', 'cash', 'кофе с круассаном'),
    op('income', 4200000, T - 3 * DAY, 'Зарплата'),
    op('savings', -200000, T - 3 * DAY, 'На банку «Отпуск»'),
  ];

  it('фильтр, поиск по названию и комментарию, переводы скрыты', () => {
    expect(selectOps(ops, 'all', '', false).map((o) => o.description)).toEqual(['Сільпо', 'Aroma Kava', 'Зарплата']);
    expect(selectOps(ops, 'expense', '', false)).toHaveLength(2);
    expect(selectOps(ops, 'income', '', false)).toHaveLength(1);
    expect(selectOps(ops, 'all', 'КРУАС', false)[0].description).toBe('Aroma Kava');
    expect(selectOps(ops, 'all', '', true)).toHaveLength(4);
  });

  it('заголовки дней', () => {
    expect(dayTitle(T - 3600, T)).toBe('Сегодня');
    expect(dayTitle(T - DAY, T)).toBe('Вчера');
    expect(dayTitle(T - 3 * DAY, T)).toBe('25 ноября, среда');
  });

  it('экран: по дням, поиск без результата → «Искать за все месяцы»', async () => {
    const db = await openDb('ops-' + Math.random());
    await db.putAccounts(ACC);
    await db.putOperations([...ops, op('food', -5000, T - 40 * DAY, 'Макдональдс')]);
    const root = document.createElement('div');
    document.body.appendChild(root);
    mountOperations(root, { db, now: () => T });
    const until = async (cond: () => boolean) => {
      for (let i = 0; i < 300 && !cond(); i++) await new Promise((r) => setTimeout(r, 0));
      expect(cond()).toBe(true);
    };
    await until(() => root.querySelectorAll('.ops-day').length === 3);
    expect(root.textContent).toContain('Показать переводы в банки (1)');

    const q = root.querySelector<HTMLInputElement>('#ops-q')!;
    q.value = 'макдон';
    q.dispatchEvent(new Event('input'));
    await until(() => !!root.querySelector('#ops-all'));
    expect(root.textContent).toContain('Ничего не нашли');
    root.querySelector<HTMLButtonElement>('#ops-all')!.click();
    await until(() => root.querySelector('.op-name')?.textContent === 'Макдональдс');
    root.remove();
    db.close();
  });
});
