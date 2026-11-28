import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/data/db';
import { backupFileName, makeBackup, parseBackup, restoreBackup } from '../src/data/backup';
import { maskToken, mountSettings } from '../src/screens/settings';

const T = Math.floor(new Date(2026, 10, 28, 12).getTime() / 1000);
const TOKEN = 'uSecretToken1234567890xyz';

async function filled(name = 'bk-' + Math.random()) {
  const db = await openDb(name);
  await db.putAccounts([
    { id: 'black', kind: 'mono-card', name: 'Чёрная карта', balance: 2438000, currency: 980, updatedAt: T },
    { id: 'cash', kind: 'manual', name: 'Наличные', balance: 120000, currency: 980, updatedAt: T },
  ]);
  await db.putOperations([
    { id: 'a', accountId: 'black', time: T - 3600, amount: -124800, description: 'Сільпо', merchantKey: 'сільпо', categoryId: 'home', categoryManual: true, source: 'mono' },
    { id: 'm-1', accountId: 'cash', time: T - 90000, amount: -9500, description: 'Кофе', merchantKey: 'кофе', categoryId: 'cafe', categoryManual: true, comment: 'Кофе', source: 'manual' },
  ]);
  await db.putRule({ merchantKey: 'сільпо', categoryId: 'home', at: T });
  await db.putBudget({ categoryId: 'food', limit: 1000000 });
  await db.setMeta('monoToken', TOKEN);
  await db.setMeta('mode', 'mono');
  await db.setMeta('lastSyncAt', T - 600);
  await db.setMeta('monoCallStmtAt', T - 600);
  return db;
}

describe('экспорт и импорт (R-18)', () => {
  it('в файле всё, кроме токена', async () => {
    const db = await filled();
    const b = await makeBackup(db, T);
    const text = JSON.stringify(b);
    expect(text).not.toContain(TOKEN);
    expect(b.data.operations).toHaveLength(2);
    expect(b.data.rules).toHaveLength(1);
    expect(b.data.meta.map(([k]) => k).sort()).toEqual(['lastSyncAt', 'mode']);
    expect(backupFileName(T)).toBe('stats-2026-11-28.json');
    db.close();
  });

  it('импорт на чистый телефон восстанавливает всё; токена нет — его вставляют заново', async () => {
    const src = await filled();
    const text = JSON.stringify(await makeBackup(src, T));
    src.close();

    const dst = await openDb('bk-new-' + Math.random());
    await restoreBackup(dst, parseBackup(text));
    expect((await dst.allOperations()).map((o) => o.id).sort()).toEqual(['a', 'm-1']);
    expect((await dst.getOperation('a'))?.categoryId).toBe('home');
    expect((await dst.accounts()).find((a) => a.id === 'cash')?.balance).toBe(120000);
    expect(await dst.budgets()).toEqual([{ categoryId: 'food', limit: 1000000 }]);
    expect(await dst.getMeta('mode')).toBe('mono');
    expect(await dst.getMeta('monoToken')).toBeUndefined();
    dst.close();
  });

  it('импорт на этом же телефоне заменяет данные, но токен остаётся', async () => {
    const db = await filled();
    const text = JSON.stringify(await makeBackup(db, T));
    await db.putOperations([{ id: 'extra', accountId: 'cash', time: T, amount: -1, description: 'x', merchantKey: 'x', source: 'manual' }]);
    await restoreBackup(db, parseBackup(text));
    expect((await db.allOperations()).map((o) => o.id).sort()).toEqual(['a', 'm-1']); // лишняя ушла
    expect(await db.getMeta('monoToken')).toBe(TOKEN);
    db.close();
  });

  it('чужой или битый файл — понятная ошибка', () => {
    expect(() => parseBackup('не json')).toThrow('не файл экспорта Stats');
    expect(() => parseBackup('{"app":"other"}')).toThrow('не файл экспорта Stats');
    expect(() => parseBackup('{"app":"stats","version":99,"data":{}}')).toThrow('более новой версией');
    expect(() => parseBackup('{"app":"stats","version":1,"data":{"operations":[]}}')).toThrow('повреждён');
  });
});

describe('настройки', () => {
  it('токен показывается замаскированным', () => {
    expect(maskToken(TOKEN)).toBe('uSec••••••••xyz');
  });

  it('экспорт отдаёт файл; замена токена проверяет его в Monobank; отключение удаляет токен', async () => {
    const db = await filled();
    const root = document.createElement('div');
    document.body.appendChild(root);
    const share = vi.fn(async () => 'shared' as const);
    const fetchFn = vi.fn(async () => Response.json({ accounts: [{ id: 'black', balance: 100, creditLimit: 0, type: 'black', currencyCode: 980, maskedPan: [] }], jars: [] }));
    mountSettings(root, { db, now: () => T, share, fetchFn: fetchFn as never, confirmFn: () => true });
    const until = async (cond: () => boolean) => {
      for (let i = 0; i < 300 && !cond(); i++) await new Promise((r) => setTimeout(r, 0));
      expect(cond()).toBe(true);
    };
    await until(() => !!root.querySelector('#set-export'));
    expect(root.textContent).toContain('uSec••••••••xyz');
    expect(root.textContent).not.toContain(TOKEN);

    root.querySelector<HTMLButtonElement>('#set-export')!.click();
    await until(() => share.mock.calls.length === 1);
    const [name, text] = share.mock.calls[0] as unknown as [string, string];
    expect(name).toBe('stats-2026-11-28.json');
    expect(text).not.toContain(TOKEN);
    await until(() => root.textContent!.includes('последний сегодня'));

    root.querySelector<HTMLButtonElement>('#set-token-open')!.click();
    await until(() => !!root.querySelector('#set-token'));
    root.querySelector<HTMLInputElement>('#set-token')!.value = 'uNewToken0000000000abc';
    root.querySelector<HTMLButtonElement>('#set-token-save')!.click();
    await until(() => root.textContent!.includes('Токен заменён'));
    expect(await db.getMeta('monoToken')).toBe('uNewToken0000000000abc');

    root.querySelector<HTMLButtonElement>('#set-disconnect')!.click();
    await until(() => root.textContent!.includes('Monobank отключён'));
    expect(await db.getMeta('monoToken')).toBeUndefined();
    expect(await db.getMeta('mode')).toBe('manual');
    expect((await db.allOperations()).length).toBe(2); // данные остались
    root.remove();
    db.close();
  });
});
