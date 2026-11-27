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
let showTransfers = false;
let recategorized = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

const REFRESH_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/></svg>`;
const ALERT_ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/></svg>`;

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
    const [mode, lastSync, accounts, ops] = await Promise.all([
      db.getMeta<string>(META_MODE),
      db.getMeta<number>(META_LAST_SYNC),
      db.accounts(),
      db.operationsBetween(t - MONTH, t + 60),
    ]);
    if (!active) return; // экран уже сменили
    const mono = mode === 'mono';
    const status = progress
      ? progressText(progress)
      : lastSync
        ? `Обновлено ${updatedAt(lastSync, t)}`
        : mono
          ? 'Ещё не обновляли — нажмите кнопку справа'
          : '';

    // Переводы в банки и округления — накопления: в списке скрыты (решение D-02)
    const isTransfer = (o: Operation) => category(o.categoryId).kind === 'savings';
    const hidden = ops.filter(isTransfer).length;
    const visible = showTransfers ? ops : ops.filter((o) => !isTransfer(o));

    const row = (o: Operation) => {
      const c = category(o.categoryId);
      const income = c.kind === 'income';
      const transfer = c.kind === 'savings';
      const letter = (o.description.trim()[0] ?? '•').toUpperCase();
      const acc = accounts.find((a) => a.id === o.accountId);
      const meta = [c.name, when(o.time, t), acc?.kind === 'manual' ? acc.name : ''].filter(Boolean).join(' · ');
      const sum = transfer ? money(Math.abs(o.amount)) : (o.amount > 0 ? '+' : '') + money(o.amount);
      return `<li class="op${transfer ? ' is-transfer' : ''}">
        <span class="op-ava" style="background:${c.tint};color:${c.color}" aria-hidden="true">${esc(letter)}</span>
        <span class="op-main"><span class="op-name">${esc(o.description)}</span><span class="op-meta">${esc(meta)}</span></span>
        <span class="op-sum${income ? ' is-income' : ''}">${esc(sum)}</span>
      </li>`;
    };

    root.innerHTML = `
      <div class="home-head">
        <div class="home-hello">
          <div class="eyebrow">${esc(longDate(t))}</div>
          <h1 class="home-greet">${esc(greeting(t))}</h1>
        </div>
        ${mono ? `<button class="icon-btn" id="home-refresh" type="button" aria-label="Обновить из Monobank"${progress ? ' disabled aria-busy="true"' : ''}>${REFRESH_ICON}</button>` : ''}
      </div>
      ${status ? `<p class="sync-status" aria-live="polite">${esc(status)}</p>` : ''}
      ${
        lastError
          ? `<div class="banner" role="alert">
              <div class="banner-row">${ALERT_ICON}<div><div class="banner-title">Не удалось обновить</div><div class="banner-text">${esc(lastError)}${lastSync ? ` Показываем данные на ${esc(updatedAt(lastSync, t))}.` : ''}</div></div></div>
              <button class="banner-btn" id="home-retry" type="button">Повторить</button>
            </div>`
          : ''
      }
      <section class="card">
        <h2 class="card-title">Операции за месяц</h2>
        ${
          visible.length
            ? `<ul class="ops">${visible.map(row).join('')}</ul>`
            : `<p class="empty">${mono ? 'Операций пока нет. Нажмите «Обновить» вверху справа.' : 'Операций пока нет. Добавьте трату кнопкой «+».'}</p>`
        }
        ${
          hidden
            ? `<button class="btn-link ops-toggle" id="home-transfers" type="button" aria-expanded="${showTransfers}">${
                showTransfers ? 'Скрыть переводы в банки' : `Показать переводы в банки (${hidden})`
              }</button>`
            : ''
        }
      </section>`;

    root.querySelector('#home-refresh')?.addEventListener('click', start);
    root.querySelector('#home-retry')?.addEventListener('click', start);
    root.querySelector('#home-transfers')?.addEventListener('click', () => {
      showTransfers = !showTransfers;
      void render();
    });
  };

  const start = async () => {
    if (running) return;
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
