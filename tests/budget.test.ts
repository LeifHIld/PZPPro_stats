import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { budgetSummary, monthInfo } from '../src/data/budget';
import { openDb } from '../src/data/db';
import { mountBudget } from '../src/screens/budget';
import type { Operation } from '../src/data/types';

const T = Math.floor(new Date(2026, 10, 28, 12).getTime() / 1000); // 28 ноября: осталось 3 дня
let n = 0;
const op = (categoryId: string, amount: number): Operation => ({
  id: 'o' + ++n, accountId: 'black', time: T - 3600, amount, description: 'x', merchantKey: 'x', categoryId, source: 'mono',
});
// Траты как на макете M-002
const OPS = [
  op('food', -842000), op('home', -490000), op('cafe', -231000), op('transport', -154000),
  op('clothes', -345000), op('subscriptions', -89000), op('fun', -64000),
  op('savings', -600000), op('income', 4200000), // не входят в бюджет
  op('cafe', 1000), // возврат в кафе уменьшает траты
];
const BUDGETS = [
  { categoryId: 'food', limit: 1000000 }, { categoryId: 'home', limit: 500000 },
  { categoryId: 'cafe', limit: 300000 }, { categoryId: 'transport', limit: 200000 },
];

describe('бюджет на месяц', () => {
  it('3 дня до конца ноября', () => {
    expect(monthInfo(T).daysLeft).toBe(3);
  });

  it('цифры макета: 17 160 из 20 000, «Дом» оранжевый, в день — 946 ₴', () => {
    const s = budgetSummary(BUDGETS, OPS, T);
    expect(s.rows.map((r) => [r.categoryId, r.spent, r.warn])).toEqual([
      ['food', 842000, false], ['cafe', 230000, false], ['transport', 154000, false], ['home', 490000, true],
    ]);
    expect(s.spent).toBe(1716000);
    expect(s.left).toBe(284000);
    expect(s.perDay).toBe(94600);
    expect(s.free.map((f) => f.categoryId)).toEqual(['clothes', 'subscriptions', 'fun']); // накопления и доходы не здесь
  });

  it('перерасход — «осталось» в минусе, в день 0', () => {
    const s = budgetSummary([{ categoryId: 'cafe', limit: 100000 }], OPS, T);
    expect(s.left).toBe(-130000);
    expect(s.perDay).toBe(0);
    expect(s.rows[0].pct).toBe(230);
  });

  it('экран: «+ Лимит» → ввод → «Сохранить»; «Убрать лимит»', async () => {
    const db = await openDb('bud-' + Math.random());
    await db.putOperations(OPS);
    const root = document.createElement('div');
    document.body.appendChild(root);
    mountBudget(root, { db, now: () => T });
    const until = async (cond: () => boolean) => {
      for (let i = 0; i < 300 && !cond(); i++) await new Promise((r) => setTimeout(r, 0));
      expect(cond()).toBe(true);
    };
    await until(() => !!root.querySelector('[data-edit="food"]'));
    expect(root.textContent).toContain('Лимитов пока нет');

    root.querySelector<HTMLButtonElement>('[data-edit="food"]')!.click();
    await until(() => !!root.querySelector('#bud-input'));
    root.querySelector<HTMLInputElement>('#bud-input')!.value = '10 000';
    root.querySelector<HTMLButtonElement>('#bud-save')!.click();
    await until(() => !!root.querySelector('.bud-total'));
    expect(await db.budgets()).toEqual([{ categoryId: 'food', limit: 1000000 }]);
    expect(root.querySelector('.bud-big')!.textContent).toContain('8 420 ₴');

    root.querySelector<HTMLButtonElement>('.bud-head[data-edit="food"]')!.click();
    await until(() => !!root.querySelector('#bud-remove'));
    expect(root.querySelector<HTMLInputElement>('#bud-input')!.value).toBe('10 000');
    root.querySelector<HTMLButtonElement>('#bud-remove')!.click();
    await until(() => !root.querySelector('.bud-total'));
    expect(await db.budgets()).toEqual([]);
    root.remove();
    db.close();
  });
});
