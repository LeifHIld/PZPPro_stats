import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/data/db';
import { mountAccounts, totalUah } from '../src/screens/accounts';
import type { Account } from '../src/data/types';

const T = 1764300000;
const ACC: Account[] = [
  { id: 'black', kind: 'mono-card', name: 'Чёрная карта', balance: 2438000, currency: 980, maskedPan: '•• 4821', updatedAt: T },
  { id: 'white', kind: 'mono-card', name: 'Белая карта', balance: 315000, currency: 980, maskedPan: '•• 1907', updatedAt: T },
  { id: 'usd', kind: 'mono-card', name: 'Чёрная карта (USD)', balance: 12050, currency: 840, updatedAt: T },
  { id: 'jar', kind: 'mono-jar', name: 'Отпуск', balance: 1840000, currency: 980, updatedAt: T },
  { id: 'cash', kind: 'manual', name: 'Наличные', balance: 120000, currency: 980, updatedAt: T },
  { id: 'privat', kind: 'manual', name: 'ПриватБанк', balance: 560000, currency: 980, updatedAt: T },
];
const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(cond: () => boolean) {
  for (let i = 0; i < 300 && !cond(); i++) await tick();
  expect(cond()).toBe(true);
}

describe('вкладка «Счета»', () => {
  it('итог — гривневые карты и ручные счета, без банок и валюты (как на макете: 34 330 ₴)', () => {
    expect(totalUah(ACC)).toEqual({ sum: 3433000, count: 4 });
  });

  it('карты Monobank сверху, ручные счета ниже, банок нет; новый счёт добавляется', async () => {
    const db = await openDb('acc-' + Math.random());
    await db.putAccounts(ACC);
    await db.setMeta('lastSyncAt', T - 600);
    const root = document.createElement('div');
    document.body.appendChild(root);
    mountAccounts(root, { db, now: () => T });
    await until(() => !!root.querySelector('.acc-card'));

    expect([...root.querySelectorAll('.acc-card-name')].map((e) => e.textContent)).toEqual(['Чёрная карта', 'Белая карта', 'Чёрная карта (USD)']);
    expect(root.querySelector('.acc-card.is-main .acc-card-sum')!.textContent).toBe('24 380 ₴');
    expect([...root.querySelectorAll('.acc-row .op-name')].map((e) => e.textContent)).toEqual(['Наличные', 'ПриватБанк']);
    expect(root.textContent).not.toContain('Отпуск');
    expect(root.querySelector('.acc-total')!.textContent).toBe('34 330 ₴');
    expect(root.textContent).toContain('без валютных');

    root.querySelector<HTMLButtonElement>('#acc-add')!.click();
    await until(() => !root.querySelector<HTMLElement>('#acc-form')!.hidden);
    root.querySelector<HTMLInputElement>('#acc-name')!.value = 'Копилка дома';
    root.querySelector<HTMLInputElement>('#acc-balance')!.value = '2 000';
    root.querySelector<HTMLButtonElement>('#acc-save')!.click();
    await until(() => root.textContent!.includes('Копилка дома'));
    expect((await db.accounts()).find((a) => a.name === 'Копилка дома')?.balance).toBe(200000);
    root.remove();
    db.close();
  });
});
