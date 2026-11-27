// Расстановка категорий в хранилище: для новых операций и для уже загруженных.

import type { Db } from './db';
import type { Operation } from './types';
import { categorize, rulesMap } from './categories';

export interface Categorizer {
  (op: Operation): string;
}

/** Готовит «угадыватель» по текущим банкам и правилам. */
export async function makeCategorizer(db: Db): Promise<Categorizer> {
  const [accounts, rules] = await Promise.all([db.accounts(), db.rules()]);
  const jars = accounts.filter((a) => a.kind === 'mono-jar').map((a) => a.name);
  const map = rulesMap(rules);
  return (op) => categorize(op, jars, map);
}

/** Пересчитывает категории всех операций, кроме поправленных вручную. Возвращает число изменённых. */
export async function recategorizeAll(db: Db): Promise<number> {
  const guess = await makeCategorizer(db);
  const changed: Operation[] = [];
  for (const op of await db.allOperations()) {
    if (op.categoryManual) continue;
    const id = guess(op);
    if (op.categoryId !== id) changed.push({ ...op, categoryId: id });
  }
  if (changed.length) await db.putOperations(changed);
  return changed.length;
}
