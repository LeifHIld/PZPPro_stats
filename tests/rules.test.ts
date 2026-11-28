import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/data/db';
import { changeCategory, removeRule } from '../src/data/rules';
import { makeCategorizer } from '../src/data/categorize';
import { syncRecent } from '../src/mono/sync';
import { mountOperationSheet, choices } from '../src/screens/operation';
import { mountCategories } from '../src/screens/categories';
import type { Operation } from '../src/data/types';

const T = 1764300000;
const op = (id: string, description: string, amount: number, mcc: number, time = T - 3600, extra: Partial<Operation> = {}): Operation => ({
  id, accountId: 'black', time, amount, description, merchantKey: description.toLowerCase(), mcc, categoryId: 'food', source: 'mono', ...extra,
});
const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(cond: () => boolean) {
  for (let i = 0; i < 300 && !cond(); i++) await tick();
  expect(cond()).toBe(true);
}

async function setup() {
  const db = await openDb('rules-' + Math.random());
  await db.putAccounts([{ id: 'black', kind: 'mono-card', name: 'Чёрная карта', balance: 0, currency: 980, maskedPan: '•• 4821', updatedAt: T }]);
  await db.putOperations([op('a', 'Сільпо', -124800, 5411), op('b', 'Сільпо', -83000, 5411, T - 90000), op('c', 'АТБ', -61200, 5499)]);
  return db;
}

describe('смена категории (R-12)', () => {
  it('без «всегда» — меняется только эта операция', async () => {
    const db = await setup();
    await changeCategory(db, 'a', 'home', false, T);
    expect((await db.getOperation('a'))?.categoryId).toBe('home');
    expect((await db.getOperation('b'))?.categoryId).toBe('food');
    expect(await db.rules()).toEqual([]);
    db.close();
  });

  it('с «всегда» — правило, остальные покупки магазина и будущие сразу в новой категории', async () => {
    const db = await setup();
    await changeCategory(db, 'a', 'home', true, T);
    expect((await db.getOperation('b'))?.categoryId).toBe('home');
    expect((await db.getOperation('c'))?.categoryId).toBe('food'); // другой магазин не трогаем
    const guess = await makeCategorizer(db);
    expect(guess(op('new', 'Сільпо', -50000, 5411))).toBe('home'); // следующая покупка
    db.close();
  });

  it('правило переживает новую загрузку из Monobank', async () => {
    const db = await setup();
    await changeCategory(db, 'a', 'home', true, T);
    const fetchFn = vi.fn(async (url: string) =>
      url.endsWith('/client-info')
        ? Response.json({ accounts: [{ id: 'black', balance: 0, creditLimit: 0, type: 'black', currencyCode: 980, maskedPan: [] }], jars: [] })
        : Response.json([{ id: 'd', time: T - 60, description: 'Сільпо', mcc: 5411, amount: -9900, currencyCode: 980 }]),
    );
    await syncRecent({ db, token: 't', fetchFn: fetchFn as never, now: () => T, sleep: async () => {} });
    expect((await db.getOperation('d'))?.categoryId).toBe('home');
    db.close();
  });

  it('убрали правило — снова угадывается по типу магазина; ручная правка остаётся', async () => {
    const db = await setup();
    await changeCategory(db, 'a', 'home', true, T);
    await removeRule(db, 'сільпо');
    expect((await db.getOperation('b'))?.categoryId).toBe('food');
    expect((await db.getOperation('a'))?.categoryId).toBe('home'); // её человек поменял сам
    db.close();
  });

  it('для прихода — доходы и накопления, для траты — траты и накопления', () => {
    expect(choices(op('x', 'Зарплата', 100, 4829))).toEqual(['savings', 'income']);
    expect(choices(op('x', 'Сільпо', -100, 5411))).toContain('savings');
    expect(choices(op('x', 'Сільпо', -100, 5411))).not.toContain('income');
  });
});

describe('шторка операции и экран «Категории»', () => {
  it('выбор «Дом» + галочка «всегда» по умолчанию → «Готово»; правило видно и убирается', async () => {
    const db = await setup();
    const onClose = vi.fn();
    mountOperationSheet(document.body, { db, opId: 'a', onClose, now: () => T });
    await until(() => !!document.querySelector('[data-cat="home"]'));
    expect(document.querySelector<HTMLInputElement>('#op-always')!.checked).toBe(true);
    document.querySelector<HTMLButtonElement>('[data-cat="home"]')!.click();
    expect(document.querySelector('#op-always-text')!.textContent).toBe('Всегда относить «Сільпо» к «Дом»');
    expect(document.querySelector<HTMLElement>('#op-note')!.hidden).toBe(false);
    document.querySelector<HTMLButtonElement>('#op-done')!.click();
    await until(() => onClose.mock.calls.length > 0);
    expect(onClose).toHaveBeenCalledWith(true);
    expect((await db.getOperation('b'))?.categoryId).toBe('home');

    const root = document.createElement('div');
    document.body.appendChild(root);
    mountCategories(root, { db, now: () => T });
    await until(() => !!root.querySelector('[data-rule]'));
    expect(root.querySelector('.rule-text')!.textContent).toContain('Сільпо');
    expect(root.querySelector('.rule-text')!.textContent).toContain('Дом');
    root.querySelector<HTMLButtonElement>('[data-rule]')!.click();
    await until(() => root.textContent!.includes('Правил пока нет'));
    expect(await db.rules()).toEqual([]);
    root.remove();
    db.close();
  });
});
