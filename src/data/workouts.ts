// Тренировки: упражнения (готовые + свои), программы и их очередь (план 002, R-24).
// Сама тренировка — старт, подходы, конец — R-26.

import type { Db } from './db';
import type { Program, Workout, WorkoutSet } from './types';
import { BUILTIN_EXERCISES, type Exercise, type ExerciseKind, type MuscleGroup } from './exercises';

const rid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Все упражнения: готовые + свои (свои — после готовых своей группы). */
export async function allExercises(db: Db): Promise<Exercise[]> {
  return [...BUILTIN_EXERCISES, ...(await db.customExercises())];
}

export function exerciseById(list: Exercise[], id: string): Exercise | undefined {
  return list.find((x) => x.id === id);
}

/** Своё упражнение. Если такое уже есть (без учёта регистра) — возвращает его. */
export async function addCustomExercise(db: Db, name: string, group: MuscleGroup, kind: ExerciseKind): Promise<Exercise> {
  const title = name.trim().replace(/\s+/g, ' ');
  if (!title) throw new Error('Введите название упражнения');
  const same = (await allExercises(db)).find((x) => x.name.toLowerCase() === title.toLowerCase());
  if (same) return same;
  const ex: Exercise = { id: rid('ex'), name: title, group, kind, custom: true };
  await db.putExercise(ex);
  return ex;
}

/** Новая программа — в конец очереди. */
export async function createProgram(db: Db, name: string, exerciseIds: string[], now: number): Promise<Program> {
  const title = name.trim();
  if (!title) throw new Error('Введите название программы');
  const list = await db.programs();
  const p: Program = { id: rid('prog'), name: title, exerciseIds, order: (list.at(-1)?.order ?? -1) + 1, createdAt: now };
  await db.putProgram(p);
  return p;
}

// ---------- идущая тренировка (R-26) ----------

/** id тренировки, которая сейчас идёт: закрыли приложение — при открытии продолжаем её. */
export const META_ACTIVE_WORKOUT = 'activeWorkout';

/** Подходы упражнения в последней законченной тренировке («в прошлый раз»). */
export function lastSetsFor(workouts: Workout[], exerciseId: string, exceptId?: string): { at: number; sets: WorkoutSet[] } | null {
  const done = workouts
    .filter((w) => w.finishedAt && w.id !== exceptId)
    .sort((a, b) => b.startedAt - a.startedAt);
  for (const w of done) {
    const ex = w.exercises.find((x) => x.exerciseId === exerciseId);
    const sets = ex?.sets.filter((s) => s.done) ?? [];
    if (sets.length) return { at: w.startedAt, sets };
  }
  return null;
}

/** Подходы для старта: как в прошлый раз (неотмеченными), иначе 3 пустых (кардио — 1). */
export function startSets(kind: ExerciseKind, last: { sets: WorkoutSet[] } | null): WorkoutSet[] {
  if (last) return last.sets.map((s) => ({ a: s.a, b: s.b, done: false }));
  const n = kind === 'cardio' ? 1 : 3;
  return Array.from({ length: n }, () => ({ a: 0, b: 0, done: false }));
}

export async function activeWorkout(db: Db): Promise<Workout | null> {
  const id = await db.getMeta<string>(META_ACTIVE_WORKOUT);
  if (!id) return null;
  const w = await db.getWorkout(id);
  return w && !w.finishedAt ? w : null;
}

/** Начинает тренировку по программе (или пустую). Если уже идёт другая — возвращает её. */
export async function startWorkout(db: Db, program: Program | null, now: number): Promise<Workout> {
  const current = await activeWorkout(db);
  if (current) return current;
  const [exercises, history] = await Promise.all([allExercises(db), db.allWorkouts()]);
  const w: Workout = {
    id: rid('w'),
    programId: program?.id,
    name: program?.name ?? 'Тренировка',
    startedAt: now,
    exercises: (program?.exerciseIds ?? []).map((exerciseId) => {
      const kind = exerciseById(exercises, exerciseId)?.kind ?? 'weight';
      return { exerciseId, sets: startSets(kind, lastSetsFor(history, exerciseId)) };
    }),
  };
  await db.putWorkout(w);
  await db.setMeta(META_ACTIVE_WORKOUT, w.id);
  return w;
}

export function setCounts(w: Workout): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const e of w.exercises) for (const s of e.sets) {
    total++;
    if (s.done) done++;
  }
  return { done, total };
}

/** Заканчивает: остаются только отмеченные подходы. Если не отмечено ни одного — ошибка. */
export async function finishWorkout(db: Db, w: Workout, now: number): Promise<Workout> {
  const exercises = w.exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) })).filter((e) => e.sets.length);
  if (!exercises.length) throw new Error('Отметьте галочкой хотя бы один подход — или отмените тренировку.');
  const done: Workout = { ...w, exercises, finishedAt: now };
  await db.putWorkout(done);
  await db.deleteMeta(META_ACTIVE_WORKOUT);
  return done;
}

export async function cancelWorkout(db: Db, id: string): Promise<void> {
  await db.deleteWorkout(id);
  await db.deleteMeta(META_ACTIVE_WORKOUT);
}

/**
 * Следующая программа по очереди: та, что идёт после программы последней законченной тренировки.
 * Если тренировок по программам ещё не было — первая.
 */
export function nextProgram(programs: Program[], workouts: Workout[]): Program | null {
  if (!programs.length) return null;
  const last = workouts
    .filter((w) => w.finishedAt && w.programId && programs.some((p) => p.id === w.programId))
    .sort((a, b) => b.startedAt - a.startedAt)[0];
  if (!last) return programs[0];
  const i = programs.findIndex((p) => p.id === last.programId);
  return programs[(i + 1) % programs.length];
}
