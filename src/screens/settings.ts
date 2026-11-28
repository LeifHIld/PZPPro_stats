// Экран «Настройки» (макет M-001 «Настройки», задача R-18): Monobank, траты, данные.
// Тема — R-19 (src/ui/theme.ts).

import type { Db } from '../data/db';
import { accountsFromClientInfo, fetchClientInfo, MonoError } from '../mono/client';
import { META_CALL_INFO, META_LAST_SYNC } from '../mono/sync';
import { META_MODE, META_TOKEN } from './onboarding';
import { backupFileName, makeBackup, META_LAST_EXPORT, parseBackup, restoreBackup, shareFile } from '../data/backup';
import { startHistory } from './home';
import { esc, money, updatedAt } from '../ui/format';
import { getTheme, setTheme, type Theme } from '../ui/theme';

interface Options {
  db: Db;
  now?: () => number;
  fetchFn?: typeof fetch;
  confirmFn?: (text: string) => boolean;
  share?: typeof shareFile;
}

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const fullDate = (sec: number) => {
  const d = new Date(sec * 1000);
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`;
};

/** «u3Fq••••••••7Qx» — по токену видно, какой он, но целиком его не прочитать. */
export function maskToken(token: string): string {
  return token.length <= 8 ? '••••••••' : `${token.slice(0, 4)}••••••••${token.slice(-3)}`;
}

export function mountSettings(
  root: HTMLElement,
  { db, now = () => Math.floor(Date.now() / 1000), fetchFn = fetch, confirmFn = (t) => window.confirm(t), share = shareFile }: Options,
): () => void {
  let active = true;
  let editingToken = false;
  let message: { text: string; ok: boolean } | null = null;

  const render = async () => {
    const t = now();
    const [mode, token, lastSync, lastExport, budgets, rules, ops] = await Promise.all([
      db.getMeta<string>(META_MODE),
      db.getMeta<string>(META_TOKEN),
      db.getMeta<number>(META_LAST_SYNC),
      db.getMeta<number>(META_LAST_EXPORT),
      db.budgets(),
      db.rules(),
      db.allOperations(),
    ]);
    if (!active) return;
    const mono = mode === 'mono' && !!token;
    const firstMono = ops.filter((o) => o.source === 'mono').reduce((m, o) => Math.min(m, o.time), Infinity);
    const limit = budgets.reduce((s, b) => s + b.limit, 0);

    const tokenForm = `
      <div class="set-token-form">
        <label class="add-field-col"><span class="add-label">${mono ? 'Новый токен' : 'Токен Monobank'}</span>
          <input id="set-token" type="text" placeholder="Вставьте токен" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
        <p class="ob-hint">Токен берётся на <a href="https://api.monobank.ua/" target="_blank" rel="noopener">api.monobank.ua</a> (вход по QR-коду из приложения Monobank).</p>
        <div class="bud-edit-btns">
          <button class="bud-cancel" id="set-token-cancel" type="button">Отмена</button>
          <button class="bud-save" id="set-token-save" type="button">Проверить и сохранить</button>
        </div>
      </div>`;

    root.innerHTML = `
      <a class="back-link" href="#/home"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Главная</a>
      <h1 class="screen-title">Настройки</h1>
      ${message ? `<p class="${message.ok ? 'op-note' : 'ob-error'} set-msg" role="status">${esc(message.text)}</p>` : ''}

      <h2 class="acc-h2 cat-h2">Monobank</h2>
      <div class="set-group">
        ${
          mono
            ? `<div class="set-row"><span class="op-main"><span>Токен</span><span class="set-mono">${esc(maskToken(token!))}</span></span>
                 <span class="set-ok">подключён</span>
                 <button class="btn-link set-inline" id="set-token-open" type="button" aria-expanded="${editingToken}">Заменить</button></div>
               ${editingToken ? tokenForm : ''}
               <div class="set-row"><span>Последнее обновление</span><span class="acc-muted">${lastSync ? esc(updatedAt(lastSync, t)) : 'ещё не было'}</span></div>
               <div class="set-row"><span>История загружена с</span><span class="acc-muted">${Number.isFinite(firstMono) ? esc(fullDate(firstMono)) : '—'}</span></div>`
            : `<div class="set-row"><span class="op-main"><span>Monobank не подключён</span><span class="op-meta">Траты вносятся вручную</span></span>
                 <button class="btn-link set-inline" id="set-token-open" type="button" aria-expanded="${editingToken}">Подключить</button></div>
               ${editingToken ? tokenForm : ''}`
        }
      </div>

      <h2 class="acc-h2 cat-h2">Траты</h2>
      <div class="set-group">
        <a class="set-row set-link" href="#/categories"><span>Категории</span><span class="acc-muted">${rules.length ? `правил: ${rules.length} ` : ''}›</span></a>
        <a class="set-row set-link" href="#/budget"><span>Бюджет на месяц</span><span class="acc-muted">${limit ? esc(money(limit)) + ' ' : ''}›</span></a>
      </div>

      <h2 class="acc-h2 cat-h2" id="set-theme-label">Тема</h2>
      <div class="seg set-theme" role="radiogroup" aria-labelledby="set-theme-label">
        ${(['light', 'auto', 'dark'] as Theme[])
          .map((v) => `<button type="button" role="radio" data-theme-set="${v}" aria-checked="${getTheme() === v}">${{ light: 'Светлая', auto: 'Как в iPhone', dark: 'Тёмная' }[v]}</button>`)
          .join('')}
      </div>

      <h2 class="acc-h2 cat-h2">Данные</h2>
      <div class="set-group">
        <button class="set-row set-btn" id="set-export" type="button"><span>Экспорт в файл</span><span class="acc-muted">${lastExport ? 'последний ' + esc(updatedAt(lastExport, t).replace(/ в \d\d:\d\d$/, '')) : 'ещё не делали'}</span></button>
        <label class="set-row set-btn" for="set-import-file"><span>Импорт из файла</span><span class="acc-muted">›</span></label>
        <input id="set-import-file" type="file" accept="application/json,.json" hidden>
      </div>
      <p class="goals-note">Все данные и токен хранятся только на этом iPhone. Делайте экспорт раз в месяц, чтобы ничего не потерять. Токена в файле нет — после импорта на новом телефоне его нужно вставить заново.</p>

      ${mono ? `<button class="set-danger" id="set-disconnect" type="button">Отключить Monobank</button>` : ''}`;

    const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>('#' + id);
    root.querySelectorAll<HTMLButtonElement>('[data-theme-set]').forEach((b) =>
      b.addEventListener('click', () => {
        setTheme(b.dataset.themeSet as Theme);
        root.querySelectorAll('[data-theme-set]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      }),
    );
    $('set-token-open')?.addEventListener('click', () => {
      editingToken = !editingToken;
      message = null;
      void render().then(() => $<HTMLInputElement>('set-token')?.focus());
    });
    $('set-token-cancel')?.addEventListener('click', () => {
      editingToken = false;
      void render();
    });
    $<HTMLButtonElement>('set-token-save')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      const value = $<HTMLInputElement>('set-token')!.value.trim();
      if (!value) return;
      btn.disabled = true;
      btn.textContent = 'Проверяем…';
      try {
        const info = await fetchClientInfo(value, fetchFn);
        const at = now();
        await db.setMeta(META_CALL_INFO, at);
        await db.putAccounts(accountsFromClientInfo(info, at));
        await db.setMeta(META_TOKEN, value);
        const wasManual = mode !== 'mono';
        await db.setMeta(META_MODE, 'mono');
        editingToken = false;
        message = { text: wasManual ? 'Monobank подключён. История загрузится на Главной.' : 'Токен заменён.', ok: true };
        if (wasManual) void startHistory(db);
      } catch (err) {
        message = { text: err instanceof MonoError ? err.message : 'Что-то пошло не так. Попробуйте ещё раз.', ok: false };
      }
      await render();
    });
    $('set-disconnect')?.addEventListener('click', async () => {
      if (!confirmFn('Отключить Monobank? Токен удалится с телефона. Операции и счета останутся, но обновляться перестанут.')) return;
      await db.deleteMeta(META_TOKEN);
      await db.setMeta(META_MODE, 'manual');
      message = { text: 'Monobank отключён. Токен можно отозвать и на api.monobank.ua.', ok: true };
      await render();
    });
    $('set-export')?.addEventListener('click', async () => {
      const at = now();
      const backup = await makeBackup(db, at);
      const res = await share(backupFileName(at), JSON.stringify(backup));
      if (res === 'cancelled') return;
      await db.setMeta(META_LAST_EXPORT, at);
      message = { text: `Файл готов: ${backup.data.operations.length} операций, ${backup.data.accounts.length} счетов.`, ok: true };
      await render();
    });
    $<HTMLInputElement>('set-import-file')?.addEventListener('change', async (e) => {
      const input = e.currentTarget as HTMLInputElement;
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      try {
        const backup = parseBackup(await file.text());
        const when = fullDate(backup.exportedAt);
        if (!confirmFn(`Заменить все данные на данные из файла от ${when}? Сейчас на телефоне ${ops.length} операций — они заменятся на ${backup.data.operations.length}.`)) return;
        await restoreBackup(db, backup);
        message = { text: `Данные восстановлены из файла от ${when}.`, ok: true };
      } catch (err) {
        message = { text: (err as Error).message, ok: false };
      }
      await render();
    });
  };

  void render();
  return () => {
    active = false;
  };
}
