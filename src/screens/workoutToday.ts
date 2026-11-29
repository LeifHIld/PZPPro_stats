// Тренировки · «Сегодня» и первый раз (макет M-003, R-27).

import type { Db } from '../data/db';
import { activeWorkout, allExercises, exerciseById, nextProgram, setCounts } from '../data/workouts';
import { doneSets, finished, weekDays } from '../data/workoutStats';
import { esc, longDate, updatedAt } from '../ui/format';
import { duration } from '../ui/fmt2';

const DUMBBELL = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10"/></svg>`;
const plural = (n: number, one: string, few: string, many: string) =>
  n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;

export function mountWorkoutToday(root: HTMLElement, { db, now = () => Math.floor(Date.now() / 1000) }: { db: Db; now?: () => number }): () => void {
  let active = true;
  let choosing = false;

  const render = async () => {
    const t = now();
    const [programs, workouts, current, exercises] = await Promise.all([db.programs(), db.allWorkouts(), activeWorkout(db), allExercises(db)]);
    if (!active) return;
    const done = finished(workouts);

    // Первый раз: ни программ, ни тренировок
    if (!programs.length && !done.length && !current) {
      root.innerHTML = `
        <div class="wt-empty">
          <span class="wt-empty-ico">${DUMBBELL}</span>
          <h1 class="ob-title">Начнём с программы</h1>
          <p class="ob-text">Составьте программы — например, «День A — грудь», «День B — спина», «День C — ноги». Потом «Начать» будет сам предлагать следующую по очереди.</p>
        </div>
        <div class="ob-actions wt-empty-actions">
          <a class="btn-primary wt-link" href="#/w/program/new">Составить первую программу</a>
          <a class="btn-link wt-link" href="#/w/start/free">Начать тренировку без программы</a>
        </div>`;
      return;
    }

    const next = nextProgram(programs, workouts);
    const days = weekDays(workouts, t);
    const weekN = days.filter((d) => d.done).length;
    const last = done[0];

    let hero: string;
    if (current) {
      const { done: d, total } = setCounts(current);
      hero = `<section class="wt-hero">
        <div class="wt-hero-label">Идёт тренировка · ${esc(duration(t - current.startedAt))}</div>
        <div class="wt-hero-name">${esc(current.name)}</div>
        <div class="wt-hero-label">Сделано ${d} из ${total} подходов</div>
        <a class="wt-hero-btn" href="#/w/start">Продолжить</a>
      </section>`;
    } else if (next) {
      const names = next.exerciseIds.map((id) => exerciseById(exercises, id)?.name).filter(Boolean) as string[];
      const chips = names.slice(0, 3).map((n) => `<span class="wt-chip">${esc(n)}</span>`).join('') + (names.length > 3 ? `<span class="wt-chip">+${names.length - 3}</span>` : '');
      hero = `<section class="wt-hero">
        <div class="wt-hero-label">Следующая по очереди</div>
        <div class="wt-hero-name">${esc(next.name)}</div>
        ${chips ? `<div class="wt-chips">${chips}</div>` : ''}
        <a class="wt-hero-btn" href="#/w/start/${esc(next.id)}">Начать «${esc(next.name.replace(/\s+—.*$/, ''))}»</a>
        <button class="wt-hero-other" id="wt-other" type="button" aria-expanded="${choosing}">Выбрать другую программу</button>
        ${
          choosing
            ? `<div class="wt-choose">${programs
                .filter((p) => p.id !== next.id)
                .map((p) => `<a class="wt-choose-item" href="#/w/start/${esc(p.id)}">${esc(p.name)}</a>`)
                .join('')}<a class="wt-choose-item" href="#/w/start/free">Без программы</a></div>`
            : ''
        }
      </section>`;
    } else {
      hero = `<section class="wt-hero">
        <div class="wt-hero-name">Программ пока нет</div>
        <a class="wt-hero-btn" href="#/w/program/new">Составить программу</a>
        <a class="wt-hero-other" href="#/w/start/free">Начать без программы</a>
      </section>`;
    }

    root.innerHTML = `
      <div class="eyebrow">${esc(longDate(t))}</div>
      <h1 class="home-greet wt-title">Сегодня</h1>
      ${hero}
      <section class="card wt-week">
        <div class="card-head"><h2 class="card-title">Эта неделя</h2><span class="acc-muted"><b class="acc-total">${weekN}</b> ${plural(weekN, 'тренировка', 'тренировки', 'тренировок')}</span></div>
        <div class="wt-days">${days
          .map((d) => `<div class="wt-day"><span class="wt-dot${d.done ? ' is-done' : ''}${d.today ? ' is-today' : ''}" aria-label="${d.name}${d.done ? ': была тренировка' : ''}">${d.done ? '✓' : ''}</span><span class="wt-dname">${d.name}</span></div>`)
          .join('')}</div>
      </section>
      ${
        last
          ? `<a class="card wt-last" href="#/w/history">
              <span class="acc-ico is-cash">${DUMBBELL}</span>
              <span class="op-main"><span class="op-name">Последняя: ${esc(last.name)}</span>
                <span class="op-meta">${esc(updatedAt(last.startedAt, t).replace(/ в \d\d:\d\d$/, ''))} · ${esc(duration(last.finishedAt! - last.startedAt))} · ${last.exercises.length} ${plural(last.exercises.length, 'упражнение', 'упражнения', 'упражнений')} · ${doneSets(last)} ${plural(doneSets(last), 'подход', 'подхода', 'подходов')}</span></span>
              <span class="acc-muted" aria-hidden="true">›</span></a>`
          : ''
      }`;
    root.querySelector('#wt-other')?.addEventListener('click', () => {
      choosing = !choosing;
      void render();
    });
  };
  void render();
  return () => {
    active = false;
  };
}
