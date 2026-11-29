// Идущая тренировка (макет M-003 «Идёт тренировка», R-26).

import type { Db } from '../data/db';
import type { Workout, WorkoutSet } from '../data/types';
import { setColumns, type Exercise, type ExerciseKind } from '../data/exercises';
import {
  activeWorkout, allExercises, cancelWorkout, exerciseById, finishWorkout, lastSetsFor, nextProgram, setCounts, startSets, startWorkout,
} from '../data/workouts';
import { mountExercisePicker } from './exercisePicker';
import { esc } from '../ui/format';
import { clockFrom, num, parseNum } from '../ui/fmt2';

interface Options {
  db: Db;
  /** Как начать, если тренировка ещё не идёт: '' — следующая по очереди, 'free' — без программы, иначе id программы. */
  start?: string;
  now?: () => number;
  go?: (hash: string) => void;
  confirmFn?: (text: string) => boolean;
}

const MONTHS_GEN = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'нояб', 'дек'];
const CHECK = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

/** Подход текстом: «65×8», «+10×8», «×12», «20 мин · 3,2 км». */
export function setText(kind: ExerciseKind, s: WorkoutSet): string {
  if (kind === 'cardio') return [s.a ? `${num(s.a)} мин` : '', s.b ? `${num(s.b)} км` : ''].filter(Boolean).join(' · ') || '—';
  if (kind === 'body') return `${s.a ? '+' + num(s.a) : ''}×${num(s.b)}`;
  return `${num(s.a)}×${num(s.b)}`;
}

export function mountWorkout(
  root: HTMLElement,
  { db, start = '', now = () => Math.floor(Date.now() / 1000), go = (h) => (location.hash = h), confirmFn = (t) => window.confirm(t) }: Options,
): () => void {
  let active = true;
  let w: Workout | null = null;
  let exercises: Exercise[] = [];
  let history: Workout[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  const save = (soon = false) => {
    clearTimeout(saveTimer);
    if (!w) return;
    const snapshot = w;
    saveTimer = undefined;
    if (soon)
      saveTimer = setTimeout(() => {
        saveTimer = undefined;
        void db.putWorkout(snapshot);
      }, 400);
    else void db.putWorkout(snapshot);
  };
  const kindOf = (id: string): ExerciseKind => exerciseById(exercises, id)?.kind ?? 'weight';

  const render = () => {
    if (!w || !active) return;
    const { done, total } = setCounts(w);
    const d = new Date(w.startedAt * 1000);
    const startedAt = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    // Следующий подход — первый неотмеченный
    let nextFound = false;

    const card = (e: Workout['exercises'][number], ei: number) => {
      const ex = exerciseById(exercises, e.exerciseId);
      const kind = ex?.kind ?? 'weight';
      const [c1, c2] = setColumns(kind);
      const last = lastSetsFor(history, e.exerciseId, w!.id);
      const lastText = last
        ? `В прошлый раз (${new Date(last.at * 1000).getDate()} ${MONTHS_GEN[new Date(last.at * 1000).getMonth()]}): <b>${esc(last.sets.map((s) => setText(kind, s)).join(' · '))}</b>`
        : 'В первый раз — впишите вес и повторы';
      const rows = e.sets
        .map((s, si) => {
          const isNext = !s.done && !nextFound;
          if (isNext) nextFound = true;
          const cls = s.done ? 'is-done' : isNext ? 'is-next' : '';
          const nm = esc(ex?.name ?? '');
          return `<div class="wo-set ${cls}">
            <span class="wo-n">${si + 1}</span>
            <input class="wo-in" type="text" inputmode="decimal" data-e="${ei}" data-s="${si}" data-f="a" value="${s.a ? num(s.a) : ''}" placeholder="0" aria-label="${esc(c1)}, подход ${si + 1}, ${nm}">
            <input class="wo-in" type="text" inputmode="decimal" data-e="${ei}" data-s="${si}" data-f="b" value="${s.b ? num(s.b) : ''}" placeholder="0" aria-label="${esc(c2)}, подход ${si + 1}, ${nm}">
            <button class="wo-check" type="button" data-check="${ei}:${si}" aria-pressed="${s.done}" aria-label="${s.done ? 'Подход ' + (si + 1) + ' сделан' : 'Отметить подход ' + (si + 1)}">${CHECK}</button>
          </div>`;
        })
        .join('');
      return `<section class="card wo-ex">
        <div class="wo-ex-head"><h2 class="wo-ex-name">${esc(ex?.name ?? 'Упражнение')}</h2>
          <button class="wo-more" type="button" data-remove="${ei}" aria-label="Убрать «${esc(ex?.name ?? '')}» из тренировки">×</button></div>
        <div class="op-meta wo-last">${lastText}</div>
        <div class="wo-set wo-cols"><span>#</span><span>${esc(c1)}</span><span>${esc(c2)}</span><span></span></div>
        ${rows}
        <button class="wo-add-set" type="button" data-addset="${ei}">+ Подход</button>
      </section>`;
    };

    root.innerHTML = `
      <div class="wo-top">
        <a class="back-link" href="#/w/today"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>Свернуть</a>
        <span class="wo-timer" id="wo-timer" role="timer">${clockFrom(now() - w.startedAt)}</span>
      </div>
      <h1 class="screen-title wo-title">${esc(w.name)}</h1>
      <p class="screen-note">Начата в ${startedAt} · сделано ${done} ${done % 10 === 1 && done % 100 !== 11 ? 'подход' : done % 10 >= 2 && done % 10 <= 4 && (done % 100 < 12 || done % 100 > 14) ? 'подхода' : 'подходов'} из ${total}</p>
      <p class="ob-error" id="wo-error" role="alert" hidden></p>
      ${w.exercises.map(card).join('')}
      ${w.exercises.length ? '' : '<p class="empty">Добавьте первое упражнение.</p>'}
      <button class="dashed-btn" id="wo-add-ex" type="button">+ Упражнение</button>
      <button class="btn-primary wo-finish" id="wo-finish" type="button">Закончить тренировку</button>
      <button class="btn-link wo-cancel" id="wo-cancel" type="button">Отменить тренировку</button>`;

    root.querySelectorAll<HTMLInputElement>('.wo-in').forEach((inp) =>
      inp.addEventListener('input', () => {
        const s = w!.exercises[+inp.dataset.e!].sets[+inp.dataset.s!];
        s[inp.dataset.f as 'a' | 'b'] = parseNum(inp.value);
        save(true);
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-check]').forEach((b) =>
      b.addEventListener('click', () => {
        const [ei, si] = b.dataset.check!.split(':').map(Number);
        const s = w!.exercises[ei].sets[si];
        s.done = !s.done;
        save();
        render();
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-addset]').forEach((b) =>
      b.addEventListener('click', () => {
        const sets = w!.exercises[+b.dataset.addset!].sets;
        const last = sets.at(-1);
        sets.push({ a: last?.a ?? 0, b: last?.b ?? 0, done: false });
        save();
        render();
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-remove]').forEach((b) =>
      b.addEventListener('click', () => {
        const ei = +b.dataset.remove!;
        const nm = exerciseById(exercises, w!.exercises[ei].exerciseId)?.name ?? 'упражнение';
        if (!confirmFn(`Убрать «${nm}» из этой тренировки?`)) return;
        w!.exercises.splice(ei, 1);
        save();
        render();
      }),
    );
    root.querySelector('#wo-add-ex')!.addEventListener('click', () =>
      mountExercisePicker(document.body, {
        db,
        exclude: w!.exercises.map((e) => e.exerciseId),
        onPick: (ex) => {
          if (!exercises.some((x) => x.id === ex.id)) exercises.push(ex);
          w!.exercises.push({ exerciseId: ex.id, sets: startSets(ex.kind, lastSetsFor(history, ex.id, w!.id)) });
          save();
          render();
        },
      }),
    );
    root.querySelector('#wo-finish')!.addEventListener('click', async () => {
      clearTimeout(saveTimer);
      saveTimer = undefined;
      try {
        await finishWorkout(db, w!, now());
        w = null; // закончена — экран больше ничего не сохраняет
        go('#/w/history');
      } catch (e) {
        const err = root.querySelector<HTMLParagraphElement>('#wo-error')!;
        err.textContent = (e as Error).message;
        err.hidden = false;
        err.scrollIntoView?.({ block: 'center' });
      }
    });
    root.querySelector('#wo-cancel')!.addEventListener('click', async () => {
      if (!confirmFn('Отменить тренировку? Отмеченные подходы не сохранятся.')) return;
      clearTimeout(saveTimer);
      saveTimer = undefined;
      const id = w!.id;
      w = null;
      await cancelWorkout(db, id);
      go('#/w/today');
    });
  };

  void (async () => {
    const [current, programs, hist, exs] = await Promise.all([activeWorkout(db), db.programs(), db.allWorkouts(), allExercises(db)]);
    if (!active) return;
    exercises = exs;
    history = hist;
    if (current) w = current;
    else {
      const program = start === 'free' ? null : start ? (programs.find((p) => p.id === start) ?? null) : nextProgram(programs, hist);
      w = await startWorkout(db, program, now());
    }
    render();
    timer = setInterval(() => {
      const el = root.querySelector('#wo-timer');
      if (el && w) el.textContent = clockFrom(now() - w.startedAt);
    }, 1000);
  })();

  return () => {
    active = false;
    clearInterval(timer);
    if (saveTimer) {
      clearTimeout(saveTimer);
      if (w) void db.putWorkout(w); // не потерять последние цифры при уходе с экрана
    }
  };
}
