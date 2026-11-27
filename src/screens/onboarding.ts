// Первый запуск: подключение Monobank по токену или ручной режим (макет M-001 «Пусто: первый запуск»).

import type { Db } from '../data/db';
import type { Account } from '../data/types';
import { accountsFromClientInfo, fetchClientInfo, MonoError } from '../mono/client';
import { META_CALL_INFO } from '../mono/sync';
import { esc, money } from '../ui/format';

export const META_TOKEN = 'monoToken';
export const META_MODE = 'mode'; // 'mono' | 'manual'
export const META_HISTORY = 'historyMonths';

const CASH: Account = { id: 'cash', kind: 'manual', name: 'Наличные', balance: 0, currency: 980, updatedAt: 0 };

interface Options {
  db: Db;
  onDone: () => void;
  fetchFn?: typeof fetch;
  now?: () => number;
}

const LOGO = `<div class="ob-logo" aria-hidden="true"><span></span><span></span><span></span></div>`;

/** Счёт «Наличные» есть всегда — создаём, если его ещё нет. */
async function ensureCash(db: Db, now: number): Promise<void> {
  const list = await db.accounts();
  if (!list.some((a) => a.id === CASH.id)) await db.putAccounts([{ ...CASH, updatedAt: now }]);
}

export function mountOnboarding(root: HTMLElement, { db, onDone, fetchFn = fetch, now = () => Math.floor(Date.now() / 1000) }: Options): void {
  let months = 6;

  root.innerHTML = `
    <div class="ob">
      ${LOGO}
      <div class="ob-head">
        <h1 class="ob-title">Подключим Monobank</h1>
        <p class="ob-text">Траты будут подтягиваться сами. Нужен личный токен — он даёт только чтение выписки.</p>
      </div>
      <ol class="ob-steps">
        <li><span>1</span><span>Откройте <a href="https://api.monobank.ua/" target="_blank" rel="noopener">api.monobank.ua</a> и войдите по QR-коду из приложения Monobank</span></li>
        <li><span>2</span><span>Скопируйте токен</span></li>
        <li><span>3</span><span>Вставьте его сюда</span></li>
      </ol>
      <label class="ob-field">
        <span class="ob-label">Токен Monobank</span>
        <input id="ob-token" type="text" placeholder="Вставьте токен" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="text">
      </label>
      <div class="ob-field">
        <span class="ob-label" id="ob-period-label">Загрузить историю за</span>
        <div class="seg" role="radiogroup" aria-labelledby="ob-period-label">
          <button type="button" role="radio" data-months="1" aria-checked="false">1 месяц</button>
          <button type="button" role="radio" data-months="3" aria-checked="false">3 месяца</button>
          <button type="button" role="radio" data-months="6" aria-checked="true">6 месяцев</button>
        </div>
        <span class="ob-hint" id="ob-period-hint"></span>
      </div>
      <p class="ob-error" id="ob-error" role="alert" hidden></p>
      <div class="ob-actions">
        <button class="btn-primary" id="ob-connect" type="button" disabled>Подключить</button>
        <button class="btn-link" id="ob-skip" type="button">Пропустить — буду вносить траты вручную</button>
        <p class="ob-privacy">Токен хранится только на этом iPhone и уходит только в Monobank.</p>
      </div>
    </div>`;

  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const input = $<HTMLInputElement>('ob-token');
  const connect = $<HTMLButtonElement>('ob-connect');
  const skip = $<HTMLButtonElement>('ob-skip');
  const error = $<HTMLParagraphElement>('ob-error');
  const hint = $<HTMLSpanElement>('ob-period-hint');
  const radios = [...root.querySelectorAll<HTMLButtonElement>('[data-months]')];

  const showHint = () => {
    hint.textContent =
      months === 1
        ? 'Загрузится за минуту.'
        : `${months} ${plural(months, 'месяц', 'месяца', 'месяцев')} грузятся около ${months} ${plural(months, 'минуты', 'минут', 'минут')} — Monobank отдаёт по месяцу в минуту.`;
  };
  showHint();

  radios.forEach((r) =>
    r.addEventListener('click', () => {
      months = Number(r.dataset.months);
      radios.forEach((x) => x.setAttribute('aria-checked', String(x === r)));
      showHint();
    }),
  );

  input.addEventListener('input', () => {
    connect.disabled = input.value.trim().length === 0;
    error.hidden = true;
  });

  connect.addEventListener('click', async () => {
    const token = input.value.trim();
    if (!token) return;
    connect.disabled = true;
    skip.disabled = true;
    connect.textContent = 'Проверяем…';
    error.hidden = true;
    try {
      const info = await fetchClientInfo(token, fetchFn);
      const t = now();
      await db.setMeta(META_CALL_INFO, t); // этот запрос тоже считается в лимит «раз в минуту»
      const accounts = accountsFromClientInfo(info, t);
      await db.putAccounts(accounts);
      await ensureCash(db, t);
      await db.setMeta(META_TOKEN, token);
      await db.setMeta(META_HISTORY, months);
      await db.setMeta(META_MODE, 'mono');
      showConnected(accounts);
    } catch (e) {
      error.textContent = e instanceof MonoError ? e.message : 'Что-то пошло не так. Попробуйте ещё раз.';
      error.hidden = false;
      connect.textContent = 'Подключить';
      connect.disabled = false;
      skip.disabled = false;
    }
  });

  skip.addEventListener('click', async () => {
    await ensureCash(db, now());
    await db.setMeta(META_MODE, 'manual');
    onDone();
  });

  function showConnected(accounts: Account[]): void {
    const cards = accounts.filter((a) => a.kind === 'mono-card');
    const jars = accounts.filter((a) => a.kind === 'mono-jar');
    const row = (a: Account) =>
      `<li><span>${esc(a.name)}${a.maskedPan ? ` <span class="ob-muted">${esc(a.maskedPan)}</span>` : ''}</span><b>${esc(money(a.balance, a.currency))}</b></li>`;
    root.innerHTML = `
      <div class="ob">
        ${LOGO}
        <div class="ob-head">
          <h1 class="ob-title">Monobank подключён</h1>
          <p class="ob-text">Нашли ${cards.length} ${plural(cards.length, 'карту', 'карты', 'карт')} и ${jars.length} ${plural(jars.length, 'банку', 'банки', 'банок')}.</p>
        </div>
        ${cards.length ? `<section class="ob-list"><h2>Карты</h2><ul>${cards.map(row).join('')}</ul></section>` : ''}
        ${jars.length ? `<section class="ob-list"><h2>Банки</h2><ul>${jars.map(row).join('')}</ul></section>` : ''}
        <div class="ob-actions">
          <button class="btn-primary" id="ob-done" type="button">Готово</button>
          <p class="ob-privacy">Историю трат за ${months} ${plural(months, 'месяц', 'месяца', 'месяцев')} загрузим на следующем шаге.</p>
        </div>
      </div>`;
    root.querySelector<HTMLButtonElement>('#ob-done')!.addEventListener('click', onDone);
  }
}

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
