import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/data/db';
import type { MonoClientInfo } from '../src/mono/client';
import { GAP, MONTH, syncRecent, type MonoStatementItem } from '../src/mono/sync';
import { META_MODE, META_TOKEN } from '../src/screens/onboarding';
import { errorText, mountHome, _settle } from '../src/screens/home';
import { MonoError } from '../src/mono/client';

const T0 = 1764252000; // 27.11.2026

function info(blackBalance = 5438000): MonoClientInfo {
  return {
    accounts: [
      { id: 'black', balance: blackBalance, creditLimit: 3000000, type: 'black', currencyCode: 980, maskedPan: ['537541******4821'] },
      { id: 'white', balance: 315000, creditLimit: 0, type: 'white', currencyCode: 980, maskedPan: ['444111******1907'] },
    ],
    jars: [],
  };
}
const item = (id: string, time: number, amount = -124800, description = 'Сільпо'): MonoStatementItem => ({
  id, time, amount, description, mcc: 5411, currencyCode: 980,
});

/** Поддельный Monobank с часами: sleep двигает время вперёд. */
function fakeMono(statements: Record<string, MonoStatementItem[]>, clientInfo = info()) {
  const clock = { t: T0 };
  const calls: string[] = [];
  const fetchFn = vi.fn(async (url: string) => {
    const path = url.replace('https://api.monobank.ua', '');
    calls.push(path);
    if (path === '/personal/client-info') return Response.json(clientInfo);
    const m = path.match(/^\/personal\/statement\/([^/]+)\/(\d+)\/(\d+)$/)!;
    const [, acc, from, to] = m;
    const list = (statements[acc] ?? []).filter((i) => i.time >= +from && i.time <= +to).sort((a, b) => b.time - a.time);
    return Response.json(list.slice(0, 500));
  });
  const sleep = vi.fn(async (s: number) => {
    clock.t += s;
  });
  return { clock, calls, fetchFn: fetchFn as unknown as typeof fetch, sleep, now: () => clock.t };
}

describe('кнопка «Обновить»', () => {
  it('остатки и выписка за 31 день по всем картам, по одной карте в минуту', async () => {
    const db = await openDb('sync-' + Math.random());
    const m = fakeMono({ black: [item('a', T0 - 3600), item('old', T0 - MONTH - 10)], white: [item('b', T0 - 7200, -18600, 'Uklon')] });
    const steps: string[] = [];
    const r = await syncRecent({ db, token: 't', ...m, onProgress: (p) => steps.push(`${p.step}/${p.total} ${p.label}${p.waiting ? ' ждём' : ''}`) });

    expect(r.added).toBe(2); // операция старше 31 дня не берётся
    expect(m.calls[0]).toBe('/personal/client-info');
    expect(m.calls.slice(1)).toEqual([`/personal/statement/black/${T0 - MONTH}/${T0}`, expect.stringMatching(/^\/personal\/statement\/white\//)]);
    expect(m.sleep).toHaveBeenCalledWith(GAP); // перед второй картой ждали минуту
    expect(steps).toEqual(['1/2 Чёрная карта', '2/2 Белая карта ждём', '2/2 Белая карта']);
    expect((await db.accounts()).find((a) => a.id === 'black')?.balance).toBe(2438000);
    db.close();
  });

  it('повторное обновление не дублирует операции и не трогает карты без изменений', async () => {
    const db = await openDb('sync-' + Math.random());
    const stm = { black: [item('a', T0 - 3600)], white: [item('b', T0 - 7200)] };
    const m = fakeMono(stm);
    await syncRecent({ db, token: 't', ...m });

    // Через 5 минут: на чёрной карте новая трата, белая не менялась
    m.clock.t += 300;
    stm.black.push(item('c', m.clock.t - 60, -9500, 'Aroma Kava'));
    const m2 = { ...m, fetchFn: fakeMono(stm, info(5438000 - 9500)).fetchFn };
    const calls2: string[] = [];
    const spy = vi.fn(async (u: string, i?: RequestInit) => {
      calls2.push(u);
      return (m2.fetchFn as unknown as (u: string, i?: RequestInit) => Promise<Response>)(u, i);
    });
    const r = await syncRecent({ db, token: 't', ...m2, fetchFn: spy as unknown as typeof fetch });

    expect(r).toMatchObject({ added: 1, updated: 1 }); // «a» попала в перекрытие окна, но не задвоилась
    expect(calls2.some((u) => u.includes('/statement/white/'))).toBe(false);
    expect((await db.operationsBetween(0, m.clock.t)).map((o) => o.id)).toEqual(['c', 'a', 'b']);
    db.close();
  });

  it('чаще раза в минуту — понятный отказ с временем, без запросов', async () => {
    const db = await openDb('sync-' + Math.random());
    const oneCard = info();
    oneCard.accounts = oneCard.accounts.slice(0, 1);
    const m = fakeMono({}, oneCard);
    await syncRecent({ db, token: 't', ...m });
    const before = m.calls.length;
    m.clock.t += 20;
    await expect(syncRecent({ db, token: 't', ...m })).rejects.toMatchObject({ code: 'rate', message: expect.stringMatching(/попробуйте в \d\d:\d\d/) });
    expect(m.calls.length).toBe(before);
    db.close();
  });

  it('500 операций за раз — дочитывает остальное', async () => {
    const db = await openDb('sync-' + Math.random());
    const many = Array.from({ length: 620 }, (_, i) => item('x' + i, T0 - 100 - i * 60));
    const m = fakeMono({ black: many });
    const r = await syncRecent({ db, token: 't', ...m });
    expect(r.added).toBe(620);
    expect(m.calls.filter((c) => c.includes('/statement/black/')).length).toBe(2);
    db.close();
  });
});

describe('плашка ошибки', () => {
  it('тексты как на макете', () => {
    expect(errorText(new MonoError('token', ''), true)).toContain('Токен не работает');
    expect(errorText(new MonoError('network', ''), false)).toBe('Нет интернета. Обновим, когда появится связь.');
    expect(errorText(new MonoError('network', ''), true)).toContain('возможно, слишком часто');
  });

  it('Главная: ошибка показывается плашкой с «Повторить», после успеха — список и время', async () => {
    const db = await openDb('home-' + Math.random());
    await db.setMeta(META_MODE, 'mono');
    await db.setMeta(META_TOKEN, 't');
    const root = document.createElement('div');
    document.body.appendChild(root);
    let fail = true;
    const m = fakeMono({ black: [item('a', T0 - 3600)] });
    const fetchFn = vi.fn(async (u: string, i?: RequestInit) =>
      fail ? new Response('{}', { status: 429 }) : (m.fetchFn as unknown as (u: string, i?: RequestInit) => Promise<Response>)(u, i),
    );
    mountHome(root, { db, fetchFn: fetchFn as unknown as typeof fetch, now: m.now, sleep: m.sleep, isOnline: () => true });
    const until = async (cond: () => boolean) => {
      for (let i = 0; i < 300 && !cond(); i++) await new Promise((r) => setTimeout(r, 0));
      expect(cond()).toBe(true);
    };

    await until(() => !!root.querySelector('#home-refresh'));
    expect(root.textContent).toContain('Операций пока нет');
    root.querySelector<HTMLButtonElement>('#home-refresh')!.click();
    await until(() => !!root.querySelector('.banner'));
    expect(root.querySelector('.banner')!.textContent).toContain('раз в минуту');

    fail = false;
    m.clock.t += GAP;
    root.querySelector<HTMLButtonElement>('#home-retry')!.click();
    await until(() => !!root.querySelector('.op'));
    await _settle();
    await until(() => !root.querySelector('.banner') && root.textContent!.includes('Обновлено сегодня'));
    expect(root.querySelector('.op-name')!.textContent).toBe('Сільпо');
    root.remove();
    db.close();
  });
});
