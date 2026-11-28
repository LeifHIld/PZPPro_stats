// Вкладка «Цели» (макет M-001 «Цели», задача R-17): банки Monobank с прогрессом до цели.

import type { Db } from '../data/db';
import type { Account, Operation } from '../data/types';
import { category } from '../data/categories';
import { esc, money } from '../ui/format';

interface Options {
  db: Db;
  now?: () => number;
}

const PALETTE = [
  { color: '#5847E0', tint: '#ECEAFD' },
  { color: '#0F7B55', tint: '#E3F4EC' },
  { color: '#3B6FD4', tint: '#E6EEFB' },
  { color: '#A85308', tint: '#FCEFE2' },
];
const GIFT = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="9" width="16" height="11" rx="2"/><path d="M3 9h18M12 9v11M12 9c-1.5-3-5-3-5-1s3 1 5 1zM12 9c1.5-3 5-3 5-1s-3 1-5 1z"/></svg>`;
const MONTHS_IN = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

export interface GoalView {
  jar: Account;
  pct: number | null; // null — банка без цели
  left: number;
  month: number; // пополнено за текущий месяц, копейки (может быть минус — снимали)
}

const norm = (s: string) => s.toLowerCase().replace(/[«»"']/g, '').replace(/\s+/g, ' ').trim();

/** Банки с прогрессом и движением за месяц (по переводам «на банку / з банки» из выписки карт). */
export function goalViews(accounts: Account[], ops: Operation[], monthStart: number): { goals: GoalView[]; total: number; month: number } {
  const jars = accounts.filter((a) => a.kind === 'mono-jar' && a.currency === 980);
  const savings = ops.filter((o) => o.time >= monthStart && category(o.categoryId).kind === 'savings');
  const goals = jars
    .map((jar) => {
      const title = norm(jar.name);
      const month = savings.filter((o) => title.length >= 3 && norm(o.description).includes(title)).reduce((s, o) => s - o.amount, 0);
      const pct = jar.goal ? Math.min(100, Math.floor((jar.balance / jar.goal) * 100)) : null;
      return { jar, pct, left: jar.goal ? Math.max(0, jar.goal - jar.balance) : 0, month };
    })
    // С целью — сверху, по прогрессу; без цели — ниже
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
  return {
    goals,
    total: jars.reduce((s, j) => s + j.balance, 0),
    month: savings.reduce((s, o) => s - o.amount, 0),
  };
}

export function mountGoals(root: HTMLElement, { db, now = () => Math.floor(Date.now() / 1000) }: Options): () => void {
  let active = true;
  const render = async () => {
    const d = new Date(now() * 1000);
    const monthStart = Math.floor(new Date(d.getFullYear(), d.getMonth(), 1).getTime() / 1000);
    const [accounts, ops, mode] = await Promise.all([db.accounts(), db.operationsBetween(monthStart, now() + 60), db.getMeta<string>('mode')]);
    if (!active) return;
    const { goals, total, month } = goalViews(accounts, ops, monthStart);
    const monthName = MONTHS_IN[d.getMonth()];
    const signed = (k: number) => (k > 0 ? '+' : '') + money(k);

    const withGoal = goals.filter((g) => g.pct !== null);
    const noGoal = goals.filter((g) => g.pct === null);

    const card = (g: GoalView, i: number) => {
      const p = PALETTE[i % PALETTE.length];
      const meta = g.month ? `${signed(g.month)} за ${monthName}` : `за ${monthName} без пополнений`;
      return `<article class="goal">
        <div class="goal-top">
          <span class="goal-pct" style="background:${p.tint};color:${p.color}">${g.pct}%</span>
          <span class="op-main"><span class="goal-name">${esc(g.jar.name)}</span><span class="op-meta">${esc(meta)}</span></span>
        </div>
        <div class="bar" role="progressbar" aria-label="${esc(g.jar.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${g.pct}"><div style="width:${g.pct}%;background:${p.color}"></div></div>
        <div class="goal-sums"><span><b>${esc(money(g.jar.balance))}</b> <span class="acc-muted">из ${esc(money(g.jar.goal!))}</span></span>
          <span class="acc-muted">${g.left ? `осталось ${esc(money(g.left))}` : 'цель достигнута'}</span></div>
      </article>`;
    };
    const plain = (g: GoalView) => `<article class="goal goal-plain">
        <span class="acc-ico is-plain">${GIFT}</span>
        <span class="op-main"><span class="goal-name">${esc(g.jar.name)}</span><span class="op-meta">банка без цели</span></span>
        <span class="op-sum">${esc(money(g.jar.balance))}</span>
      </article>`;

    let body: string;
    if (mode !== 'mono') {
      body = `<p class="empty">Цели берутся из банок Monobank. Подключите Monobank — и они появятся здесь.</p>`;
    } else if (!goals.length) {
      body = `<p class="empty">Банок пока нет. Создайте банку в приложении Monobank и нажмите «Обновить» на Главной.</p>`;
    } else {
      body = withGoal.map(card).join('') + noGoal.map(plain).join('');
    }

    root.innerHTML = `
      <div class="acc-head">
        <h1 class="screen-title">Цели</h1>
        ${goals.length ? `<p class="screen-note">В банках Monobank: <b class="acc-total">${esc(money(total))}</b>${month ? ` · за ${monthName} ${esc(signed(month))}` : ''}</p>` : ''}
      </div>
      <div class="goals">${body}</div>
      ${goals.length ? `<p class="goals-note">Банки и цели берутся из Monobank. Создавать и пополнять их — в приложении Monobank.</p>` : ''}`;
  };
  void render();
  return () => {
    active = false;
  };
}
