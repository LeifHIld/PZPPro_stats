import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/data/db';
import { addManualAccount, addManualOperation, parseAmount } from '../src/data/manual';
import { recategorizeAll } from '../src/data/categorize';
import { mountAddSheet } from '../src/screens/add';

const T = 1764300000;

async function setup() {
  const db = await openDb('man-' + Math.random());
  await db.putAccounts([
    { id: 'cash', kind: 'manual', name: 'Наличные', balance: 120000, currency: 980, updatedAt: 0 },
    { id: 'black', kind: 'mono-card', name: 'Чёрная карта', balance: 2438000, currency: 980, updatedAt: 0 },
  ]);
  return db;
}
const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(cond: () => boolean) {
  for (let i = 0; i < 300 && !cond(); i++) await tick();
  expect(cond()).toBe(true);
}

describe('сумма из поля ввода', () => {
  it('понимает запятую, точку, пробелы', () => {
    expect(parseAmount('350')).toBe(35000);
    expect(parseAmount('350,5')).toBe(35050);
    expect(parseAmount('1 200.75')).toBe(120075);
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('12,345')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
});

describe('ручные операции и счета', () => {
  it('трата наличными уменьшает «Наличные» и сохраняется с категорией', async () => {
    const db = await setup();
    const op = await addManualOperation(db, { accountId: 'cash', kind: 'expense', amount: 9500, categoryId: 'cafe', categoryName: 'Кафе', comment: 'Кофе', time: T }, T);
    expect(op).toMatchObject({ amount: -9500, categoryId: 'cafe', categoryManual: true, source: 'manual', description: 'Кофе' });
    expect((await db.accounts()).find((a) => a.id === 'cash')?.balance).toBe(110500);
    expect((await db.operationsBetween(T - 1, T + 1)).length).toBe(1);
    await recategorizeAll(db); // угадывание выбор человека не трогает
    expect((await db.getOperation(op.id))?.categoryId).toBe('cafe');
    db.close();
  });

  it('доход увеличивает счёт; без комментария подписывается категорией', async () => {
    const db = await setup();
    const op = await addManualOperation(db, { accountId: 'cash', kind: 'income', amount: 50000, categoryId: 'food', categoryName: 'Продукты', comment: '', time: T }, T);
    expect(op.categoryId).toBe('income');
    expect(op.description).toBe('Продукты');
    expect((await db.accounts()).find((a) => a.id === 'cash')?.balance).toBe(170000);
    db.close();
  });

  it('в карту Monobank вручную вносить нельзя — её операции приносит банк', async () => {
    const db = await setup();
    await expect(addManualOperation(db, { accountId: 'black', kind: 'expense', amount: 100, categoryId: 'food', categoryName: 'Продукты', comment: '', time: T }, T)).rejects.toThrow();
    db.close();
  });

  it('новый счёт с остатком', async () => {
    const db = await setup();
    const acc = await addManualAccount(db, ' ПриватБанк ', 560000, T);
    expect(acc).toMatchObject({ kind: 'manual', name: 'ПриватБанк', balance: 560000 });
    await expect(addManualAccount(db, '  ', 0, T)).rejects.toThrow('Введите название');
    db.close();
  });
});

describe('шторка «Новая операция»', () => {
  it('ввод суммы → категория → «Сохранить»', async () => {
    const db = await setup();
    const onClose = vi.fn();
    mountAddSheet(document.body, { db, onClose, now: () => T });
    const save = document.querySelector<HTMLButtonElement>('#add-save')!;
    await until(() => !!document.querySelector('[data-acc="cash"][aria-checked="true"]')); // «Наличные» выбраны сами
    expect(document.querySelector('[data-acc="black"]')).toBeNull(); // карт Monobank в списке нет
    expect(save.disabled).toBe(true);

    const amount = document.querySelector<HTMLInputElement>('#add-amount')!;
    amount.value = '350';
    amount.dispatchEvent(new Event('input'));
    document.querySelector<HTMLButtonElement>('[data-cat="cafe"]')!.click();
    expect(save.disabled).toBe(false);
    save.click();

    await until(() => onClose.mock.calls.length > 0);
    expect(document.querySelector('.sheet')).toBeNull();
    const ops = await db.allOperations();
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ amount: -35000, categoryId: 'cafe', accountId: 'cash' });
    db.close();
  });
});
