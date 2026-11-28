// R-20: сквозная проверка пунктов «Готово, когда» плана 001 (v3) — от подключения до экспорта.
// То, что можно проверить только на iPhone (установка на экран, тёмный режим системы),
// проверено вручную: R-03 (27.11) и R-19.
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/data/db';
import { syncRecent } from '../src/mono/sync';
import { addManualOperation } from '../src/data/manual';
import { changeCategory } from '../src/data/rules';
import { analyzeMonth } from '../src/data/analytics';
import { budgetSummary, monthInfo } from '../src/data/budget';
import { totals, totalBalance } from '../src/data/overview';
import { goalViews } from '../src/screens/goals';
import { makeBackup, parseBackup, restoreBackup } from '../src/data/backup';
import { mountHome, _settle } from '../src/screens/home';
import { META_MODE, META_TOKEN } from '../src/screens/onboarding';

const T = Math.floor(new Date(2026, 10, 28, 12).getTime() / 1000);
const TOKEN = 'uAcceptanceToken000000xyz';

const CLIENT_INFO = {
  accounts: [{ id: 'black', balance: 5438000, creditLimit: 3000000, type: 'black', currencyCode: 980, maskedPan: ['537541******4821'] }],
  jars: [{ id: 'jar1', title: 'Отпуск в Карпатах', balance: 1840000, goal: 3000000, currencyCode: 980 }],
};
const STATEMENT = [
  { id: 's1', time: T - 3600, description: 'Сільпо', mcc: 5411, amount: -124800, currencyCode: 980 },
  { id: 's2', time: T - 7200, description: 'Uklon', mcc: 4121, amount: -18600, currencyCode: 980 },
  { id: 's3', time: T - 86400 * 3, description: 'На банку «Отпуск в Карпатах»', mcc: 4829, amount: -200000, currencyCode: 980 },
  { id: 's4', time: T - 86400 * 3, description: 'Округлення', mcc: 4829, amount: -5200, currencyCode: 980 },
  { id: 's5', time: T - 86400 * 4, description: 'Сільпо', mcc: 5411, amount: -83000, currencyCode: 980 },
];
const fetchFn = vi.fn(async (url: string) => (url.endsWith('/client-info') ? Response.json(CLIENT_INFO) : Response.json(STATEMENT)));

describe('план 001 — «Готово, когда»', () => {
  it('все пункты подряд', async () => {
    const db = await openDb('acc-' + Math.random());
    await db.setMeta(META_TOKEN, TOKEN);
    await db.setMeta(META_MODE, 'mono');
    await db.putAccounts([{ id: 'cash', kind: 'manual', name: 'Наличные', balance: 120000, currency: 980, updatedAt: T }]);

    // «После ввода токена и «Обновить» видны операции Monobank за последний месяц с категориями»
    await syncRecent({ db, token: TOKEN, fetchFn: fetchFn as never, now: () => T, sleep: async () => {} });
    const ops = await db.operationsBetween(T - 31 * 86400, T);
    expect(ops).toHaveLength(5);
    expect(ops.every((o) => !!o.categoryId)).toBe(true);
    expect((await db.getOperation('s1'))?.categoryId).toBe('food');

    // «Пополнения банок и округления не среди трат, не уменьшают бюджет, но видны в «Накоплениях»»
    await db.putBudget({ categoryId: 'food', limit: 1000000 });
    const { start } = monthInfo(T);
    let month = await db.operationsBetween(start, T);
    const tt = totals(month, start, T);
    expect(tt.expense).toBe(124800 + 18600 + 83000);
    expect(tt.savings).toBe(205200);
    expect(budgetSummary(await db.budgets(), month, T).spent).toBe(124800 + 83000);

    // «Можно добавить трату наличными — она в «Наличных» и в аналитике»
    await addManualOperation(db, { accountId: 'cash', kind: 'expense', amount: 9500, categoryId: 'cafe', categoryName: 'Кафе', comment: 'Кофе', time: T - 60 }, T);
    expect((await db.accounts()).find((a) => a.id === 'cash')?.balance).toBe(110500);
    month = await db.operationsBetween(start, T);
    expect(analyzeMonth(month, T, 0).rows.find((r) => r.id === 'cafe')?.spent).toBe(9500);

    // «Можно поменять категорию — аналитика пересчитывается; с галочкой следующая покупка там же — сразу в новой»
    await changeCategory(db, 's1', 'home', true, T);
    month = await db.operationsBetween(start, T);
    const a = analyzeMonth(month, T, 0);
    expect(a.rows.find((r) => r.id === 'home')?.spent).toBe(124800 + 83000);
    expect(a.rows.find((r) => r.id === 'food')).toBeUndefined();
    const next = [{ id: 's6', time: T + 30, description: 'Сільпо', mcc: 5411, amount: -5000, currencyCode: 980 }];
    const f2 = vi.fn(async (url: string) => (url.endsWith('/client-info') ? Response.json({ ...CLIENT_INFO, accounts: [{ ...CLIENT_INFO.accounts[0], balance: 5433000 }] }) : Response.json(next)));
    await syncRecent({ db, token: TOKEN, fetchFn: f2 as never, now: () => T + 120, sleep: async () => {} });
    expect((await db.getOperation('s6'))?.categoryId).toBe('home');

    // «На Главной видны баланс, доходы/расходы/накопления, последние операции и бюджеты»
    expect(totalBalance(await db.accounts())).toBe(2433000 + 110500);
    const root = document.createElement('div');
    document.body.appendChild(root);
    const stop = mountHome(root, { db, now: () => T + 120, fetchFn: f2 as never, sleep: async () => {} });
    for (let i = 0; i < 300 && !root.querySelector('.tiles'); i++) await new Promise((r) => setTimeout(r, 0));
    expect(root.querySelector('.bal-sum')!.textContent).toBe('25 435 ₴');
    expect([...root.querySelectorAll('.tile-label')].map((e) => e.textContent)).toEqual(['Доходы', 'Расходы', 'Накопления']);
    expect(root.querySelectorAll('.ops .op').length).toBeGreaterThan(0);
    expect(root.textContent).not.toContain('На банку'); // переводы не среди последних трат
    expect(root.textContent).toContain('Бюджет на ноябрь');
    stop();
    root.remove();
    await _settle();

    // «В Целях видны банки Monobank с прогрессом»
    const g = goalViews(await db.accounts(), await db.operationsBetween(start, T), start);
    expect(g.goals[0]).toMatchObject({ pct: 61, left: 1160000, month: 200000 });

    // «Экспорт сохраняет файл, импорт его восстанавливает» (без токена)
    const file = JSON.stringify(await makeBackup(db, T));
    expect(file).not.toContain(TOKEN);
    const other = await openDb('acc-new-' + Math.random());
    await restoreBackup(other, parseBackup(file));
    expect((await other.allOperations()).length).toBe((await db.allOperations()).length);
    expect((await other.getOperation('s1'))?.categoryId).toBe('home');
    expect(await other.rules()).toHaveLength(1);
    other.close();
    db.close();
  });
});
