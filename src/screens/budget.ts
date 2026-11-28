// Экран «Бюджет на месяц» (макет M-002 «Бюджет», задача R-13).

import type { Db } from '../data/db';
import { category } from '../data/categories';
import { budgetSummary, monthInfo } from '../data/budget';
import { parseAmount } from '../data/manual';
import { esc, money } from '../ui/format';

interface Options {
  db: Db;
  now?: () => number;
}

const MONTHS_PREP = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

const daysWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'день' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'дня' : 'дней');
/** 300000 → «3 000» для поля ввода. */
const plain = (kop: number) => String(Math.round(kop / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export function mountBudget(root: HTMLElement, { db, now = () => Math.floor(Date.now() / 1000) }: Options): () => void {
  let active = true;
  let editing: string | null = null;

  const render = async () => {
    const t = now();
    const { start } = monthInfo(t);
    const [budgets, ops] = await Promise.all([db.budgets(), db.operationsBetween(start, t + 60)]);
    if (!active) return;
    const s = budgetSummary(budgets, ops, t);
    const month = new Date(t * 1000).getMonth();

    const editor = (categoryId: string, current: number | null) => `
      <div class="bud-edit">
        <label class="bud-edit-row"><span>Лимит в месяц</span>
          <span class="bud-input"><input id="bud-input" type="text" inputmode="decimal" value="${current ? plain(current) : ''}" placeholder="0" autocomplete="off" aria-label="Лимит в месяц для ${esc(category(categoryId).name)}">₴</span></label>
        <p class="ob-error" id="bud-error" role="alert" hidden></p>
        <div class="bud-edit-btns">
          ${current ? `<button class="bud-remove" id="bud-remove" type="button">Убрать лимит</button>` : `<button class="bud-cancel" id="bud-cancel" type="button">Отмена</button>`}
          <button class="bud-save" id="bud-save" type="button" data-cat="${categoryId}">Сохранить</button>
        </div>
      </div>`;

    const row = (r: (typeof s.rows)[number]) => {
      const c = category(r.categoryId);
      const open = editing === r.categoryId;
      return `<li class="bud-row">
        <button type="button" class="bud-head" data-edit="${r.categoryId}" aria-expanded="${open}">
          <span class="cat-ico" style="background:${c.tint};color:${c.color}" aria-hidden="true">${esc(c.name[0])}</span>
          <span class="bud-name">${esc(c.name)}</span>
          <span class="bud-sum${r.warn ? ' is-warn' : ''}">${esc(money(r.spent).replace(/ ₴$/, ''))} / ${esc(money(r.limit))}</span>
        </button>
        <div class="bar bar-thin"><div style="width:${Math.min(100, r.pct)}%;background:${r.warn ? 'var(--warn)' : c.color}"></div></div>
        ${open ? editor(r.categoryId, r.limit) : ''}
      </li>`;
    };
    const freeRow = (f: (typeof s.free)[number]) => {
      const c = category(f.categoryId);
      const open = editing === f.categoryId;
      return `<li class="bud-row">
        <div class="bud-free">
          <span class="cat-ico" style="background:${c.tint};color:${c.color}" aria-hidden="true">${esc(c.name[0])}</span>
          <span class="op-main"><span class="bud-name">${esc(c.name)}</span><span class="op-meta">${esc(money(f.spent))} за ${MONTHS_PREP[month]}</span></span>
          ${open ? '' : `<button type="button" class="bud-add" data-edit="${f.categoryId}">+ Лимит</button>`}
        </div>
        ${open ? editor(f.categoryId, null) : ''}
      </li>`;
    };

    const day = new Date(t * 1000).getDate();
    root.innerHTML = `
      <a class="back-link" href="#/home"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Главная</a>
      <h1 class="screen-title">Бюджет на ${MONTHS_PREP[month]}</h1>
      ${
        s.rows.length
          ? `<section class="card bud-total">
              <div class="bud-total-top"><span class="acc-muted">Потрачено по лимитам</span><span class="acc-muted">${
                s.left >= 0 ? `осталось <b class="acc-total">${esc(money(s.left))}</b>` : `<b class="is-warn">перерасход ${esc(money(-s.left))}</b>`
              }</span></div>
              <div class="bud-big">${esc(money(s.spent))} <span>из ${esc(money(s.limit))}</span></div>
              <div class="bar"><div style="width:${Math.min(100, s.limit ? Math.round((s.spent / s.limit) * 100) : 0)}%;background:${s.spent / s.limit >= 0.9 ? 'var(--warn)' : 'var(--accent)'}"></div></div>
              <div class="op-meta">${
                s.left > 0
                  ? `До конца месяца ${s.daysLeft} ${daysWord(s.daysLeft)} — в среднем можно тратить ${esc(money(s.perDay))} в день.`
                  : `Лимиты на ${MONTHS_PREP[month]} исчерпаны (сегодня ${day} ${MONTHS_GEN[month]}).`
              }</div>
            </section>`
          : `<p class="empty">Лимитов пока нет. Нажмите «+ Лимит» у категории — и полоска покажет, сколько уже потрачено.</p>`
      }
      ${s.rows.length ? `<h2 class="acc-h2 cat-h2">С лимитом</h2><ul class="acc-list">${s.rows.map(row).join('')}</ul>` : ''}
      ${s.free.length ? `<h2 class="acc-h2 cat-h2">Без лимита</h2><ul class="acc-list">${s.free.map(freeRow).join('')}</ul>` : ''}
      <p class="goals-note">Лимит действует каждый месяц. Переводы в банки и доходы в бюджет не входят. От 90 % полоска становится оранжевой.</p>`;

    root.querySelectorAll<HTMLButtonElement>('[data-edit]').forEach((b) =>
      b.addEventListener('click', async () => {
        editing = editing === b.dataset.edit ? null : b.dataset.edit!;
        await render();
        root.querySelector<HTMLInputElement>('#bud-input')?.focus();
      }),
    );
    root.querySelector('#bud-cancel')?.addEventListener('click', async () => {
      editing = null;
      await render();
    });
    root.querySelector('#bud-remove')?.addEventListener('click', async () => {
      if (!editing) return;
      await db.deleteBudget(editing);
      editing = null;
      await render();
    });
    root.querySelector<HTMLButtonElement>('#bud-save')?.addEventListener('click', async (e) => {
      const cat = (e.currentTarget as HTMLButtonElement).dataset.cat!;
      const value = parseAmount(root.querySelector<HTMLInputElement>('#bud-input')!.value);
      if (value === null) {
        const err = root.querySelector<HTMLParagraphElement>('#bud-error')!;
        err.textContent = 'Введите сумму, например 3000';
        err.hidden = false;
        return;
      }
      await db.putBudget({ categoryId: cat, limit: value });
      editing = null;
      await render();
    });
  };

  void render();
  return () => {
    active = false;
  };
}
