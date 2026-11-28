// Шторка «Новая операция» (макет M-001 «Добавить трату», задача R-10).

import type { Db } from '../data/db';
import type { Account } from '../data/types';
import { category } from '../data/categories';
import { addManualAccount, addManualOperation, parseAmount } from '../data/manual';
import { esc, money } from '../ui/format';

// Категории в сетке шторки — как на макете: 8 частых трат
const GRID = ['food', 'cafe', 'transport', 'home', 'clothes', 'health', 'fun', 'other'];

interface Options {
  db: Db;
  onClose: (saved: boolean) => void;
  now?: () => number;
}

const pad = (n: number) => String(n).padStart(2, '0');
function toLocalInput(sec: number): string {
  const d = new Date(sec * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function mountAddSheet(host: HTMLElement, { db, onClose, now = () => Math.floor(Date.now() / 1000) }: Options): () => void {
  let kind: 'expense' | 'income' = 'expense';
  let categoryId = 'food';
  let accountId: string | null = null;
  let addingAccount = false;
  let accounts: Account[] = [];

  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="add-title">
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="sheet-head">
        <button class="btn-link" id="add-cancel" type="button">Отмена</button>
        <h1 id="add-title" class="sheet-title">Новая операция</h1>
        <span class="sheet-spacer"></span>
      </div>
      <div class="seg" role="radiogroup" aria-label="Тип операции">
        <button type="button" role="radio" data-kind="expense" aria-checked="true">Расход</button>
        <button type="button" role="radio" data-kind="income" aria-checked="false">Доход</button>
      </div>
      <label class="add-amount">
        <span class="add-label">Сумма</span>
        <span class="add-amount-row"><input id="add-amount" type="text" inputmode="decimal" placeholder="0" autocomplete="off"><span aria-hidden="true">₴</span></span>
      </label>
      <div class="add-block">
        <div class="add-label" id="add-acc-label">Счёт</div>
        <div class="chips" id="add-accounts" role="radiogroup" aria-labelledby="add-acc-label"></div>
        <div class="add-newacc" id="add-newacc" hidden>
          <input id="add-newacc-name" type="text" placeholder="Название, например «ПриватБанк»" autocomplete="off" aria-label="Название счёта">
          <input id="add-newacc-balance" type="text" inputmode="decimal" placeholder="Остаток, ₴" autocomplete="off" aria-label="Остаток на счёте">
          <button class="btn-small" id="add-newacc-save" type="button">Добавить</button>
        </div>
      </div>
      <div class="add-block" id="add-cat-block">
        <div class="add-label" id="add-cat-label">Категория</div>
        <div class="cat-grid" role="radiogroup" aria-labelledby="add-cat-label">
          ${GRID.map((id) => {
            const c = category(id);
            return `<button type="button" role="radio" class="cat" data-cat="${id}" aria-checked="${id === categoryId}">
              <span class="cat-ico" style="background:${c.tint};color:${c.color}" aria-hidden="true">${esc(c.name[0])}</span>${esc(c.name)}</button>`;
          }).join('')}
        </div>
      </div>
      <div class="add-fields">
        <label class="add-field"><span>Комментарий</span><input id="add-comment" type="text" placeholder="Например, «Кофе»" autocomplete="off"></label>
        <label class="add-field"><span>Дата</span><input id="add-time" type="datetime-local" value="${toLocalInput(now())}"></label>
      </div>
      <p class="ob-error" id="add-error" role="alert" hidden></p>
      <button class="btn-primary" id="add-save" type="button" disabled>Сохранить</button>
    </div>`;
  host.appendChild(wrap);
  document.body.classList.add('sheet-open');

  const $ = <T extends HTMLElement>(id: string) => wrap.querySelector<T>('#' + id)!;
  const amount = $<HTMLInputElement>('add-amount');
  const save = $<HTMLButtonElement>('add-save');
  const error = $<HTMLParagraphElement>('add-error');
  const accBox = $<HTMLDivElement>('add-accounts');

  const close = (saved: boolean) => {
    wrap.remove();
    document.body.classList.remove('sheet-open');
    onClose(saved);
  };

  const validate = () => {
    save.disabled = parseAmount(amount.value) === null || accountId === null;
  };

  const renderAccounts = () => {
    const manual = accounts.filter((a) => a.kind === 'manual');
    accBox.innerHTML =
      manual
        .map((a) => `<button type="button" role="radio" class="chip" data-acc="${esc(a.id)}" aria-checked="${a.id === accountId}">${esc(a.name)} · ${esc(money(a.balance))}</button>`)
        .join('') + `<button type="button" class="chip chip-add" id="add-newacc-open" aria-expanded="${addingAccount}">+ Счёт</button>`;
    accBox.querySelectorAll<HTMLButtonElement>('[data-acc]').forEach((b) =>
      b.addEventListener('click', () => {
        accountId = b.dataset.acc!;
        renderAccounts();
        validate();
      }),
    );
    $('add-newacc-open').addEventListener('click', () => {
      addingAccount = !addingAccount;
      $('add-newacc').hidden = !addingAccount;
      renderAccounts();
      if (addingAccount) $<HTMLInputElement>('add-newacc-name').focus();
    });
  };

  const load = async () => {
    accounts = await db.accounts();
    const manual = accounts.filter((a) => a.kind === 'manual');
    if (!accountId) accountId = manual.find((a) => a.id === 'cash')?.id ?? manual[0]?.id ?? null;
    renderAccounts();
    validate();
  };
  void load();

  wrap.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((b) =>
    b.addEventListener('click', () => {
      kind = b.dataset.kind as 'expense' | 'income';
      wrap.querySelectorAll('[data-kind]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      $('add-cat-block').hidden = kind === 'income';
    }),
  );
  wrap.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((b) =>
    b.addEventListener('click', () => {
      categoryId = b.dataset.cat!;
      wrap.querySelectorAll('[data-cat]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    }),
  );
  amount.addEventListener('input', () => {
    error.hidden = true;
    validate();
  });

  $('add-newacc-save').addEventListener('click', async () => {
    const name = $<HTMLInputElement>('add-newacc-name').value;
    const balText = $<HTMLInputElement>('add-newacc-balance').value.trim();
    const bal = balText ? parseAmount(balText) : 0;
    if (bal === null) {
      error.textContent = 'Остаток — число, например 5600 или 5600,50';
      error.hidden = false;
      return;
    }
    try {
      const acc = await addManualAccount(db, name, bal, now());
      accountId = acc.id;
      addingAccount = false;
      $('add-newacc').hidden = true;
      error.hidden = true;
      await load();
    } catch (e) {
      error.textContent = (e as Error).message;
      error.hidden = false;
    }
  });

  $('add-cancel').addEventListener('click', () => close(false));
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) close(false);
  });

  save.addEventListener('click', async () => {
    const value = parseAmount(amount.value);
    if (value === null || !accountId) return;
    const timeText = $<HTMLInputElement>('add-time').value;
    const time = timeText ? Math.floor(new Date(timeText).getTime() / 1000) : now();
    save.disabled = true;
    try {
      await addManualOperation(
        db,
        {
          accountId,
          kind,
          amount: value,
          categoryId,
          categoryName: category(categoryId).name,
          comment: $<HTMLInputElement>('add-comment').value,
          time: Number.isFinite(time) ? time : now(),
        },
        now(),
      );
      close(true);
    } catch (e) {
      error.textContent = (e as Error).message;
      error.hidden = false;
      save.disabled = false;
    }
  });

  setTimeout(() => amount.focus(), 50);
  return () => {
    if (wrap.isConnected) close(false);
  };
}


