// Кнопка «Обновить»: остатки карт и банок + выписка за последние 31 день.
//
// Ограничения Monobank: каждый вид запроса — не чаще раза в 60 секунд, выписка — максимум за
// 31 день и до 500 операций за раз. Поэтому карты, по которым ничего не менялось, не запрашиваем,
// а между запросами выписки ждём минуту (и показываем это на экране).

import type { Db } from '../data/db';
import type { Account, Operation } from '../data/types';
import { accountsFromClientInfo, fetchClientInfo, monoGet, MonoError } from './client';
import { makeCategorizer } from '../data/categorize';

export const DAY = 86400;
export const MONTH = 31 * DAY;
export const GAP = 60; // секунд между запросами одного вида
export const PAGE = 500;
const OVERLAP = 3600; // перекрытие окна: операции «в обработке» могут прийти с прошлым временем
const STALE = DAY; // раз в сутки перечитываем выписку даже без изменения остатка

export const META_LAST_SYNC = 'lastSyncAt';
export const META_CALL_INFO = 'monoCallInfoAt';
export const META_CALL_STMT = 'monoCallStmtAt';
export const stmtKey = (accountId: string) => `stmtTo:${accountId}`;

/** Операция из выписки Monobank. */
export interface MonoStatementItem {
  id: string;
  time: number;
  description: string;
  mcc: number;
  originalMcc?: number;
  amount: number;
  currencyCode: number;
  comment?: string;
}

export interface SyncProgress {
  step: number; // 1…total
  total: number;
  label: string; // «Чёрная карта»
  waiting: boolean; // ждём минуту по правилу Monobank
}

export interface SyncResult {
  added: number;
  updated: number;
  at: number;
}

interface Options {
  db: Db;
  token: string;
  fetchFn?: typeof fetch;
  now?: () => number;
  sleep?: (seconds: number) => Promise<void>;
  onProgress?: (p: SyncProgress) => void;
  /** Начало окна, по умолчанию «31 день назад» (для загрузки истории — R-09). */
  windowStart?: number;
}

/** Ключ магазина для правил «всегда в эту категорию»: без регистра и лишних пробелов. */
export function merchantKey(description: string): string {
  return description.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function toOperation(item: MonoStatementItem, accountId: string): Operation {
  return {
    id: item.id,
    accountId,
    time: item.time,
    amount: item.amount,
    description: item.description,
    merchantKey: merchantKey(item.description),
    mcc: item.mcc,
    source: 'mono',
  };
}

export const realSleep = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000));

/** Время по-человечески: «в 14:34». */
export function clock(sec: number): string {
  const d = new Date(sec * 1000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export async function syncRecent({
  db,
  token,
  fetchFn = fetch,
  now = () => Math.floor(Date.now() / 1000),
  sleep = realSleep,
  onProgress = () => {},
  windowStart,
}: Options): Promise<SyncResult> {
  const t0 = now();
  const lastInfo = (await db.getMeta<number>(META_CALL_INFO)) ?? 0;
  const lastStmt = (await db.getMeta<number>(META_CALL_STMT)) ?? 0;
  if (t0 - lastInfo < GAP && t0 - lastStmt < GAP) {
    throw new MonoError('rate', `Monobank разрешает обновлять раз в минуту — попробуйте в ${clock(Math.max(lastInfo, lastStmt) + GAP)}.`);
  }

  // 1. Остатки карт и банок (если этот запрос сейчас разрешён)
  const before = new Map((await db.accounts()).map((a) => [a.id, a]));
  let cards: Account[] = [...before.values()].filter((a) => a.kind === 'mono-card');
  const changed = new Set<string>();
  if (t0 - lastInfo >= GAP) {
    const info = await fetchClientInfo(token, fetchFn);
    await db.setMeta(META_CALL_INFO, now());
    const fresh = accountsFromClientInfo(info, now());
    for (const a of fresh) if (before.get(a.id)?.balance !== a.balance) changed.add(a.id);
    await db.putAccounts(fresh);
    cards = fresh.filter((a) => a.kind === 'mono-card');
  }

  // 2. Какие карты нужно перечитать
  const start = windowStart ?? t0 - MONTH;
  const queue: { acc: Account; from: number }[] = [];
  for (const acc of cards) {
    const lastTo = await db.getMeta<number>(stmtKey(acc.id));
    const fresh = lastTo !== undefined && t0 - lastTo < STALE && !changed.has(acc.id);
    if (fresh && windowStart === undefined) continue;
    const from = windowStart === undefined && lastTo !== undefined ? Math.max(start, lastTo - OVERLAP) : start;
    queue.push({ acc, from });
  }

  // 3. Выписка, по одной карте в минуту; категории — сразу (банки уже известны из шага 1)
  const guess = await makeCategorizer(db);
  let added = 0;
  let updated = 0;
  let lastCall = lastStmt;
  for (let i = 0; i < queue.length; i++) {
    const { acc, from } = queue[i];
    let to = now();
    const windowTo = to;
    for (;;) {
      const wait = lastCall + GAP - now();
      if (wait > 0) {
        onProgress({ step: i + 1, total: queue.length, label: acc.name, waiting: true });
        await sleep(wait);
      }
      onProgress({ step: i + 1, total: queue.length, label: acc.name, waiting: false });
      const items = await monoGet<MonoStatementItem[]>(`/personal/statement/${encodeURIComponent(acc.id)}/${from}/${to}`, token.trim(), fetchFn);
      lastCall = now();
      await db.setMeta(META_CALL_STMT, lastCall);
      const r = await db.putOperations(
        items.map((it) => {
          const op = toOperation(it, acc.id);
          return { ...op, categoryId: guess(op) };
        }),
      );
      added += r.added;
      updated += r.updated;
      if (items.length < PAGE) break;
      // 500 операций — значит, есть ещё: читаем окно до самой старой полученной
      to = Math.min(...items.map((it) => it.time)) - 1;
      if (to <= from) break;
    }
    await db.setMeta(stmtKey(acc.id), windowTo);
  }

  const at = now();
  await db.setMeta(META_LAST_SYNC, at);
  return { added, updated, at };
}
