// Вкладка «Аналитика» (макет M-001 «Аналитика», задача R-16).

import type { Db } from '../data/db';
import { analyzeMonth, daysSeries, monthRange, monthsSeries, MONTHS, MONTHS_INSTR } from '../data/analytics';
import { esc, money } from '../ui/format';

interface Options {
  db: Db;
  now?: () => number;
}

const MONTHS_PREP = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const R = 60;
const C = 2 * Math.PI * R;

let back = 0; // какой месяц смотрим — сохраняется при переходах между вкладками
let view: 'days' | 'months' = 'months';

function donut(rows: { color: string; spent: number; name: string; share: number }[], total: number): string {
  let offset = 0;
  const gap = rows.length > 1 ? 2 : 0;
  const arcs = rows
    .map((r) => {
      const len = (r.spent / total) * C;
      const dash = Math.max(0.5, len - gap);
      const s = `<circle cx="70" cy="70" r="${R}" stroke="${r.color}" stroke-dasharray="${dash.toFixed(1)} ${(C - dash).toFixed(1)}" stroke-dashoffset="${(-offset).toFixed(1)}"></circle>`;
      offset += len;
      return s;
    })
    .join('');
  const label = rows.map((r) => `${r.name} ${r.share} %`).join(', ');
  return `<svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Расходы по категориям: ${esc(label)}"><g transform="rotate(-90 70 70)" fill="none" stroke-width="16">${arcs}</g></svg>`;
}

export function mountAnalytics(root: HTMLElement, { db, now = () => Math.floor(Date.now() / 1000) }: Options): () => void {
  let active = true;

  const render = async () => {
    const t = now();
    const oldest = monthRange(t, back + 6).from;
    const ops = await db.operationsBetween(oldest, t + 60);
    if (!active) return;
    const r = monthRange(t, back);
    const a = analyzeMonth(ops, t, back);
    const prevMonth = (r.month + 11) % 12;
    const title = `${MONTHS[r.month]} ${r.year}`;

    const cmp =
      a.prevTotal > 0
        ? `<div class="an-cmp-label">По сравнению с ${MONTHS_INSTR[prevMonth]}${r.current ? ' на то же число' : ''}</div>
           <div class="an-cmp-sum ${a.diff > 0 ? 'is-warn' : 'is-good'}">${a.diff > 0 ? '+' : a.diff < 0 ? '−' : ''}${esc(money(Math.abs(a.diff)))}</div>
           <div class="an-cmp-text">${
             a.diffPct === 0 ? 'столько же' : `на ${Math.abs(a.diffPct!)} % ${a.diff > 0 ? 'больше' : 'меньше'}`
           }.${a.diff > 0 && a.grewMost ? ` Больше всего выросли траты на «${esc(a.grewMost)}».` : ''}</div>`
        : `<div class="an-cmp-label">За ${MONTHS_PREP[prevMonth]} данных нет — сравнивать не с чем.</div>`;

    const rows = a.rows
      .map((x) => {
        const d = x.delta === null ? 'новое' : `${x.delta > 0 ? '+' : x.delta < 0 ? '−' : ''}${Math.abs(x.delta)} %`;
        const cls = x.delta === null || x.delta > 0 ? 'is-warn' : 'is-good';
        return `<li class="an-row"><span class="an-dot" style="background:${x.color}"></span>
          <span class="an-name">${esc(x.name)} <span class="acc-muted">${x.share} %</span></span>
          <span class="an-delta ${cls}">${d}</span><span class="an-sum">${esc(money(x.spent))}</span></li>`;
      })
      .join('');

    // Нижний блок: по месяцам или по дням
    let bars: string;
    let avg: string;
    if (view === 'months') {
      const s = monthsSeries(ops, t, back);
      const max = Math.max(1, ...s.map((x) => x.value));
      bars = `<div class="an-bars an-bars-months">${s
        .map(
          (x) => `<div class="an-bar${x.selected ? ' is-sel' : ''}"><span class="an-bar-top">${x.value ? Math.round(x.value / 100000) + 'к' : ''}</span>
            <div class="an-bar-col" style="height:${Math.round((x.value / max) * 100)}px"></div><span class="an-bar-label">${x.label}</span></div>`,
        )
        .join('')}</div>`;
      const withData = s.filter((x) => x.value > 0);
      avg = withData.length ? `В среднем за ${withData.length === 6 ? 'полгода' : `${withData.length} мес.`} — ${money(Math.round(withData.reduce((q, x) => q + x.value, 0) / withData.length / 100) * 100)} в месяц.` : '';
    } else {
      const s = daysSeries(ops, t, back);
      const max = Math.max(1, ...s.map((x) => x.value));
      bars = `<div class="an-bars an-bars-days" style="grid-template-columns: repeat(${s.length}, minmax(0, 1fr))">${s
        .map(
          (x) => `<div class="an-bar"><div class="an-bar-col" style="height:${Math.max(x.value ? 2 : 0, Math.round((x.value / max) * 110))}px" title="${x.day}: ${esc(money(x.value))}"></div>
            <span class="an-bar-label">${x.day === 1 || x.day % 5 === 0 ? x.day : ''}</span></div>`,
        )
        .join('')}</div>`;
      const sum = s.reduce((q, x) => q + x.value, 0);
      avg = s.length ? `В среднем ${money(Math.round(sum / s.length / 100) * 100)} в день.` : '';
    }

    root.innerHTML = `
      <h1 class="screen-title">Аналитика</h1>
      <div class="an-month">
        <button type="button" class="an-arrow" id="an-prev" aria-label="Предыдущий месяц"${back >= 11 ? ' disabled' : ''}>‹</button>
        <div class="an-month-name" aria-live="polite">${title}</div>
        <button type="button" class="an-arrow" id="an-next" aria-label="Следующий месяц"${back === 0 ? ' disabled' : ''}>›</button>
      </div>
      <section class="card an-card">
        ${
          a.total
            ? `<div class="an-top">
                <div class="an-donut">${donut(a.rows, a.total)}<div class="an-center"><span>Расходы</span><b>${esc(money(a.total))}</b></div></div>
                <div class="an-cmp">${cmp}</div>
              </div>
              <ul class="an-list">${rows}</ul>`
            : `<p class="empty">Трат за ${MONTHS_PREP[r.month]} нет${back === 0 ? ' — или история ещё загружается' : ''}.</p>`
        }
      </section>
      <section class="card an-card">
        <div class="card-head"><h2 class="card-title">${view === 'months' ? 'По месяцам' : 'По дням'}</h2>
          <div class="seg seg-small" role="radiogroup" aria-label="Как показать">
            <button type="button" role="radio" data-view="days" aria-checked="${view === 'days'}">Дни</button>
            <button type="button" role="radio" data-view="months" aria-checked="${view === 'months'}">Месяцы</button>
          </div></div>
        ${bars}
        ${avg ? `<p class="an-avg">${esc(avg)}</p>` : ''}
      </section>`;

    root.querySelector('#an-prev')?.addEventListener('click', () => {
      back++;
      void render();
    });
    root.querySelector('#an-next')?.addEventListener('click', () => {
      back = Math.max(0, back - 1);
      void render();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) =>
      b.addEventListener('click', () => {
        view = b.dataset.view as 'days' | 'months';
        void render();
      }),
    );
  };
  void render();
  return () => {
    active = false;
  };
}

/** Для тестов: вернуть начальный месяц и вид. */
export function _resetAnalytics(): void {
  back = 0;
  view = 'months';
}
