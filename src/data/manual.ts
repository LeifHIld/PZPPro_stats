// Ручные счета (Наличные, Приват…) и операции, которые вносятся руками (задача R-10).

import type { Db } from './db';
import type { Account, Operation } from './types';
import { merchantKey } from '../mono/sync';

/** «350», «350,5», «1 200.75» → копейки. Пусто, ноль или мусор → null. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[\s ₴]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  const kop = Math.round(Number(clean) * 100);
  return kop > 0 ? kop : null;
}

const rid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export interface NewOperation {
  accountId: string;
  kind: 'expense' | 'income';
  amount: number; // копейки, > 0
  categoryId: string;
  comment: string;
  time: number; // секунды
  categoryName: string; // подпись, если нет комментария
}

/** Сохраняет ручную операцию и меняет остаток счёта. Операции Monobank так не вносятся — их приносит банк. */
export async function addManualOperation(db: Db, n: NewOperation, now: number): Promise<Operation> {
  const acc = (await db.accounts()).find((a) => a.id === n.accountId);
  if (!acc || acc.kind !== 'manual') throw new Error('Вручную можно вносить только в свои счета (Наличные и т. п.)');
  const signed = n.kind === 'expense' ? -n.amount : n.amount;
  const description = n.comment.trim() || n.categoryName;
  const op: Operation = {
    id: rid('m'),
    accountId: acc.id,
    time: n.time,
    amount: signed,
    description,
    merchantKey: merchantKey(description),
    categoryId: n.kind === 'income' ? 'income' : n.categoryId,
    categoryManual: true, // выбор человека — угадывание его не трогает
    comment: n.comment.trim() || undefined,
    source: 'manual',
  };
  await db.putOperations([op]);
  await db.putAccounts([{ ...acc, balance: acc.balance + signed, updatedAt: now }]);
  return op;
}

/** Новый ручной счёт с начальным остатком. */
export async function addManualAccount(db: Db, name: string, balance: number, now: number): Promise<Account> {
  const title = name.trim();
  if (!title) throw new Error('Введите название счёта');
  const acc: Account = { id: rid('acc'), kind: 'manual', name: title, balance, currency: 980, updatedAt: now };
  await db.putAccounts([acc]);
  return acc;
}
