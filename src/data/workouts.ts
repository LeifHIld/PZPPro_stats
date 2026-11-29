// Тренировки: упражнения (готовые + свои), программы и их очередь (план 002, R-24).
// Сама тренировка — старт, подходы, конец — R-26.

import type { Db } from './db';
import type { Program, Workout } from './types';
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
