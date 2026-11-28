import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/data/db';
import { goalViews, mountGoals } from '../src/screens/goals';
import type { Account, Operation } from '../src/data/types';

const T = Math.floor(new Date(2026, 10, 28, 12).getTime() / 1000);
const NOV1 = Math.floor(new Date(2026, 10, 1).getTime() / 1000);
const jar = (id: string, name: string, balance: number, goal?: number): Account => ({ id, kind: 'mono-jar', name, balance, goal, currency: 980, updatedAt: T });
const ACC = [
  jar('j1', 'Отпуск в Карпатах', 1840000, 3000000),
  jar('j2', 'Подушка безопасности', 5200000, 10000000),
  jar('j3', 'Новый ноутбук', 2100000, 4500000),
  jar('j4', 'На подарки', 320000),
  { id: 'black', kind: 'mono-card', name: 'Чёрная карта', balance: 0, currency: 980, updatedAt: T } as Account,
];
const sav = (id: string, description: string, amount: number, time = T - 3600): Operation => ({
  id, accountId: 'black', time, amount, description, merchantKey: description.toLowerCase(), categoryId: 'savings', source: 'mono',
});
const OPS = [
  sav('a', 'На банку «Отпуск в Карпатах»', -200000),
  sav('b', 'На банку «Подушка безопасности»', -300000),
  sav('c', 'На банку «Новый ноутбук»', -100000),
  sav('old', 'На банку «Отпуск в Карпатах»', -999900, NOV1 - 10), // октябрь — не считается
];

describe('вкладка «Цели»', () => {
  it('прогресс, «осталось» и пополнения за месяц (цифры макета)', () => {
    const { goals, total, month } = goalViews(ACC, OPS, NOV1);
    expect(total).toBe(9460000);
    expect(month).toBe(600000);
    expect(goals.map((g) => [g.jar.name, g.pct, g.left, g.month])).toEqual([
      ['Отпуск в Карпатах', 61, 1160000, 200000],
      ['Подушка безопасности', 52, 4800000, 300000],
      ['Новый ноутбук', 46, 2400000, 100000],
      ['На подарки', null, 0, 0],
    ]);
  });

  it('экран: карточки целей и банка без цели; без Monobank — подсказка', async () => {
    const db = await openDb('goals-' + Math.random());
    await db.setMeta('mode', 'mono');
    await db.putAccounts(ACC);
    await db.putOperations(OPS);
    const root = document.createElement('div');
    document.body.appendChild(root);
    mountGoals(root, { db, now: () => T });
    for (let i = 0; i < 100 && !root.querySelector('.goal'); i++) await new Promise((r) => setTimeout(r, 0));
    expect(root.querySelectorAll('.goal').length).toBe(4);
    expect(root.textContent).toContain('+6 000 ₴');
    expect(root.textContent).toContain('осталось 11 600 ₴');
    expect(root.querySelector('.goal-plain')!.textContent).toContain('банка без цели');

    await db.setMeta('mode', 'manual');
    const r2 = document.createElement('div');
    document.body.appendChild(r2);
    mountGoals(r2, { db, now: () => T });
    for (let i = 0; i < 100 && !r2.querySelector('.empty'); i++) await new Promise((r) => setTimeout(r, 0));
    expect(r2.textContent).toContain('Подключите Monobank');
    root.remove();
    r2.remove();
    db.close();
  });
});
