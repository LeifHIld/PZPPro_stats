// Шторка операции со сменой категории (макет M-001 «Операция: смена категории», задача R-12).

import type { Db } from '../data/db';
import type { Operation } from '../data/types';
import { CATEGORIES, category } from '../data/categories';
import { changeCategory } from '../data/rules';
import { esc, money, when } from '../ui/format';

interface Options {
  db: Db;
  opId: string;
  onClose: (changed: boolean) => void;
  now?: () => number;
}

const CHECK = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5847E0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

/** Какие категории предлагать: для прихода — доходы и накопления, для траты — траты и накопления. */
export function choices(op: Operation): string[] {
  const kinds = op.amount > 0 ? ['income', 'savings'] : ['expense', 'savings'];
  return CATEGORIES.filter((c) => kinds.includes(c.kind)).map((c) => c.id);
}

export function mountOperationSheet(host: HTMLElement, { db, opId, onClose, now = () => Math.floor(Date.now() / 1000) }: Options): () => void {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  host.appendChild(wrap);
  document.body.classList.add('sheet-open');
  let closed = false;

  const close = (changed: boolean) => {
    if (closed) return;
    closed = true;
    wrap.remove();
    document.body.classList.remove('sheet-open');
    onClose(changed);
  };
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) close(false);
  });

  void (async () => {
    const [op, accounts, rules] = await Promise.all([db.getOperation(opId), db.accounts(), db.rules()]);
    if (!op) return close(false);
    const was = op.categoryId ?? 'other';
    let selected = was;
    let always = op.source === 'mono'; // для своих ручных записей правило магазина не нужно
    const acc = accounts.find((a) => a.id === op.accountId);
    const rule = rules.find((r) => r.merchantKey === op.merchantKey);
    const c0 = category(was);
    const shopName = op.description;

    wrap.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="op-title">
        <div class="sheet-grab" aria-hidden="true"></div>
        <div class="sheet-head"><span></span><span></span><button class="btn-link op-done" id="op-done" type="button">Готово</button></div>
        <div class="op-hero">
          <span class="op-hero-ava" style="background:${c0.tint};color:${c0.color}" aria-hidden="true">${esc((shopName.trim()[0] ?? '•').toUpperCase())}</span>
          <h1 id="op-title" class="op-hero-name">${esc(shopName)}</h1>
          <div class="op-hero-sum">${esc((op.amount > 0 ? '+' : '') + money(op.amount))}</div>
        </div>
        <div class="add-fields">
          <div class="add-field"><span>Счёт</span><span class="op-val">${esc(acc ? acc.name + (acc.maskedPan ? ' ' + acc.maskedPan : '') : '—')}</span></div>
          <div class="add-field"><span>Когда</span><span class="op-val">${esc(when(op.time, now()))}</span></div>
          ${op.comment ? `<div class="add-field"><span>Комментарий</span><span class="op-val">${esc(op.comment)}</span></div>` : ''}
        </div>
        <div class="add-block">
          <div class="op-cat-head"><span class="add-label" id="op-cat-label">Категория</span><span class="op-was">${
            op.categoryManual ? 'выбрана вручную' : rule ? 'по правилу «всегда»' : 'определена автоматически'
          }</span></div>
          <div class="op-cats" role="radiogroup" aria-labelledby="op-cat-label">
            ${choices(op)
              .map((id) => {
                const c = category(id);
                return `<button type="button" role="radio" class="op-cat" data-cat="${id}" aria-checked="${id === selected}">
                  <span class="cat-ico" style="background:${c.tint};color:${c.color}" aria-hidden="true">${esc(c.name[0])}</span>
                  <span class="op-cat-name">${esc(c.name)}</span><span class="op-cat-check">${CHECK}</span></button>`;
              })
              .join('')}
          </div>
        </div>
        <label class="op-always">
          <input id="op-always" type="checkbox"${always ? ' checked' : ''}>
          <span id="op-always-text"></span>
        </label>
        <p class="op-note" id="op-note" role="status" hidden>Категория изменится, аналитика и бюджет пересчитаются.</p>
        <p class="ob-error" id="op-error" role="alert" hidden></p>
        <a class="btn-link op-rules-link" id="op-rules" href="#/categories">Все правила и категории</a>
      </div>`;
    wrap.querySelector('#op-rules')!.addEventListener('click', () => close(false));

    const text = wrap.querySelector<HTMLSpanElement>('#op-always-text')!;
    const note = wrap.querySelector<HTMLParagraphElement>('#op-note')!;
    const box = wrap.querySelector<HTMLInputElement>('#op-always')!;
    const refresh = () => {
      text.textContent = `Всегда относить «${shopName}» к «${category(selected).name}»`;
      note.hidden = selected === was;
      wrap.querySelectorAll('[data-cat]').forEach((b) => b.setAttribute('aria-checked', String((b as HTMLElement).dataset.cat === selected)));
    };
    refresh();

    wrap.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        selected = b.dataset.cat!;
        refresh();
      }),
    );
    box.addEventListener('change', () => {
      always = box.checked;
    });
    wrap.querySelector('#op-done')!.addEventListener('click', async () => {
      const ruleChanged = always && (!rule || rule.categoryId !== selected);
      if (selected === was && !ruleChanged) return close(false);
      try {
        await changeCategory(db, op.id, selected, always, now());
        close(true);
      } catch (e) {
        const err = wrap.querySelector<HTMLParagraphElement>('#op-error')!;
        err.textContent = (e as Error).message;
        err.hidden = false;
      }
    });
  })();

  return () => close(false);
}
