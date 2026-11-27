import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/data/db';
import { accountsFromClientInfo, fetchClientInfo, MonoError, type MonoClientInfo } from '../src/mono/client';
import { META_HISTORY, META_MODE, META_TOKEN, mountOnboarding } from '../src/screens/onboarding';
import { money } from '../src/ui/format';

// Ответ Monobank в форме из документации (числа вымышленные)
const INFO: MonoClientInfo = {
  accounts: [
    { id: 'acc-black', balance: 5438000, creditLimit: 3000000, type: 'black', currencyCode: 980, maskedPan: ['537541******4821'] },
    { id: 'acc-white', balance: 315000, creditLimit: 0, type: 'white', currencyCode: 980, maskedPan: ['444111******1907'] },
    { id: 'acc-usd', balance: 12050, creditLimit: 0, type: 'black', currencyCode: 840, maskedPan: [] },
  ],
  jars: [
    { id: 'jar-1', title: 'Отпуск в Карпатах', balance: 1840000, goal: 3000000, currencyCode: 980 },
    { id: 'jar-2', title: 'На подарки', balance: 320000, goal: null, currencyCode: 980 },
  ],
};

const respond = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(cond: () => boolean) {
  for (let i = 0; i < 200 && !cond(); i++) await tick();
  expect(cond()).toBe(true);
}

describe('деньги на экране', () => {
  it('форматирует гривны как на макете', () => {
    expect(money(2438000)).toBe('24 380 ₴');
    expect(money(-124850)).toBe('−1 248,50 ₴');
    expect(money(12050, 840)).toBe('120,50 $');
  });
});

describe('клиент Monobank', () => {
  it('шлёт токен в заголовке X-Token и только в api.monobank.ua', async () => {
    const f = respond(200, INFO);
    await fetchClientInfo('  tok123 ', f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledWith('https://api.monobank.ua/personal/client-info', { headers: { 'X-Token': 'tok123' } });
  });

  it('понятные ошибки: токен, «слишком часто», нет связи', async () => {
    await expect(fetchClientInfo('x', respond(403, { errorDescription: "Unknown 'X-Token'" }) as never)).rejects.toMatchObject({ code: 'token' });
    await expect(fetchClientInfo('x', respond(429, {}) as never)).rejects.toMatchObject({ code: 'rate' });
    const offline = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(fetchClientInfo('x', offline as never)).rejects.toBeInstanceOf(MonoError);
  });

  it('карты и банки → счета; баланс карты без кредитного лимита', () => {
    const list = accountsFromClientInfo(INFO, 1000);
    expect(list.map((a) => [a.name, a.balance, a.maskedPan ?? ''])).toEqual([
      ['Чёрная карта', 2438000, '•• 4821'],
      ['Белая карта', 315000, '•• 1907'],
      ['Чёрная карта (USD)', 12050, ''],
      ['Отпуск в Карпатах', 1840000, ''],
      ['На подарки', 320000, ''],
    ]);
    expect(list.find((a) => a.id === 'jar-1')?.goal).toBe(3000000);
    expect(list.find((a) => a.id === 'jar-2')?.goal).toBeUndefined();
  });
});

describe('первый запуск', () => {
  it('токен проверяется, видны карты и банки, всё сохраняется на телефоне', async () => {
    const db = await openDb('ob-' + Math.random());
    const root = document.createElement('div');
    const onDone = vi.fn();
    mountOnboarding(root, { db, onDone, fetchFn: respond(200, INFO) as never, now: () => 1000 });

    const input = root.querySelector<HTMLInputElement>('#ob-token')!;
    const connect = root.querySelector<HTMLButtonElement>('#ob-connect')!;
    expect(connect.disabled).toBe(true);
    root.querySelector<HTMLButtonElement>('[data-months="3"]')!.click();
    input.value = 'tok123';
    input.dispatchEvent(new Event('input'));
    expect(connect.disabled).toBe(false);
    connect.click();

    await until(() => root.textContent!.includes('Monobank подключён'));
    expect(root.textContent).toContain('Нашли 3 карты и 2 банки');
    expect(root.textContent).toContain('Отпуск в Карпатах');
    expect(root.textContent).toContain('24 380 ₴');
    expect(await db.getMeta(META_TOKEN)).toBe('tok123');
    expect(await db.getMeta(META_MODE)).toBe('mono');
    expect(await db.getMeta(META_HISTORY)).toBe(3);
    expect((await db.accounts()).map((a) => a.id).sort()).toEqual(['acc-black', 'acc-usd', 'acc-white', 'cash', 'jar-1', 'jar-2']);

    root.querySelector<HTMLButtonElement>('#ob-done')!.click();
    expect(onDone).toHaveBeenCalled();
    db.close();
  });

  it('неверный токен — сообщение и ничего не сохраняется', async () => {
    const db = await openDb('ob-' + Math.random());
    const root = document.createElement('div');
    mountOnboarding(root, { db, onDone: vi.fn(), fetchFn: respond(403, {}) as never });
    const input = root.querySelector<HTMLInputElement>('#ob-token')!;
    input.value = 'bad';
    input.dispatchEvent(new Event('input'));
    root.querySelector<HTMLButtonElement>('#ob-connect')!.click();

    const error = root.querySelector<HTMLElement>('#ob-error')!;
    await until(() => !error.hidden);
    expect(error.textContent).toContain('Токен не подошёл');
    expect(await db.getMeta(META_TOKEN)).toBeUndefined();
    expect(await db.getMeta(META_MODE)).toBeUndefined();
    expect(root.querySelector<HTMLButtonElement>('#ob-connect')!.disabled).toBe(false);
    db.close();
  });

  it('«Пропустить» — ручной режим и счёт «Наличные»', async () => {
    const db = await openDb('ob-' + Math.random());
    const root = document.createElement('div');
    const onDone = vi.fn();
    const f = vi.fn();
    mountOnboarding(root, { db, onDone, fetchFn: f as never });
    root.querySelector<HTMLButtonElement>('#ob-skip')!.click();
    await until(() => onDone.mock.calls.length > 0);
    expect(f).not.toHaveBeenCalled();
    expect(await db.getMeta(META_MODE)).toBe('manual');
    expect((await db.accounts()).map((a) => a.name)).toEqual(['Наличные']);
    db.close();
  });
});
