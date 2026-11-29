// Раздел «Работа» (план 002, R-23, макет M-003 «Работа»): быстрый вход в рабочего бота в Telegram.
// Данные бота остаются в боте; здесь только его имя и кнопка.

import type { Db } from '../data/db';
import { esc } from '../ui/format';

export const META_WORK_BOT = 'workBot';

const BOT_ICON = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 4L3 11l6 2 2 6 3-4 5 4z"/><path d="M9 13l12-9"/></svg>`;

/**
 * Имя бота из того, что вставили: «@my_bot», «my_bot», «https://t.me/my_bot», «t.me/my_bot?start=1».
 * Имена ботов в Telegram: латиница, цифры, «_», 5–32 символа, в конце «bot». Иначе — null.
 */
export function normalizeBotName(input: string): string | null {
  const s = input.trim().replace(/^https?:\/\//i, '').replace(/^(t\.me|telegram\.me)\//i, '').replace(/^@/, '').split(/[/?#]/)[0];
  return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(s) && /bot$/i.test(s) ? s : null;
}

export const botLink = (name: string) => `https://t.me/${name}`;

export function mountWork(root: HTMLElement, { db }: { db: Db }): () => void {
  let active = true;
  let editing = false;

  const render = async () => {
    const name = await db.getMeta<string>(META_WORK_BOT);
    if (!active) return;
    const form = !name || editing;

    root.innerHTML = `
      <h1 class="screen-title">Работа</h1>
      ${
        name && !editing
          ? `<section class="card work-card">
              <div class="work-head">
                <span class="work-ico">${BOT_ICON}</span>
                <span class="op-main"><span class="work-title">Рабочий бот</span>
                  <span class="op-meta">@${esc(name)} · <button class="btn-link work-edit" id="work-edit" type="button">изменить</button></span></span>
              </div>
              <a class="btn-primary work-open" href="${esc(botLink(name))}" target="_blank" rel="noopener">Открыть бота в Telegram ↗</a>
              <p class="work-note">Расчёты, график и отпуск — в самом боте. Здесь только быстрый вход: Stats открывает Telegram.</p>
            </section>`
          : ''
      }
      ${
        form
          ? `<section class="card work-card">
              <label class="add-field-col"><span class="add-label">Имя бота в Telegram</span>
                <input id="work-name" type="text" placeholder="@имя_бота" value="${name ? '@' + esc(name) : ''}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
              <span class="work-note">Его видно в шапке чата с ботом. Можно вставить и ссылку t.me/… Вводится один раз.</span>
              <p class="ob-error" id="work-error" role="alert" hidden></p>
              <div class="bud-edit-btns${name ? '' : ' is-single'}">
                ${name ? `<button class="bud-cancel" id="work-cancel" type="button">Отмена</button>` : ''}
                <button class="bud-save" id="work-save" type="button">Сохранить</button>
              </div>
            </section>`
          : ''
      }`;

    root.querySelector('#work-edit')?.addEventListener('click', () => {
      editing = true;
      void render().then(() => root.querySelector<HTMLInputElement>('#work-name')?.focus());
    });
    root.querySelector('#work-cancel')?.addEventListener('click', () => {
      editing = false;
      void render();
    });
    root.querySelector('#work-save')?.addEventListener('click', async () => {
      const value = normalizeBotName(root.querySelector<HTMLInputElement>('#work-name')!.value);
      if (!value) {
        const err = root.querySelector<HTMLParagraphElement>('#work-error')!;
        err.textContent = 'Не похоже на имя бота. Оно латиницей и заканчивается на «bot», например @payday_helper_bot.';
        err.hidden = false;
        return;
      }
      await db.setMeta(META_WORK_BOT, value);
      editing = false;
      await render();
    });
  };

  void render();
  return () => {
    active = false;
  };
}
