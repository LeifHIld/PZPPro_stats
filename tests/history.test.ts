import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/data/db';
import { ensureHistory, META_HISTORY_STATE, monthWindows, progressOf, runHistory, type HistoryState } from '../src/mono/history';
import { GAP, stmtKey, type MonoStatementItem } from '../src/mono/sync';
import { MonoError } from '../src/mono/client';

const T0 = Math.floor(new Date(2026, 10, 28, 12, 0).getTime() / 1000); // 28 ноября 2026, 12:00

const item = (id: string, time: number, amount = -10000, description = 'Сільпо', mcc = 5411): MonoStatementItem => ({
  id, time, amount, description, mcc, currencyCode: 980,
});

function fakeMono(statements: Record<string, MonoStatementItem[]>, failAt: number[] = []) {
  const clock = { t: T0 };
  let n = 0;
  const calls: string[] = [];
  const fetchFn = vi.fn(async (url: string) => {
    n++;
    const path = url.replace('https://api.monobank.ua', '');
    calls.push(path);
    if (failAt.includes(n)) throw new TypeError('Failed to fetch');
    const [, acc, from, to] = path.match(/^\/personal\/statement\/([^/]+)\/(\d+)\/(\d+)$/)!;
    return Response.json((statements[acc] ?? []).filter((i) => i.time >= +from && i.time <= +to).slice(0, 500));
  });
  const sleep = vi.fn(async (s: number) => {
    clock.t += s;
  });
  return { calls, fetchFn: fetchFn as unknown as typeof fetch, sleep, now: () => clock.t };
}

async function setup(months: number) {
  const db = await openDb('hist-' + Math.random());
  await db.setMeta('mode', 'mono');
  await db.setMeta('historyMonths', months);
  await db.putAccounts([
    { id: 'black', kind: 'mono-card', name: 'Чёрная карта', balance: 0, currency: 980, updatedAt: 0 },
    { id: 'white', kind: 'mono-card', name: 'Белая карта', balance: 0, currency: 980, updatedAt: 0 },
    { id: 'jar', kind: 'mono-jar', name: 'Подушка', balance: 0, currency: 980, updatedAt: 0 },
  ]);
  return db;
}

describe('загрузка истории', () => {
  it('режет историю на календарные месяцы (не больше 31 дня)', () => {
    const w = monthWindows(T0, 6);
    expect(w.map((x) => x.name)).toEqual(['Ноябрь', 'Октябрь', 'Сентябрь', 'Август', 'Июль', 'Июнь']);
    expect(w[0].to).toBe(T0);
    // Monobank разрешает 31 сутки + 1 час (час — на перевод часов в октябре)
    for (const x of w) expect(x.to - x.from).toBeLessThan(31 * 86400 + 3600);
    for (let i = 1; i < w.length; i++) expect(w[i].to + 1).toBe(w[i - 1].from); // без дыр
  });

  it('6 месяцев × 2 карты: по запросу в минуту, с категориями, прогресс «N из M»', async () => {
    const db = await setup(6);
    const aug = Math.floor(new Date(2026, 7, 10).getTime() / 1000);
    const m = fakeMono({ black: [item('a', T0 - 3600), item('b', aug), item('j', aug + 60, -50000, 'На банку «Подушка»', 4829)], white: [item('c', aug)] });
    await ensureHistory(db, T0);
    const seen: string[] = [];
    await runHistory({ db, token: 't', ...m, onProgress: (p) => seen.push(`${p.done}/${p.total}`) });

    expect(m.calls.length).toBe(12);
    expect(m.sleep).toHaveBeenCalledTimes(11);
    expect(m.sleep.mock.calls.every(([s]) => s === GAP)).toBe(true);
    expect(seen[0]).toBe('0/12');
    expect(seen.at(-1)).toBe('12/12');
    expect((await db.getOperation('b'))?.categoryId).toBe('food');
    expect((await db.getOperation('j'))?.categoryId).toBe('savings');
    expect((await db.getMeta<HistoryState>(META_HISTORY_STATE))?.finished).toBe(true);
    expect(await db.getMeta(stmtKey('black'))).toBe(T0); // «Обновить» дальше читает только новое
    db.close();
  });

  it('прервалась — при следующем запуске продолжает с того же места', async () => {
    const db = await setup(3);
    await ensureHistory(db, T0);
    const m1 = fakeMono({}, [4]); // 4-й запрос: связь пропала
    await expect(runHistory({ db, token: 't', ...m1 })).rejects.toBeInstanceOf(MonoError);
    const state = (await db.getMeta<HistoryState>(META_HISTORY_STATE))!;
    expect(state.done.length).toBe(3);
    expect(progressOf(state, null, null).months.map((x) => x.state)).toEqual(['done', 'waiting', 'waiting']);

    const m2 = fakeMono({});
    await runHistory({ db, token: 't', ...m2 });
    expect(m2.calls.length).toBe(3); // только недостающие
    expect((await db.getMeta<HistoryState>(META_HISTORY_STATE))?.finished).toBe(true);
    db.close();
  });

  it('ручной режим — истории нет', async () => {
    const db = await setup(6);
    await db.setMeta('mode', 'manual');
    expect(await ensureHistory(db, T0)).toBeNull();
    db.close();
  });
});
