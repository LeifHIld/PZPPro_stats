import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, openDb } from '../src/data/db';
import type { Operation } from '../src/data/types';

let n = 0;
const fresh = () => `test-${++n}-${Math.random()}`;

const op = (id: string, time: number, extra: Partial<Operation> = {}): Operation => ({
  id,
  accountId: 'card-black',
  time,
  amount: -124800,
  description: 'Сільпо',
  merchantKey: 'сільпо',
  mcc: 5411,
  categoryId: 'food',
  source: 'mono',
  ...extra,
});

describe('хранилище на телефоне', () => {
  it('данные переживают перезапуск приложения', async () => {
    const name = fresh();
    const db = await openDb(name);
    await db.putOperations([op('a', 100), op('b', 200)]);
    await db.putAccounts([{ id: 'cash', kind: 'manual', name: 'Наличные', balance: 120000, currency: 980, updatedAt: 1 }]);
    await db.putRule({ merchantKey: 'сільпо', categoryId: 'home', at: 1 });
    await db.putBudget({ categoryId: 'food', limit: 1000000 });
    await db.setMeta('lastSync', 1764252720);
    db.close();

    const again = await openDb(name);
    expect((await again.operationsBetween(0, 1000)).map((o) => o.id)).toEqual(['b', 'a']);
    expect((await again.accounts())[0].name).toBe('Наличные');
    expect((await again.rules())[0].categoryId).toBe('home');
    expect((await again.budgets())[0].limit).toBe(1000000);
    expect(await again.getMeta('lastSync')).toBe(1764252720);
    again.close();
  });

  it('при обновлении приложения (новый шаг базы) старые данные остаются', async () => {
    const name = fresh();
    const v1 = await openDb(name, MIGRATIONS);
    await v1.putOperations([op('a', 100)]);
    v1.close();

    // Будущая версия: добавляется новое хранилище (например, «Тренировки»)
    const v2 = await openDb(name, [...MIGRATIONS, (db) => db.createObjectStore('workouts', { keyPath: 'id' })]);
    expect((await v2.getOperation('a'))?.description).toBe('Сільпо');
    v2.close();
  });

  it('повторная загрузка из Monobank не дублирует и не затирает ручную категорию и комментарий', async () => {
    const db = await openDb(fresh());
    expect(await db.putOperations([op('a', 100)])).toEqual({ added: 1, updated: 0 });
    await db.putOperations([op('a', 100, { categoryId: 'home', categoryManual: true, comment: 'краска' })]);

    // Monobank снова прислал ту же операцию со своей категорией
    expect(await db.putOperations([op('a', 100), op('b', 150)])).toEqual({ added: 1, updated: 1 });
    const a = await db.getOperation('a');
    expect(a?.categoryId).toBe('home');
    expect(a?.categoryManual).toBe(true);
    expect(a?.comment).toBe('краска');
    expect((await db.operationsBetween(0, 1000)).length).toBe(2);
    db.close();
  });

  it('выбирает операции по времени и по магазину, удаляет', async () => {
    const db = await openDb(fresh());
    await db.putOperations([
      op('a', 100),
      op('b', 200, { description: 'Uklon', merchantKey: 'uklon' }),
      op('c', 300),
    ]);
    expect((await db.operationsBetween(150, 300)).map((o) => o.id)).toEqual(['c', 'b']);
    expect((await db.operationsOfMerchant('сільпо')).map((o) => o.id).sort()).toEqual(['a', 'c']);
    await db.deleteOperation('a');
    await db.deleteAccount('nope');
    await db.deleteMeta('nope');
    expect((await db.operationsOfMerchant('сільпо')).map((o) => o.id)).toEqual(['c']);
    db.close();
  });
});
