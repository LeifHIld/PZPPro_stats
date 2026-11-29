// Хранилище на телефоне (IndexedDB). Всё живёт только на этом устройстве.
//
// Устройство базы меняется только добавлением шага в MIGRATIONS: старые шаги не трогаем,
// тогда при обновлении приложения данные сохраняются. Новый раздел (например, «Тренировки»)
// — это новый шаг с новыми хранилищами, без переделки старых.

import type { Account, Budget, CategoryRule, Operation, Program, Workout } from './types';
import type { Exercise } from './exercises';

export const DB_NAME = 'stats';

type Migration = (db: IDBDatabase, tx: IDBTransaction) => void;

export const MIGRATIONS: Migration[] = [
  // v1 — трекер трат
  (db) => {
    const ops = db.createObjectStore('operations', { keyPath: 'id' });
    ops.createIndex('time', 'time');
    ops.createIndex('accountId', 'accountId');
    ops.createIndex('merchantKey', 'merchantKey');
    db.createObjectStore('accounts', { keyPath: 'id' });
    db.createObjectStore('rules', { keyPath: 'merchantKey' });
    db.createObjectStore('budgets', { keyPath: 'categoryId' });
    db.createObjectStore('meta'); // ключ — значение: токен, дата обновления и т. п.
  },
  // v2 — тренировки (план 002): свои упражнения, программы, тренировки
  (db) => {
    db.createObjectStore('exercises', { keyPath: 'id' });
    db.createObjectStore('programs', { keyPath: 'id' });
    const w = db.createObjectStore('workouts', { keyPath: 'id' });
    w.createIndex('startedAt', 'startedAt');
  },
];

type StoreName = 'operations' | 'accounts' | 'rules' | 'budgets' | 'meta' | 'exercises' | 'programs' | 'workouts';

/** Хранилища с данными (всё, кроме служебного meta) — для экспорта и импорта. */
const DATA_STORES = ['operations', 'accounts', 'rules', 'budgets', 'exercises', 'programs', 'workouts'] as const;

export interface Dump {
  operations: Operation[];
  accounts: Account[];
  rules: CategoryRule[];
  budgets: Budget[];
  exercises?: Exercise[];
  programs?: Program[];
  workouts?: Workout[];
  meta: [string, unknown][];
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Открывает базу и, если нужно, догоняет её устройство до последнего шага. */
export function openDb(name = DB_NAME, migrations: Migration[] = MIGRATIONS): Promise<Db> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, migrations.length);
    req.onupgradeneeded = (e) => {
      const tx = req.transaction!;
      for (let v = e.oldVersion; v < migrations.length; v++) migrations[v](req.result, tx);
    };
    req.onsuccess = () => {
      const db = req.result;
      // Другая вкладка открыла новую версию — отпускаем базу, чтобы обновление не зависло
      db.onversionchange = () => db.close();
      resolve(new Db(db));
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('База занята другой вкладкой Stats — закройте её'));
  });
}

/** Просит браузер не удалять данные сам (iPhone чистит сайты, которые долго не открывали). */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export class Db {
  constructor(private readonly db: IDBDatabase) {}

  close(): void {
    this.db.close();
  }

  private run<T>(stores: StoreName[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => Promise<T> | T): Promise<T> {
    const tx = this.db.transaction(stores, mode);
    const result = Promise.resolve(fn(tx));
    const finished = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Запись отменена'));
    });
    return Promise.all([result, finished]).then(([r]) => r);
  }

  // ---------- операции ----------

  /**
   * Добавляет или обновляет операции. Категорию, которую поменял человек, и его комментарий
   * при повторной загрузке из Monobank не затираем.
   */
  putOperations(ops: Operation[]): Promise<{ added: number; updated: number }> {
    return this.run(['operations'], 'readwrite', async (tx) => {
      const store = tx.objectStore('operations');
      let added = 0;
      let updated = 0;
      for (const op of ops) {
        const old = (await done(store.get(op.id))) as Operation | undefined;
        let next = op;
        if (old) {
          updated++;
          if (old.categoryManual && !op.categoryManual) next = { ...next, categoryId: old.categoryId, categoryManual: true };
          if (old.comment && op.comment === undefined) next = { ...next, comment: old.comment };
        } else added++;
        store.put(next);
      }
      return { added, updated };
    });
  }

  getOperation(id: string): Promise<Operation | undefined> {
    return this.run(['operations'], 'readonly', (tx) => done(tx.objectStore('operations').get(id)));
  }

  deleteOperation(id: string): Promise<void> {
    return this.run(['operations'], 'readwrite', (tx) => {
      tx.objectStore('operations').delete(id);
    });
  }

  /** Операции за промежуток [from, to] (секунды), новые сверху. */
  operationsBetween(from: number, to: number): Promise<Operation[]> {
    return this.run(['operations'], 'readonly', async (tx) => {
      const list = (await done(tx.objectStore('operations').index('time').getAll(IDBKeyRange.bound(from, to)))) as Operation[];
      return list.reverse();
    });
  }

  allOperations(): Promise<Operation[]> {
    return this.run(['operations'], 'readonly', async (tx) => (await done(tx.objectStore('operations').getAll())) as Operation[]);
  }

  /** Все операции одного магазина — чтобы применить правило «всегда в эту категорию». */
  operationsOfMerchant(merchantKey: string): Promise<Operation[]> {
    return this.run(['operations'], 'readonly', async (tx) =>
      (await done(tx.objectStore('operations').index('merchantKey').getAll(merchantKey))) as Operation[],
    );
  }

  // ---------- счета ----------

  accounts(): Promise<Account[]> {
    return this.run(['accounts'], 'readonly', async (tx) => (await done(tx.objectStore('accounts').getAll())) as Account[]);
  }

  putAccounts(list: Account[]): Promise<void> {
    return this.run(['accounts'], 'readwrite', (tx) => {
      const store = tx.objectStore('accounts');
      for (const a of list) store.put(a);
    });
  }

  deleteAccount(id: string): Promise<void> {
    return this.run(['accounts'], 'readwrite', (tx) => {
      tx.objectStore('accounts').delete(id);
    });
  }

  // ---------- правила категорий ----------

  rules(): Promise<CategoryRule[]> {
    return this.run(['rules'], 'readonly', async (tx) => (await done(tx.objectStore('rules').getAll())) as CategoryRule[]);
  }

  putRule(rule: CategoryRule): Promise<void> {
    return this.run(['rules'], 'readwrite', (tx) => {
      tx.objectStore('rules').put(rule);
    });
  }

  deleteRule(merchantKey: string): Promise<void> {
    return this.run(['rules'], 'readwrite', (tx) => {
      tx.objectStore('rules').delete(merchantKey);
    });
  }

  // ---------- бюджеты ----------

  budgets(): Promise<Budget[]> {
    return this.run(['budgets'], 'readonly', async (tx) => (await done(tx.objectStore('budgets').getAll())) as Budget[]);
  }

  putBudget(b: Budget): Promise<void> {
    return this.run(['budgets'], 'readwrite', (tx) => {
      tx.objectStore('budgets').put(b);
    });
  }

  deleteBudget(categoryId: string): Promise<void> {
    return this.run(['budgets'], 'readwrite', (tx) => {
      tx.objectStore('budgets').delete(categoryId);
    });
  }

  // ---------- тренировки (план 002, R-24) ----------

  customExercises(): Promise<Exercise[]> {
    return this.run(['exercises'], 'readonly', async (tx) => (await done(tx.objectStore('exercises').getAll())) as Exercise[]);
  }

  putExercise(ex: Exercise): Promise<void> {
    return this.run(['exercises'], 'readwrite', (tx) => {
      tx.objectStore('exercises').put(ex);
    });
  }

  programs(): Promise<Program[]> {
    return this.run(['programs'], 'readonly', async (tx) => {
      const list = (await done(tx.objectStore('programs').getAll())) as Program[];
      return list.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
    });
  }

  putProgram(p: Program): Promise<void> {
    return this.run(['programs'], 'readwrite', (tx) => {
      tx.objectStore('programs').put(p);
    });
  }

  deleteProgram(id: string): Promise<void> {
    return this.run(['programs'], 'readwrite', (tx) => {
      tx.objectStore('programs').delete(id);
    });
  }

  getWorkout(id: string): Promise<Workout | undefined> {
    return this.run(['workouts'], 'readonly', (tx) => done(tx.objectStore('workouts').get(id)) as Promise<Workout | undefined>);
  }

  putWorkout(w: Workout): Promise<void> {
    return this.run(['workouts'], 'readwrite', (tx) => {
      tx.objectStore('workouts').put(w);
    });
  }

  deleteWorkout(id: string): Promise<void> {
    return this.run(['workouts'], 'readwrite', (tx) => {
      tx.objectStore('workouts').delete(id);
    });
  }

  /** Тренировки, начатые в [from, to] (секунды), новые сверху. */
  workoutsBetween(from: number, to: number): Promise<Workout[]> {
    return this.run(['workouts'], 'readonly', async (tx) => {
      const list = (await done(tx.objectStore('workouts').index('startedAt').getAll(IDBKeyRange.bound(from, to)))) as Workout[];
      return list.reverse();
    });
  }

  allWorkouts(): Promise<Workout[]> {
    return this.workoutsBetween(0, Number.MAX_SAFE_INTEGER);
  }

  // ---------- всё сразу: для экспорта и импорта (R-18) ----------

  /** Все данные: хранилища целиком, служебные значения — парами [ключ, значение]. */
  dumpAll(): Promise<Dump> {
    return this.run([...DATA_STORES, 'meta'], 'readonly', async (tx) => {
      const all = (s: StoreName) => done(tx.objectStore(s).getAll());
      const metaStore = tx.objectStore('meta');
      const [operations, accounts, rules, budgets, exercises, programs, workouts, keys, values] = await Promise.all([
        all('operations'), all('accounts'), all('rules'), all('budgets'), all('exercises'), all('programs'), all('workouts'),
        done(metaStore.getAllKeys()), done(metaStore.getAll()),
      ]);
      return {
        operations: operations as Operation[],
        accounts: accounts as Account[],
        rules: rules as CategoryRule[],
        budgets: budgets as Budget[],
        exercises: exercises as Exercise[],
        programs: programs as Program[],
        workouts: workouts as Workout[],
        meta: (keys as IDBValidKey[]).map((k, i) => [String(k), values[i]] as [string, unknown]),
      };
    });
  }

  /**
   * Заменяет данные одной записью (всё или ничего). Служебные значения из `keepMeta` остаются
   * прежними — например, токен: его нет в файле экспорта. Нет тренировок в файле (старый экспорт) —
   * считаются пустыми.
   */
  replaceAll(d: Dump, keepMeta: string[]): Promise<void> {
    return this.run([...DATA_STORES, 'meta'], 'readwrite', async (tx) => {
      const meta = tx.objectStore('meta');
      const kept = await Promise.all(keepMeta.map(async (k) => [k, await done(meta.get(k))] as const));
      for (const s of [...DATA_STORES, 'meta'] as StoreName[]) tx.objectStore(s).clear();
      for (const s of DATA_STORES) for (const row of (d[s] ?? []) as object[]) tx.objectStore(s).put(row);
      for (const [k, v] of d.meta) if (!keepMeta.includes(k)) meta.put(v, k);
      for (const [k, v] of kept) if (v !== undefined) meta.put(v, k);
    });
  }

  // ---------- прочее (токен, время обновления…) ----------

  getMeta<T>(key: string): Promise<T | undefined> {
    return this.run(['meta'], 'readonly', (tx) => done(tx.objectStore('meta').get(key)) as Promise<T | undefined>);
  }

  setMeta(key: string, value: unknown): Promise<void> {
    return this.run(['meta'], 'readwrite', (tx) => {
      tx.objectStore('meta').put(value, key);
    });
  }

  deleteMeta(key: string): Promise<void> {
    return this.run(['meta'], 'readwrite', (tx) => {
      tx.objectStore('meta').delete(key);
    });
  }
}
