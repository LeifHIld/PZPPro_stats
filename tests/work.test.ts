import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/data/db';
import { botLink, META_WORK_BOT, mountWork, normalizeBotName } from '../src/screens/work';

const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(cond: () => boolean) {
  for (let i = 0; i < 300 && !cond(); i++) await tick();
  expect(cond()).toBe(true);
}

describe('раздел «Работа» (R-23)', () => {
  it('понимает имя бота в разных видах', () => {
    expect(normalizeBotName('@payday_helper_bot')).toBe('payday_helper_bot');
    expect(normalizeBotName(' payday_helper_bot ')).toBe('payday_helper_bot');
    expect(normalizeBotName('https://t.me/PaydayBot?start=1')).toBe('PaydayBot');
    expect(normalizeBotName('t.me/payday_helper_bot')).toBe('payday_helper_bot');
    expect(normalizeBotName('Иван')).toBeNull();
    expect(normalizeBotName('@payday_helper')).toBeNull(); // имя бота кончается на «bot»
    expect(normalizeBotName('')).toBeNull();
    expect(botLink('payday_helper_bot')).toBe('https://t.me/payday_helper_bot');
  });

  it('первый раз — поле; сохранили — кнопка в Telegram; «изменить» — снова поле', async () => {
    const db = await openDb('work-' + Math.random());
    const root = document.createElement('div');
    document.body.appendChild(root);
    mountWork(root, { db });
    await until(() => !!root.querySelector('#work-name'));
    expect(root.querySelector('#work-cancel')).toBeNull();

    root.querySelector<HTMLInputElement>('#work-name')!.value = 'не бот';
    root.querySelector<HTMLButtonElement>('#work-save')!.click();
    await until(() => !root.querySelector<HTMLElement>('#work-error')!.hidden);

    root.querySelector<HTMLInputElement>('#work-name')!.value = 'https://t.me/payday_helper_bot';
    root.querySelector<HTMLButtonElement>('#work-save')!.click();
    await until(() => !!root.querySelector('.work-open'));
    expect(root.querySelector('.work-open')!.getAttribute('href')).toBe('https://t.me/payday_helper_bot');
    expect(await db.getMeta(META_WORK_BOT)).toBe('payday_helper_bot');

    root.querySelector<HTMLButtonElement>('#work-edit')!.click();
    await until(() => root.querySelector<HTMLInputElement>('#work-name')?.value === '@payday_helper_bot');
    root.querySelector<HTMLButtonElement>('#work-cancel')!.click();
    await until(() => !root.querySelector('#work-name'));
    root.remove();
    db.close();
  });
});
