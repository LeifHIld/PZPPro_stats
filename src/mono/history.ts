// Загрузка истории за 1, 3 или 6 месяцев (задача R-09, макет M-001 «Загрузка истории»).
//
// История режется на календарные месяцы (Monobank отдаёт не больше 31 дня за запрос) и грузится
// по одному запросу в минуту. Что уже загружено — записывается после каждого запроса, поэтому
// если закрыть приложение, при следующем открытии загрузка продолжится с того же места.

import type { Db } from '../data/db';
import { makeCategorizer } from '../data/categorize';
import { monoGet, MonoError } from './client';
import { GAP, META_CALL_STMT, PAGE, realSleep, stmtKey, toOperation, type MonoStatementItem } from './sync';

export const META_HISTORY_STATE = 'history';

export interface HistoryState {
  months: number;
  anchor: number; // «сейчас» на момент начала загрузки, секунды
  cards: string[]; // id карт
  done: string[]; // «<карта>:<номер месяца>»
  finished: boolean;
}

export interface MonthWindow {
  k: number; // 0 — текущий месяц, 1 — прошлый…
  from: number;
  to: number;
  name: string; // «Ноябрь»
}

export interface HistoryProgress {
  done: number; // запросов сделано
  total: number;
  months: { name: string; state: 'done' | 'loading' | 'waiting' }[];
  minutesLeft: number;
  error: string | null;
}

const MONTH_NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

/** Календарные месяцы: текущий (с 1-го числа до anchor) и N−1 предыдущих. */
export function monthWindows(anchor: number, months: number): MonthWindow[] {
  const d = new Date(anchor * 1000);
  const list: MonthWindow[] = [];
  for (let k = 0; k < months; k++) {
    const start = new Date(d.getFullYear(), d.getMonth() - k, 1);
    const next = new Date(d.getFullYear(), d.getMonth() - k + 1, 1);
    const from = Math.floor(start.getTime() / 1000);
    const to = k === 0 ? anchor : Math.floor(next.getTime() / 1000) - 1;
    list.push({ k, from, to, name: MONTH_NAMES[start.getMonth()] });
  }
  return list;
}

/** Создаёт план загрузки, если его ещё нет и Monobank подключён. */
export async function ensureHistory(db: Db, now: number): Promise<HistoryState | null> {
  const existing = await db.getMeta<HistoryState>(META_HISTORY_STATE);
  if (existing) return existing;
  if ((await db.getMeta<string>('mode')) !== 'mono') return null;
  const months = (await db.getMeta<number>('historyMonths')) ?? 1;
  const cards = (await db.accounts()).filter((a) => a.kind === 'mono-card').map((a) => a.id);
  const state: HistoryState = { months, anchor: now, cards, done: [], finished: false };
  await db.setMeta(META_HISTORY_STATE, state);
  return state;
}

export function progressOf(state: HistoryState, current: string | null, error: string | null): HistoryProgress {
  const windows = monthWindows(state.anchor, state.months);
  const total = windows.length * state.cards.length;
  const done = state.done.length;
  const months = windows.map((w) => {
    const keys = state.cards.map((c) => `${c}:${w.k}`);
    const all = keys.every((k) => state.done.includes(k));
    const now = current !== null && keys.includes(current);
    return { name: w.name, state: all ? 'done' : now ? 'loading' : 'waiting' } as HistoryProgress['months'][number];
  });
  return { done, total, months, minutesLeft: Math.max(0, total - done), error };
}

interface RunOptions {
  db: Db;
  token: string;
  fetchFn?: typeof fetch;
  now?: () => number;
  sleep?: (seconds: number) => Promise<void>;
  onProgress?: (p: HistoryProgress) => void;
}

/** Грузит недостающие месяцы. Ошибка «слишком часто» — ждём минуту и пробуем снова (до 3 раз). */
export async function runHistory({ db, token, fetchFn = fetch, now = () => Math.floor(Date.now() / 1000), sleep = realSleep, onProgress = () => {} }: RunOptions): Promise<HistoryState | null> {
  const state = await db.getMeta<HistoryState>(META_HISTORY_STATE);
  if (!state || state.finished) return state ?? null;
  const guess = await makeCategorizer(db);
  const windows = monthWindows(state.anchor, state.months);
  let lastCall = (await db.getMeta<number>(META_CALL_STMT)) ?? 0;

  for (const w of windows) {
    for (const card of state.cards) {
      const key = `${card}:${w.k}`;
      if (state.done.includes(key)) continue;
      onProgress(progressOf(state, key, null));
      let to = w.to;
      for (let attempt = 0; ; ) {
        const wait = lastCall + GAP - now();
        if (wait > 0) await sleep(wait);
        let items: MonoStatementItem[];
        try {
          items = await monoGet<MonoStatementItem[]>(`/personal/statement/${encodeURIComponent(card)}/${w.from}/${to}`, token.trim(), fetchFn);
        } catch (e) {
          lastCall = now();
          await db.setMeta(META_CALL_STMT, lastCall);
          if (e instanceof MonoError && e.code === 'rate' && ++attempt < 3) continue;
          throw e;
        }
        lastCall = now();
        await db.setMeta(META_CALL_STMT, lastCall);
        await db.putOperations(items.map((it) => {
          const op = toOperation(it, card);
          return { ...op, categoryId: guess(op) };
        }));
        if (items.length < PAGE) break;
        to = Math.min(...items.map((it) => it.time)) - 1;
        if (to <= w.from) break;
      }
      state.done.push(key);
      await db.setMeta(META_HISTORY_STATE, state);
    }
  }

  // Готово: дальше «Обновить» читает только новое — с момента начала загрузки
  for (const card of state.cards) {
    const lastTo = await db.getMeta<number>(stmtKey(card));
    if (lastTo === undefined || lastTo < state.anchor) await db.setMeta(stmtKey(card), state.anchor);
  }
  state.finished = true;
  await db.setMeta(META_HISTORY_STATE, state);
  onProgress(progressOf(state, null, null));
  return state;
}
