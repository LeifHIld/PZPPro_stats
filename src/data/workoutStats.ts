// Подсчёты по тренировкам: неделя, история, прогресс (R-27…R-29).

import type { Workout, WorkoutSet } from './types';
import type { Exercise, ExerciseKind } from './exercises';
import { exerciseById } from './workouts';

const DAY = 86400;
const DAY_NAMES = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export const finished = (ws: Workout[]) => ws.filter((w) => !!w.finishedAt).sort((a, b) => b.startedAt - a.startedAt);

/** Начало недели (понедельник, 00:00) для момента t. */
export function weekStart(t: number): number {
  const d = new Date(t * 1000);
  const back = (d.getDay() + 6) % 7;
  return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime() / 1000);
}

/** Текущая неделя кружками: в какие дни была тренировка, где сегодня. */
export function weekDays(ws: Workout[], now: number): { name: string; done: boolean; today: boolean }[] {
  const start = weekStart(now);
  const today = (new Date(now * 1000).getDay() + 6) % 7;
  const days = DAY_NAMES.map((name, i) => ({ name, done: false, today: i === today }));
  for (const w of finished(ws)) {
    if (w.startedAt < start || w.startedAt >= start + 7 * DAY + 3600) continue;
    days[(new Date(w.startedAt * 1000).getDay() + 6) % 7].done = true;
  }
  return days;
}

/** Сколько поднято за тренировку, кг (вес × повторы по отмеченным подходам «с весом»). */
export function tonnage(w: Workout, exercises: Exercise[]): number {
  let kg = 0;
  for (const e of w.exercises) {
    if ((exerciseById(exercises, e.exerciseId)?.kind ?? 'weight') !== 'weight') continue;
    for (const s of e.sets) if (s.done) kg += s.a * s.b;
  }
  return kg;
}

/** Километры кардио за тренировку. */
export function distance(w: Workout, exercises: Exercise[]): number {
  let km = 0;
  for (const e of w.exercises) {
    if (exerciseById(exercises, e.exerciseId)?.kind !== 'cardio') continue;
    for (const s of e.sets) if (s.done) km += s.b;
  }
  return km;
}

export function doneSets(w: Workout): number {
  return w.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
}

/** Лучший подход: вес — по весу, потом повторам; свой вес — по повторам; кардио — по км, потом минутам. */
export function bestSet(kind: ExerciseKind, sets: WorkoutSet[]): WorkoutSet | null {
  const done = sets.filter((s) => s.done);
  if (!done.length) return null;
  const score = (s: WorkoutSet) => (kind === 'weight' ? s.a * 1000 + s.b : kind === 'body' ? s.b * 1000 + s.a : s.b * 1000 + s.a);
  return done.reduce((best, s) => (score(s) > score(best) ? s : best));
}

/** Главная цифра прогресса: вес — кг, свой вес — повторы, кардио — км. */
export function bestValue(kind: ExerciseKind, s: WorkoutSet): number {
  return kind === 'weight' ? s.a : s.b;
}

/** Лучший подход упражнения в каждой тренировке, по времени (старые → новые). */
export function progressSeries(ws: Workout[], exerciseId: string, kind: ExerciseKind): { t: number; set: WorkoutSet; value: number }[] {
  const out: { t: number; set: WorkoutSet; value: number }[] = [];
  for (const w of [...finished(ws)].reverse()) {
    const e = w.exercises.find((x) => x.exerciseId === exerciseId);
    const b = e && bestSet(kind, e.sets);
    if (b) out.push({ t: w.startedAt, set: b, value: bestValue(kind, b) });
  }
  return out;
}

/** Упражнения, которые уже делали — для выбора в «Прогрессе» (чаще — выше). */
export function doneExerciseIds(ws: Workout[]): string[] {
  const count = new Map<string, number>();
  for (const w of finished(ws)) for (const e of w.exercises) if (e.sets.some((s) => s.done)) count.set(e.exerciseId, (count.get(e.exerciseId) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/** Тренировок по неделям: последние n недель, текущая — последней. */
export function perWeek(ws: Workout[], now: number, n = 8): { start: number; label: string; count: number }[] {
  const cur = weekStart(now);
  const list = Array.from({ length: n }, (_, i) => {
    const start = weekStart(cur - (n - 1 - i) * 7 * DAY + 12 * 3600);
    const d = new Date(start * 1000);
    return { start, label: `${d.getDate()}.${d.getMonth() + 1}`, count: 0 };
  });
  for (const w of finished(ws)) {
    const ws_ = weekStart(w.startedAt);
    const item = list.find((x) => x.start === ws_);
    if (item) item.count++;
  }
  return list;
}

/** Тренировок за календарный месяц (back: 0 — этот, 1 — прошлый). */
export function monthCount(ws: Workout[], now: number, back: number): number {
  const d = new Date(now * 1000);
  const from = new Date(d.getFullYear(), d.getMonth() - back, 1).getTime() / 1000;
  const to = new Date(d.getFullYear(), d.getMonth() - back + 1, 1).getTime() / 1000;
  return finished(ws).filter((w) => w.startedAt >= from && w.startedAt < to).length;
}

/** Время в тренировках за месяц, секунды. */
export function monthTime(ws: Workout[], now: number): number {
  const d = new Date(now * 1000);
  const from = new Date(d.getFullYear(), d.getMonth(), 1).getTime() / 1000;
  return finished(ws).filter((w) => w.startedAt >= from).reduce((s, w) => s + (w.finishedAt! - w.startedAt), 0);
}
