// Тренировки · «История» (макет M-003, R-28) и «Прогресс» (R-29).

import type { Db } from '../data/db';
import type { Workout } from '../data/types';
import { allExercises, exerciseById } from '../data/workouts';
import { distance, doneExerciseIds, finished, monthCount, monthTime, perWeek, progressSeries, tonnage } from '../data/workoutStats';
import { chartPath } from '../data/overview';
import { PROGRAM_COLORS, programLetter } from './programs';
import { setText } from './workout';
import { esc, when } from '../ui/format';
import { duration, num } from '../ui/fmt2';

const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const MONTHS_GEN = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'нояб', 'дек'];
const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const plural = (n: number, one: string, few: string, many: string) =>
  n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** «поднято 6,8 т» / «поднято 850 кг». */
export function liftedText(kg: number): string {
  return kg >= 1000 ? `поднято ${num(Math.round(kg / 100) / 10)} т` : `поднято ${num(Math.round(kg))} кг`;
}

function dayText(sec: number, now: number): string {
  const w = when(sec, now);
  if (/^(Сегодня|Вчера)/.test(w)) return w;
  const d = new Date(sec * 1000);
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}, ${WEEKDAYS[d.getDay()]}`;
}

export function mountWorkoutHistory(root: HTMLElement, { db, now = () => Math.floor(Date.now() / 1000) }: { db: Db; now?: () => number }): () => void {
  let active = true;
  let open: string | null | undefined; // undefined — раскрыть последнюю

  const render = async () => {
    const t = now();
    const [workouts, programs, exercises] = await Promise.all([db.allWorkouts(), db.programs(), allExercises(db)]);
    if (!active) return;
    const list = finished(workouts).slice(0, 100);
    if (open === undefined) open = list[0]?.id ?? null;
    const n = monthCount(workouts, t, 0);
    const color = (w: Workout) => {
      const i = programs.findIndex((p) => p.id === w.programId);
      return i < 0 ? { color: '#5F6378', tint: '#EEEFF4' } : PROGRAM_COLORS[i % PROGRAM_COLORS.length];
    };
    const item = (w: Workout) => {
      const c = color(w);
      const kg = tonnage(w, exercises);
      const km = distance(w, exercises);
      const extra = kg ? liftedText(kg) : km ? `${num(km)} км` : '';
      const meta = [dayText(w.startedAt, t), duration(w.finishedAt! - w.startedAt), extra].filter(Boolean).join(' · ');
      const isOpen = open === w.id;
      return `<section class="card wh-item">
        <button class="wh-head" type="button" data-open="${esc(w.id)}" aria-expanded="${isOpen}">
          <span class="prog-letter" style="--t:${c.tint};--c:${c.color}">${esc(w.programId ? programLetter(w.name) : '•')}</span>
          <span class="op-main"><span class="op-name">${esc(w.name)}</span><span class="op-meta">${esc(meta)}</span></span>
          <span class="acc-muted" aria-hidden="true">${isOpen ? '▾' : '▸'}</span>
        </button>
        ${
          isOpen
            ? w.exercises
                .map((e) => {
                  const ex = exerciseById(exercises, e.exerciseId);
                  return `<div class="wh-line"><span>${esc(ex?.name ?? 'Упражнение')}</span><span class="acc-muted">${esc(e.sets.filter((s) => s.done).map((s) => setText(ex?.kind ?? 'weight', s)).join(' · '))}</span></div>`;
                })
                .join('')
            : ''
        }
      </section>`;
    };
    root.innerHTML = `
      <h1 class="screen-title">История</h1>
      ${list.length ? `<p class="screen-note">${cap(MONTHS[new Date(t * 1000).getMonth()])}: <b class="acc-total">${n} ${plural(n, 'тренировка', 'тренировки', 'тренировок')}</b>${n ? ' · ' + esc(duration(monthTime(workouts, t))) : ''}</p>` : ''}
      <div class="wh-list">${list.map(item).join('')}</div>
      ${list.length ? '' : '<p class="empty">Тренировок пока нет. Закончите первую — и она появится здесь.</p>'}`;
    root.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) =>
      b.addEventListener('click', () => {
        open = open === b.dataset.open ? null : b.dataset.open!;
        void render();
      }),
    );
  };
  void render();
  return () => {
    active = false;
  };
}

let chosen: string | null = null; // выбранное упражнение в «Прогрессе» — между заходами

export function mountWorkoutProgress(root: HTMLElement, { db, now = () => Math.floor(Date.now() / 1000) }: { db: Db; now?: () => number }): () => void {
  let active = true;
  const render = async () => {
    const t = now();
    const [workouts, exercises] = await Promise.all([db.allWorkouts(), allExercises(db)]);
    if (!active) return;
    const ids = doneExerciseIds(workouts);
    if (!ids.length) {
      root.innerHTML = `<h1 class="screen-title">Прогресс</h1><p class="empty">Пока нечего показать — закончите первую тренировку.</p>`;
      return;
    }
    if (!chosen || !ids.includes(chosen)) chosen = ids[0];
    const ex = exerciseById(exercises, chosen)!;
    const kind = ex?.kind ?? 'weight';
    const series = progressSeries(workouts, chosen, kind);
    const unit = kind === 'weight' ? 'кг' : kind === 'body' ? 'повт.' : 'км';
    const lastV = series.at(-1)?.value ?? 0;
    const firstV = series[0]?.value ?? 0;
    const diff = lastV - firstV;
    const since = series[0] ? new Date(series[0].t * 1000) : null;
    const chart = chartPath(series.map((p) => p.value), 320, 120);
    const weeks = perWeek(workouts, t);
    const maxW = Math.max(1, ...weeks.map((w) => w.count));
    const avg = weeks.reduce((s, w) => s + w.count, 0) / weeks.length;
    const m0 = monthCount(workouts, t, 0);
    const m1 = monthCount(workouts, t, 1);
    const label = { weight: 'Рабочий вес (лучший подход)', body: 'Повторы (лучший подход)', cardio: 'Дистанция (лучшая)' }[kind];

    root.innerHTML = `
      <h1 class="screen-title">Прогресс</h1>
      <label class="add-field-col wp-pick"><span class="add-label">Упражнение</span>
        <select id="wp-ex">${ids.map((id) => `<option value="${esc(id)}"${id === chosen ? ' selected' : ''}>${esc(exerciseById(exercises, id)?.name ?? id)}</option>`).join('')}</select></label>
      <section class="card wp-card">
        <div class="acc-muted wp-label">${label}</div>
        <div class="wp-head"><span class="wp-big">${num(lastV)} ${unit}</span>
          ${series.length > 1 && diff ? `<span class="wp-diff ${diff > 0 ? 'is-good' : 'is-warn'}">${diff > 0 ? '+' : '−'}${num(Math.abs(diff))} ${unit} с ${since!.getDate()} ${MONTHS_GEN[since!.getMonth()]}</span>` : ''}</div>
        ${chart.d ? `<svg class="bal-chart" viewBox="0 0 320 120" preserveAspectRatio="none" role="img" aria-label="${esc(ex.name)}: с ${num(firstV)} до ${num(lastV)} ${unit}"><path d="${chart.d}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>` : '<p class="op-meta">График появится после второй тренировки с этим упражнением.</p>'}
        <div class="wp-best">${series
          .slice(-4)
          .reverse()
          .map((p) => `<div class="wp-row"><span class="acc-muted">${esc(when(p.t, t).replace(/, \d\d:\d\d$/, ''))}</span><b>${esc(kind === 'weight' ? `${num(p.set.a)} кг × ${num(p.set.b)}` : setText(kind, p.set))}</b></div>`)
          .join('')}</div>
      </section>
      <section class="card wp-card">
        <div class="card-head"><h2 class="card-title">Тренировок в неделю</h2><span class="acc-muted">в среднем ${num(Math.round(avg * 10) / 10)}</span></div>
        <div class="wp-weeks">${weeks
          .map((w, i) => `<div class="wp-week"><span class="wp-wn">${w.count}</span><div class="wp-bar${i === weeks.length - 1 ? ' is-now' : ''}" style="height:${Math.round((w.count / maxW) * 70)}px"></div><span class="wp-wl">${w.label}</span></div>`)
          .join('')}</div>
        <div class="op-meta">${cap(MONTHS[new Date(t * 1000).getMonth()])} — ${m0} ${plural(m0, 'тренировка', 'тренировки', 'тренировок')}, ${MONTHS[(new Date(t * 1000).getMonth() + 11) % 12]} — ${m1}.</div>
      </section>`;
    root.querySelector<HTMLSelectElement>('#wp-ex')!.addEventListener('change', (e) => {
      chosen = (e.target as HTMLSelectElement).value;
      void render();
    });
  };
  void render();
  return () => {
    active = false;
  };
}
