// Вкладка «Счета» (макет M-001 «Счета», задача R-15): карты Monobank и счета, которые ведутся вручную.
// Банки Monobank — во вкладке «Цели», здесь их нет.

import type { Db } from '../data/db';
import type { Account } from '../data/types';
import { addManualAccount, parseAmount } from '../data/manual';
import { META_LAST_SYNC } from '../mono/sync';
import { esc, money, updatedAt } from '../ui/format';

interface Options {
  db: Db;
  now?: () => number;
}

const CASH_ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="11" rx="2"/><circle cx="12" cy="12.5" r="2.5"/></svg>`;
const CARD_ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/></svg>`;
const PLUS = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/** Итог по счетам в гривнах (валютные карты и банки не входят). */
export function totalUah(accounts: Account[]): { sum: number; count: number } {
  const list = accounts.filter((a) => a.kind !== 'mono-jar' && a.currency === 980);
  return { sum: list.reduce((s, a) => s + a.balance, 0), count: list.length };
}

export function mountAccounts(root: HTMLElement, { db, now = () => Math.floor(Date.now() / 1000) }: Options): () => void {
  let active = true;
  let adding = false;

  const render = async () => {
    const t = now();
    const [accounts, lastSync, ops] = await Promise.all([db.accounts(), db.getMeta<number>(META_LAST_SYNC), db.allOperations()]);
    if (!active) return;
    // Гривневые карты первыми, главная (с большим остатком) сверху; «Наличные» первыми среди ручных
    const cards = accounts
      .filter((a) => a.kind === 'mono-card')
      .sort((a, b) => Number(b.currency === 980) - Number(a.currency === 980) || b.balance - a.balance);
    const manual = accounts
      .filter((a) => a.kind === 'manual')
      .sort((a, b) => Number(b.id === 'cash') - Number(a.id === 'cash') || a.name.localeCompare(b.name, 'ru'));
    const { sum, count } = totalUah(accounts);
    const foreign = accounts.filter((a) => a.kind !== 'mono-jar' && a.currency !== 980).length;

    const lastOp = new Map<string, number>();
    for (const o of ops) if (o.source === 'manual' && (lastOp.get(o.accountId) ?? 0) < o.time) lastOp.set(o.accountId, o.time);

    const card = (a: Account, i: number) => `
      <div class="acc-card${i === 0 ? ' is-main' : ''}">
        <div class="acc-card-top"><span class="acc-card-name">${esc(a.name)}</span><span class="acc-card-pan">${esc(a.maskedPan ?? '')}</span></div>
        <div class="acc-card-sum">${esc(money(a.balance, a.currency))}</div>
      </div>`;
    const row = (a: Account) => {
      const last = lastOp.get(a.id);
      const meta = last ? `последняя операция ${updatedAt(last, t).replace(/ в \d\d:\d\d$/, '')}` : 'операций пока нет';
      const cash = a.id === 'cash';
      return `<li class="acc-row">
        <span class="acc-ico${cash ? ' is-cash' : ''}">${cash ? CASH_ICON : CARD_ICON}</span>
        <span class="op-main"><span class="op-name">${esc(a.name)}</span><span class="op-meta">${esc(meta)}</span></span>
        <span class="op-sum">${esc(money(a.balance, a.currency))}</span>
      </li>`;
    };

    root.innerHTML = `
      <div class="acc-head">
        <h1 class="screen-title">Счета</h1>
        <p class="screen-note">Всего на ${count} ${plural(count, 'счёте', 'счетах', 'счетах')}: <b class="acc-total">${esc(money(sum))}</b>${foreign ? ` <span class="acc-muted">(без валютных)</span>` : ''}</p>
      </div>
      ${
        cards.length
          ? `<div class="acc-section"><h2 class="acc-h2">Monobank</h2>${lastSync ? `<span class="acc-muted">обновлено ${esc(updatedAt(lastSync, t))}</span>` : ''}</div>
             <div class="acc-cards">${cards.map(card).join('')}</div>`
          : ''
      }
      <div class="acc-section"><h2 class="acc-h2">Веду вручную</h2></div>
      ${manual.length ? `<ul class="acc-list">${manual.map(row).join('')}</ul>` : `<p class="empty">Ручных счетов пока нет.</p>`}
      <button class="acc-add" id="acc-add" type="button" aria-expanded="${adding}">${PLUS}Добавить счёт</button>
      <div class="acc-form" id="acc-form"${adding ? '' : ' hidden'}>
        <label class="add-field-col"><span class="add-label">Название</span><input id="acc-name" type="text" placeholder="Например, «ПриватБанк»" autocomplete="off"></label>
        <label class="add-field-col"><span class="add-label">Остаток сейчас, ₴</span><input id="acc-balance" type="text" inputmode="decimal" placeholder="0" autocomplete="off"></label>
        <p class="ob-error" id="acc-error" role="alert" hidden></p>
        <button class="btn-primary" id="acc-save" type="button">Добавить</button>
      </div>`;

    root.querySelector('#acc-add')!.addEventListener('click', () => {
      adding = !adding;
      void render().then(() => adding && root.querySelector<HTMLInputElement>('#acc-name')?.focus());
    });
    root.querySelector('#acc-save')?.addEventListener('click', async () => {
      const name = root.querySelector<HTMLInputElement>('#acc-name')!.value;
      const balText = root.querySelector<HTMLInputElement>('#acc-balance')!.value.trim();
      const err = root.querySelector<HTMLParagraphElement>('#acc-error')!;
      const bal = balText ? parseAmount(balText) : 0;
      if (bal === null) {
        err.textContent = 'Остаток — число, например 5600 или 5600,50';
        err.hidden = false;
        return;
      }
      try {
        await addManualAccount(db, name, bal, now());
        adding = false;
        await render();
      } catch (e) {
        err.textContent = (e as Error).message;
        err.hidden = false;
      }
    });
  };

  void render();
  return () => {
    active = false;
  };
}
