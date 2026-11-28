// Экран «Категории» (макет M-002, задача R-12): правила «всегда» и все категории с числом операций за месяц.

import type { Db } from '../data/db';
import { CATEGORIES, category } from '../data/categories';
import { removeRule } from '../data/rules';
import { esc } from '../ui/format';

interface Options {
  db: Db;
  now?: () => number;
}

const MONTHS_IN = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const X = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;

function opsWord(n: number): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'операция';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'операции';
  return 'операций';
}

export function mountCategories(root: HTMLElement, { db, now = () => Math.floor(Date.now() / 1000) }: Options): () => void {
  let active = true;
  const render = async () => {
    const d = new Date(now() * 1000);
    const from = Math.floor(new Date(d.getFullYear(), d.getMonth(), 1).getTime() / 1000);
    const [rules, ops] = await Promise.all([db.rules(), db.operationsBetween(from, now() + 60)]);
    if (!active) return;
    // Название магазина для правила — из последней его операции
    const all = await db.allOperations();
    const shop = new Map<string, string>();
    for (const o of all) shop.set(o.merchantKey, o.description);
    const counts = new Map<string, number>();
    for (const o of ops) counts.set(o.categoryId ?? 'other', (counts.get(o.categoryId ?? 'other') ?? 0) + 1);

    root.innerHTML = `
      <a class="back-link" href="#/home"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Назад</a>
      <h1 class="screen-title">Категории</h1>
      <h2 class="acc-h2 cat-h2">Правила «всегда»</h2>
      ${
        rules.length
          ? `<ul class="acc-list">${rules
              .sort((a, b) => b.at - a.at)
              .map(
                (r) => `<li class="rule-row"><span class="rule-text"><b>${esc(shop.get(r.merchantKey) ?? r.merchantKey)}</b> <span class="acc-muted">→</span> ${esc(category(r.categoryId).name)}</span>
                  <button class="rule-x" type="button" data-rule="${esc(r.merchantKey)}" aria-label="Убрать правило ${esc(shop.get(r.merchantKey) ?? r.merchantKey)}">${X}</button></li>`,
              )
              .join('')}</ul>`
          : `<p class="empty">Правил пока нет.</p>`
      }
      <p class="goals-note">Правило появляется, когда меняете категорию операции с галочкой «всегда». Убрали правило — новые покупки снова угадываются по типу магазина.</p>
      <h2 class="acc-h2 cat-h2">Все категории · ${MONTHS_IN[d.getMonth()]}</h2>
      <ul class="acc-list">${CATEGORIES.map((c) => {
        const n = counts.get(c.id) ?? 0;
        return `<li class="cat-row"><span class="cat-ico" style="background:${c.tint};color:${c.color}" aria-hidden="true">${esc(c.name[0])}</span><span class="cat-row-name">${esc(c.name)}</span><span class="acc-muted">${n} ${opsWord(n)}</span></li>`;
      }).join('')}</ul>`;

    root.querySelectorAll<HTMLButtonElement>('[data-rule]').forEach((b) =>
      b.addEventListener('click', async () => {
        b.disabled = true;
        await removeRule(db, b.dataset.rule!);
        await render();
      }),
    );
  };
  void render();
  return () => {
    active = false;
  };
}
