// Главная (пока упрощённая): кнопка «Обновить», статус, плашка ошибки и операции за месяц.
// Полный экран по макету (баланс, график, плитки, бюджет) — задача R-14.

import type { Db } from '../data/db';
import type { Account, Operation } from '../data/types';
import { MonoError } from '../mono/client';
import { META_LAST_SYNC, MONTH, syncRecent, type SyncProgress } from '../mono/sync';
import { META_MODE, META_TOKEN } from './onboarding';
import { esc, greeting, longDate, money, updatedAt, when } from '../ui/format';
import { category } from '../data/categories';
import { recategorizeAll } from '../data/categorize';
import { mountOperationSheet } from './operation';
import { balanceSeries, changePct, chartPath, prevMonthSpan, totalBalance, totals } from '../data/overview';
import { budgetSummary } from '../data/budget';
import { opRow } from '../ui/opRow';
import { ensureHistory, META_HISTORY_STATE, progressOf, runHistory, type HistoryProgress, type HistoryState } from '../mono/history';

interface Options {
  db: Db;
  fetchFn?: typeof fetch;
  now?: () => number;
  sleep?: (seconds: number) => Promise<void>;
  isOnline?: () => boolean;
}

// Обновление продолжается, даже если перейти на другую вкладку
let running: Promise<void> | null = null;
let progress: SyncProgress | null = null;
let lastError: string | null = null;
let period: 'week' | 'month' = 'month';
let recategorized = false;
const MONTH_SHORT = ['янв.', 'фев.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сен.', 'окт.', 'нояб.', 'дек.'];
const MONTH_PREP = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

// Загрузка истории (R-09) — тоже в фоне, пока приложение открыто
let historyRun: Promise<void> | null = null;
let history: HistoryProgress | null = null;

interface HistoryOptions {
  fetchFn?: typeof fetch;
  now?: () => number;
  sleep?: (seconds: number) => Promise<void>;
  isOnline?: () => boolean;
}

/** Запускает (или продолжает) загрузку истории, если она нужна. Повторный вызов во время загрузки ничего не делает. */
export function startHistory(db: Db, o: HistoryOptions = {}): Promise<void> {
  if (historyRun) return historyRun;
  const now = o.now ?? (() => Math.floor(Date.now() / 1000));
  historyRun = (async () => {
    try {
      const token = await db.getMeta<string>(META_TOKEN);
      const state = await ensureHistory(db, now());
      if (!token || !state || state.finished) {
        history = null;
        return;
      }
      history = progressOf(state, null, null);
      notify();
      await runHistory({
        db,
        token,
        fetchFn: o.fetchFn,
        now,
        sleep: o.sleep,
        onProgress: (p) => {
          history = p;
          notify();
        },
      });
      history = null;
    } catch (e) {
      const state = await db.getMeta<HistoryState>(META_HISTORY_STATE);
      history = state ? progressOf(state, null, errorText(e, (o.isOnline ?? (() => navigator.onLine))())) : null;
    } finally {
      historyRun = null;
      notify();
    }
  })();
  return historyRun;
}

function historyCard(h: HistoryProgress): string {
  const pct = h.total ? Math.round((h.done / h.total) * 100) : 0;
  const mark = { done: '✓', loading: '…', waiting: '·' } as const;
  const months = h.months
    .map((m) => `<li class="hist-m is-${m.state}"><span aria-hidden="true">${mark[m.state]}</span>${esc(m.name)}<span class="sr">${m.state === 'done' ? ' — загружен' : m.state === 'loading' ? ' — загружается' : ''}</span></li>`)
    .join('');
  const left = h.minutesLeft;
  return `<section class="card hist" aria-live="polite">
    <div class="hist-head"><h2 class="hist-title">Загружаем историю из Monobank</h2><span class="hist-count">${h.done} из ${h.total}</span></div>
    <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${h.total}" aria-valuenow="${h.done}" aria-label="Загрузка истории"><div style="width:${pct}%"></div></div>
    <ul class="hist-months">${months}</ul>
    ${
      h.error
        ? `<p class="hist-error">${esc(h.error)} Уже загруженное сохранено — продолжим с того же места.</p><button class="banner-btn" id="hist-retry" type="button">Продолжить</button>`
        : `<p class="hist-note">Осталось около ${left} ${left % 10 === 1 && left % 100 !== 11 ? 'минуты' : 'минут'}. Monobank отдаёт по одному запросу в минуту. Приложением уже можно пользоваться — можно и закрыть, продолжим при следующем открытии.</p>`
    }
  </section>`;
}

const REFRESH_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/></svg>`;
const SETTINGS_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>`;
const ALERT_ICON =`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/></svg>`;

export function errorText(e: unknown, online: boolean): string {
  if (e instanceof MonoError) {
    if (e.code === 'token') return 'Токен не работает — возможно, его отозвали. Заменить токен можно будет в Настройках.';
    if (e.code === 'network')
      return online ? 'Monobank не ответил — возможно, слишком часто. Попробуйте через минуту.' : 'Нет интернета. Обновим, когда появится связь.';
    return e.message;
  }
  return 'Что-то пошло не так. Попробуйте ещё раз.';
}

export function progressText(p: SyncProgress): string {
  const pos = p.total > 1 ? ` (${p.step} из ${p.total})` : '';
  return p.waiting ? `Ждём минуту — так требует Monobank. Дальше: ${p.label}${pos}` : `Обновляем: ${p.label}${pos}…`;
}

export function mountHome(root: HTMLElement, opts: Options): () => void {
  const { db, now = () => Math.floor(Date.now() / 1000), isOnline = () => navigator.onLine } = opts;

  const render = async () => {
    if (!recategorized) {
      // Один раз за запуск: категории для операций, загруженных до появления категорий, и после смены банок
      recategorized = true;
      await recategorizeAll(db);
    }
    const t = now();
    const prev = prevMonthSpan(t);
    const [mode, lastSync, accounts, ops, budgets] = await Promise.all([
      db.getMeta<string>(META_MODE),
      db.getMeta<number>(META_LAST_SYNC),
      db.accounts(),
      db.operationsBetween(Math.min(prev.from, t - MONTH), t + 60),
      db.budgets(),
    ]);
    if (!active) return; // экран уже сменили
    const mono = mode === 'mono';
    const loadingHistory = historyRun !== null;
    const status = progress
      ? progressText(progress)
      : loadingHistory
        ? ''
        : lastSync
        ? `Обновлено ${updatedAt(lastSync, t)}`
        : mono
          ? 'Ещё не обновляли — нажмите кнопку справа'
          : '';

    // Последние операции — без переводов в банки (решение D-02); все — на экране «Операции»
    const recent = ops.filter((o) => o.time > t - MONTH && category(o.categoryId).kind !== 'savings').slice(0, 5);

    // Баланс и график
    const total = totalBalance(accounts);
    const series = balanceSeries(accounts, ops, t, period === 'week' ? 7 : 30);
    const startV = series[0].v;
    const delta = changePct(total, startV);
    const W = 320;
    const H = 110;
    const chart = chartPath(series.map((p) => p.v), W, H);

    // Итоги месяца и сравнение с тем же отрезком прошлого месяца
    const cur = totals(ops, prev.monthStart, t + 60);
    const old = totals(ops, prev.from, prev.to);
    const monthShort = MONTH_SHORT[new Date(prev.from * 1000).getMonth()];
    const cmp = (a: number, b: number, upIsBad: boolean) => {
      const p = changePct(a, b);
      if (p === null) return `<span class="tile-note">нет данных за ${monthShort}</span>`;
      const bad = upIsBad ? p > 0 : p < 0;
      return `<span class="tile-note ${bad ? 'is-warn' : 'is-good'}">${p > 0 ? '+' : ''}${p} % к ${monthShort}</span>`;
    };
    const savingsShare = cur.income > 0 ? Math.round((cur.savings / cur.income) * 100) : null;

    // Бюджет
    const bud = budgetSummary(budgets, ops.filter((o) => o.time >= prev.monthStart), t);
    const monthName = MONTH_PREP[new Date(t * 1000).getMonth()];

    root.innerHTML = `
      <div class="home-head">
        <div class="home-hello">
          <div class="eyebrow">${esc(longDate(t))}</div>
          <h1 class="home-greet">${esc(greeting(t))}</h1>
        </div>
        <div class="home-btns">
          ${mono ? `<button class="icon-btn" id="home-refresh" type="button" aria-label="Обновить из Monobank"${progress || loadingHistory ? ` disabled${progress ? ' aria-busy="true"' : ''}` : ''}>${REFRESH_ICON}</button>` : ''}
          <a class="icon-btn" href="#/settings" aria-label="Настройки">${SETTINGS_ICON}</a>
        </div>
      </div>
      ${status ? `<p class="sync-status" aria-live="polite">${esc(status)}</p>` : ''}
      ${history ? historyCard(history) : ''}
      ${
        lastError
          ? `<div class="banner" role="alert">
              <div class="banner-row">${ALERT_ICON}<div><div class="banner-title">Не удалось обновить</div><div class="banner-text">${esc(lastError)}${lastSync ? ` Показываем данные на ${esc(updatedAt(lastSync, t))}.` : ''}</div></div></div>
              <button class="banner-btn" id="home-retry" type="button">Повторить</button>
            </div>`
          : ''
      }
      <section class="card bal">
        <div class="bal-top">
          <span class="acc-muted bal-label">Общий баланс</span>
          <div class="seg seg-small" role="radiogroup" aria-label="Период графика">
            <button type="button" role="radio" data-period="week" aria-checked="${period === 'week'}">Неделя</button>
            <button type="button" role="radio" data-period="month" aria-checked="${period === 'month'}">Месяц</button>
          </div>
        </div>
        <div class="bal-sum">${esc(money(total))}</div>
        ${
          delta !== null
            ? `<div class="bal-delta ${delta >= 0 ? 'is-good' : 'is-warn'}">${delta >= 0 ? '↑' : '↓'} ${Math.abs(delta)} % <span class="acc-muted">за ${period === 'week' ? 'неделю' : '30 дней'}</span></div>`
            : ''
        }
        ${
          chart.d
            ? `<svg class="bal-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Баланс за ${period === 'week' ? 'неделю' : '30 дней'}: было ${esc(money(startV))}, сейчас ${esc(money(total))}">
                <path d="${chart.d}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
              </svg>
              <div class="bal-axis"><span>${esc(when(series[0].t, t).replace(/, \d\d:\d\d$/, ''))}</span><span>сейчас</span></div>`
            : ''
        }
      </section>

      <div class="tiles">
        <div class="tile"><span class="tile-label">Доходы</span><span class="tile-sum">${esc(money(cur.income))}</span>${cmp(cur.income, old.income, false)}</div>
        <div class="tile"><span class="tile-label">Расходы</span><span class="tile-sum">${esc(money(cur.expense))}</span>${cmp(cur.expense, old.expense, true)}</div>
        <div class="tile"><span class="tile-label">Накопления</span><span class="tile-sum">${esc(money(cur.savings))}</span><span class="tile-note">${savingsShare !== null ? `${savingsShare} % дохода` : 'за месяц'}</span></div>
      </div>

      <section class="card">
        <div class="card-head"><h2 class="card-title">Последние операции</h2><a class="card-link" href="#/operations">Все</a></div>
        ${
          recent.length
            ? `<ul class="ops">${recent.map((o) => opRow(o, accounts, t)).join('')}</ul>`
            : `<p class="empty">${mono ? 'Операций пока нет. Нажмите «Обновить» вверху справа.' : 'Операций пока нет. Добавьте трату кнопкой «+».'}</p>`
        }
      </section>

      <section class="card">
        <div class="card-head"><h2 class="card-title">Бюджет на ${monthName}</h2><a class="card-link" href="#/budget">${bud.rows.length ? 'Изменить' : 'Задать'}</a></div>
        ${
          bud.rows.length
            ? `<div class="hb-total"><span class="acc-muted">Всего потрачено</span><span><b>${esc(money(bud.spent))}</b> <span class="acc-muted">из ${esc(money(bud.limit))}</span></span></div>
               <div class="bar"><div style="width:${Math.min(100, Math.round((bud.spent / bud.limit) * 100))}%;background:${bud.spent / bud.limit >= 0.9 ? 'var(--warn)' : 'var(--accent)'}"></div></div>
               ${bud.rows
                 .map((r) => {
                   const c = category(r.categoryId);
                   return `<div class="hb-row"><div class="hb-line"><span>${esc(c.name)}</span><span class="${r.warn ? 'is-warn' : 'acc-muted'}">${esc(money(r.spent).replace(/\u00A0₴$/, ''))} / ${esc(money(r.limit))}</span></div>
                     <div class="bar bar-thin"><div style="width:${Math.min(100, r.pct)}%;background:${r.warn ? 'var(--warn)' : c.color}"></div></div></div>`;
                 })
                 .join('')}`
            : `<p class="empty">Лимитов пока нет. Задайте лимиты по категориям — и здесь будет видно, сколько уже потрачено.</p>`
        }
      </section>`;

    root.querySelector('#home-refresh')?.addEventListener('click', start);
    root.querySelector('#home-retry')?.addEventListener('click', start);
    root.querySelector('#hist-retry')?.addEventListener('click', () => void startHistory(db, opts));
    root.querySelectorAll<HTMLButtonElement>('[data-op]').forEach((b) =>
      b.addEventListener('click', () =>
        mountOperationSheet(document.body, { db, opId: b.dataset.op!, now, onClose: (changed) => changed && void render() }),
      ),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-period]').forEach((b) =>
      b.addEventListener('click', () => {
        period = b.dataset.period as 'week' | 'month';
        void render();
      }),
    );
  };

  const start = async () => {
    if (running || historyRun) return;
    const token = await db.getMeta<string>(META_TOKEN);
    if (!token) return;
    lastError = null;
    running = (async () => {
      try {
        await syncRecent({
          db,
          token,
          fetchFn: opts.fetchFn,
          now,
          sleep: opts.sleep,
          onProgress: (p) => {
            progress = p;
            notify();
          },
        });
      } catch (e) {
        lastError = errorText(e, isOnline());
      } finally {
        progress = null;
        running = null;
        notify();
      }
    })();
    progress = { step: 1, total: 1, label: 'Monobank', waiting: false };
    notify();
    await running;
  };

  let active = true;
  const onChange = () => void render();
  listeners.add(onChange);
  void render();
  return () => {
    active = false;
    listeners.delete(onChange);
  };
}

/** Для тестов: дождаться конца обновления и сбросить состояние. */
export async function _settle(): Promise<void> {
  if (running) await running;
  lastError = null;
  progress = null;
}
