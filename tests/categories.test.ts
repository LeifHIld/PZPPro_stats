import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { categorize, categoryByMcc, isSavingsTransfer, CATEGORIES } from '../src/data/categories';
import { recategorizeAll } from '../src/data/categorize';
import { openDb } from '../src/data/db';
import type { Operation } from '../src/data/types';

const JARS = ['Отпуск в Карпатах', 'Подушка', 'Еда'];
const g = (description: string, amount: number, mcc?: number, rules = new Map<string, string>()) =>
  categorize({ description, amount, mcc, merchantKey: description.toLowerCase() }, JARS, rules);

describe('категории по типу магазина', () => {
  it('типичные магазины', () => {
    expect(g('Сільпо', -124800, 5411)).toBe('food');
    expect(g('АТБ', -61200, 5499)).toBe('food');
    expect(g('Aroma Kava', -9500, 5814)).toBe('cafe');
    expect(g('Uklon', -18600, 4121)).toBe('transport');
    expect(g('WOG', -150000, 5541)).toBe('transport');
    expect(g('Епіцентр', -234000, 5200)).toBe('home');
    expect(g('Аптека АНЦ', -42000, 5912)).toBe('health');
    expect(g('Київстар', -20000, 4814)).toBe('subscriptions');
    expect(g('Netflix', -29900, 5815)).toBe('subscriptions');
    expect(g('Банкомат', -100000, 6011)).toBe('cash');
    expect(g('Что-то странное', -100, 1)).toBe('other');
    expect(categoryByMcc(undefined)).toBe('other');
  });

  it('приход — «Доходы»', () => {
    expect(g('Зарплата', 4200000, 4829)).toBe('income');
  });

  it('у каждой категории есть название и цвет, id не повторяются', () => {
    expect(new Set(CATEGORIES.map((c) => c.id)).size).toBe(CATEGORIES.length);
    for (const c of CATEGORIES) expect(c.name && c.color && c.tint).toBeTruthy();
  });
});

describe('переводы в банки и округления → «Накопления» (D-02)', () => {
  it('пополнение и снятие с банки, округления', () => {
    expect(g('На банку «Отпуск в Карпатах»', -200000, 4829)).toBe('savings');
    expect(g('З банки «Подушка»', 500000, 4829)).toBe('savings'); // снятие — тоже не доход
    expect(g('Поповнення банки', -10000, 4829)).toBe('savings');
    expect(g('Округлення', -5200, 4829)).toBe('savings');
    expect(g('Відкладена решта', -800, 4829)).toBe('savings');
    expect(g('Отпуск в Карпатах', -200000, 4829)).toBe('savings'); // подписано названием банки
  });

  it('не путает с обычными тратами', () => {
    expect(isSavingsTransfer('Банка пива', [], 5921)).toBe(false);
    expect(g('Еда', -30000, 5812)).toBe('cafe'); // кафе с тем же названием, что и банка
    expect(g('Перевод Ивану', -50000, 4829)).toBe('transfers');
  });

  it('правило «всегда в эту категорию» важнее угадывания', () => {
    expect(g('Сільпо', -124800, 5411, new Map([['сільпо', 'home']]))).toBe('home');
  });
});

describe('уже загруженные операции', () => {
  it('получают категории; ручная правка не трогается', async () => {
    const db = await openDb('cat-' + Math.random());
    await db.putAccounts([{ id: 'jar-1', kind: 'mono-jar', name: 'Отпуск в Карпатах', balance: 0, currency: 980, updatedAt: 0 }]);
    const op = (id: string, description: string, amount: number, mcc: number, extra: Partial<Operation> = {}): Operation => ({
      id, accountId: 'black', time: 100, amount, description, merchantKey: description.toLowerCase(), mcc, source: 'mono', ...extra,
    });
    await db.putOperations([
      op('a', 'Сільпо', -124800, 5411),
      op('b', 'На банку «Отпуск в Карпатах»', -200000, 4829),
      op('c', 'Aroma Kava', -9500, 5814, { categoryId: 'food', categoryManual: true }),
    ]);
    expect(await recategorizeAll(db)).toBe(2);
    expect((await db.getOperation('a'))?.categoryId).toBe('food');
    expect((await db.getOperation('b'))?.categoryId).toBe('savings');
    expect((await db.getOperation('c'))?.categoryId).toBe('food');
    expect(await recategorizeAll(db)).toBe(0);
    db.close();
  });
});
