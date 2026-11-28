// Экран «Все операции» (макет M-002, задача R-14): поиск, фильтр, месяц, операции по дням.

import type { Db } from '../data/db';
import type { Operation } from '../data/types';
import { category } from '../data/categories';
import { mountOperationSheet } from './operation';
import { opRow } from '../ui/opRow';
import { esc, money } from '../ui/format';

interface Options {
  db: Db;
  now?: () => number;
}

type Filter = 'all' | 'expense' | 'income';

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_PREP = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const SEARCH = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>`;

const dayKey = (sec: number) => {
  const d = new Date(sec * 1000);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** Заголовок дня: «Сегодня», «Вчера», «25 ноября, среда» (+ год, если не текущий). */
export function dayTitle(sec: number, now: number): string {
  const d = new Date(sec * 1000);
  const n = new Date(now * 1000);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(n) - start(d)) / 86400000);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  const year = d.getFullYear() !== n.getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}${year}, ${WEEKDAYS[d.getDay()]}`;
}

/** Отбор операций: фильтр, поиск, переводы в банки (скрыты, пока не попросили). */
export function selectOps(ops: Operation[], filter: Filter, query: string, showTransfers: boolean): Operation[] {
  const q = query.trim().toLowerCase();
  return ops.filter((o) => {
    const kind = category(o.categoryId).kind;
    if (kind === 'savings' && !showTransfers) return false;
    if (filter === 'expense' && kind !== 'expense') return false;
    if (filter === 'income' && kind !== 'income') return false;
    if (q && !o.description.toLowerCase().includes(q) && !(o.comment ?? '').toLowerCase().includes(q)) return false;
    return true;
  });
}

export function mountOperations(root: HTMLElement, { db, now = () => Math.floor(Date.now() / 1000) }: Options): () => void {
  let active = true;
  let filter: Filter = 'all';
  let query = '';
  let monthOffset = 0;
  let allMonths = false;
  let showTransfers = false;

  const t0 = now();
  const n0 = new Date(t0 * 1000);
  const monthOpts = Array.from({ length: 12 }, (_, k) => {
    const d = new Date(n0.getFullYear(), n0.getMonth() - k, 1);
    return `<option value="${k}">${MONTHS[d.getMonth()]}${d.getFullYear() !== n0.getFullYear() ? ' ' + d.getFullYear() : ''}</option>`;
  }).join('');

  root.innerHTML = `
    <a class="back-link" href="#/home"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Главная</a>
    <h1 class="screen-title">Операции</h1>
    <label class="search">${SEARCH}<input id="ops-q" type="search" placeholder="Магазин или комментарий" aria-label="Поиск операций" autocomplete="off"></label>
    <div class="ops-bar">
      <div class="chips" role="radiogroup" aria-label="Какие операции">
        <button type="button" class="chip" role="radio" data-filter="all" aria-checked="true">Все</button>
        <button type="button" class="chip" role="radio" data-filter="expense" aria-checked="false">Расходы</button>
        <button type="button" class="chip" role="radio" data-filter="income" aria-checked="false">Доходы</button>
      </div>
      <select id="ops-month" class="chip ops-month" aria-label="Месяц">${monthOpts}</select>
    </div>
    <div id="ops-list" aria-live="polite"></div>`;

  const list = root.querySelector<HTMLDivElement>('#ops-list')!;
  const monthSel = root.querySelector<HTMLSelectElement>('#ops-month')!;

  const renderList = async () => {
    const t = now();
    const d = new Date(t * 1000);
    const from = Math.floor(new Date(d.getFullYear(), d.getMonth() - monthOffset, 1).getTime() / 1000);
    const to = Math.floor(new Date(d.getFullYear(), d.getMonth() - monthOffset + 1, 1).getTime() / 1000) - 1;
    const [accounts, ops] = await Promise.all([db.accounts(), allMonths ? db.allOperations() : db.operationsBetween(from, to)]);
    if (!active) return;
    const sorted = [...ops].sort((a, b) => b.time - a.time);
    const shown = selectOps(sorted, filter, query, showTransfers);
    const hiddenTransfers = showTransfers ? 0 : selectOps(sorted, filter, query, true).length - shown.length;
    const monthName = MONTHS_PREP[new Date(from * 1000).getMonth()];
    monthSel.disabled = allMonths;

    const base = selectOps(sorted, 'all', query, false);
    const expense = base.filter((o) => category(o.categoryId).kind === 'expense').reduce((s, o) => s - o.amount, 0);
    const income = base.filter((o) => category(o.categoryId).kind === 'income').reduce((s, o) => s + o.amount, 0);

    if (!shown.length) {
      list.innerHTML = query.trim()
        ? `<div class="ops-empty">
            <span class="ops-empty-ico">${SEARCH}</span>
            <h2>Ничего не нашли</h2>
            <p>${allMonths ? `Нет операций с «${esc(query.trim())}».` : `За ${monthName} нет операций с «${esc(query.trim())}». Попробуйте другой месяц или часть названия.`}</p>
            ${allMonths ? '' : `<button class="btn-small" id="ops-all" type="button">Искать за все месяцы</button>`}
          </div>`
        : `<p class="empty">${allMonths ? 'Операций нет.' : `За ${monthName} операций нет.`}</p>`;
    } else {
      const groups = new Map<string, Operation[]>();
      for (const o of shown) {
        const k = dayKey(o.time);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k)!.push(o);
      }
      list.innerHTML = `
        <div class="ops-sum"><span>Расходы <b>${esc(money(expense))}</b></span><span>Доходы <b class="is-good">+${esc(money(income))}</b></span></div>
        ${[...groups.values()]
          .map((g) => {
            const sum = g.filter((o) => category(o.categoryId).kind !== 'savings').reduce((s, o) => s + o.amount, 0);
            return `<section class="card ops-day">
              <div class="ops-day-head"><span>${esc(dayTitle(g[0].time, t))}</span><span>${sum ? esc((sum > 0 ? '+' : '') + money(sum)) : ''}</span></div>
              <ul class="ops">${g.map((o) => opRow(o, accounts, t, true)).join('')}</ul>
            </section>`;
          })
          .join('')}`;
    }
    if (hiddenTransfers || showTransfers) {
      list.insertAdjacentHTML(
        'beforeend',
        `<button class="btn-link ops-toggle" id="ops-transfers" type="button" aria-expanded="${showTransfers}">${
          showTransfers ? 'Скрыть переводы в банки' : `Показать переводы в банки (${hiddenTransfers})`
        }</button>`,
      );
    }

    list.querySelector('#ops-all')?.addEventListener('click', () => {
      allMonths = true;
      void renderList();
    });
    list.querySelector('#ops-transfers')?.addEventListener('click', () => {
      showTransfers = !showTransfers;
      void renderList();
    });
    list.querySelectorAll<HTMLButtonElement>('[data-op]').forEach((b) =>
      b.addEventListener('click', () =>
        mountOperationSheet(document.body, { db, opId: b.dataset.op!, now, onClose: (changed) => changed && void renderList() }),
      ),
    );
  };

  root.querySelector<HTMLInputElement>('#ops-q')!.addEventListener('input', (e) => {
    query = (e.target as HTMLInputElement).value;
    if (!query.trim()) allMonths = false;
    void renderList();
  });
  root.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      filter = b.dataset.filter as Filter;
      root.querySelectorAll('[data-filter]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      void renderList();
    }),
  );
  monthSel.addEventListener('change', () => {
    monthOffset = Number(monthSel.value);
    void renderList();
  });

  void renderList();
  return () => {
    active = false;
  };
}
