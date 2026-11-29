import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, openDb } from '../src/data/db';
import { BUILTIN_EXERCISES, GROUPS, setColumns } from '../src/data/exercises';
import { addCustomExercise, allExercises, createProgram, nextProgram } from '../src/data/workouts';
import type { Workout } from '../src/data/types';

const T = 1764400000;

describe('хранилище тренировок (R-24)', () => {
  it('обновление с базы денег (v1) — деньги на месте, появились хранилища тренировок', async () => {
    const name = 'wk-up-' + Math.random();
    const v1 = await openDb(name, MIGRATIONS.slice(0, 1));
    await v1.putOperations([{ id: 'a', accountId: 'cash', time: 100, amount: -9500, description: 'Кофе', merchantKey: 'кофе', source: 'manual' }]);
    await v1.setMeta('mode', 'mono');
    v1.close();

    const v2 = await openDb(name);
    expect((await v2.getOperation('a'))?.description).toBe('Кофе');
    expect(await v2.getMeta('mode')).toBe('mono');
    expect(await v2.programs()).toEqual([]);
    expect(await v2.allWorkouts()).toEqual([]);
    v2.close();
  });

  it('готовый список: около 30 упражнений, id не повторяются, у всех есть группа', () => {
    expect(BUILTIN_EXERCISES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(BUILTIN_EXERCISES.map((e) => e.id)).size).toBe(BUILTIN_EXERCISES.length);
    for (const e of BUILTIN_EXERCISES) expect(GROUPS.some((g) => g.id === e.group)).toBe(true);
    expect(setColumns('weight')).toEqual(['кг', 'повторы']);
    expect(setColumns('cardio')).toEqual(['мин', 'км']);
  });

  it('свои упражнения сохраняются, дубли по названию не плодятся', async () => {
    const db = await openDb('wk-' + Math.random());
    const ex = await addCustomExercise(db, '  Тяга   Т-грифа ', 'back', 'weight');
    expect(ex).toMatchObject({ name: 'Тяга Т-грифа', custom: true });
    expect((await addCustomExercise(db, 'тяга т-грифа', 'back', 'weight')).id).toBe(ex.id);
    expect((await addCustomExercise(db, 'жим лёжа', 'chest', 'weight')).id).toBe('bench-press'); // уже есть в готовых
    expect((await allExercises(db)).length).toBe(BUILTIN_EXERCISES.length + 1);
    await expect(addCustomExercise(db, ' ', 'back', 'weight')).rejects.toThrow();
    db.close();
  });

  it('программы — по порядку; очередь A → B → C → A', async () => {
    const db = await openDb('wk-' + Math.random());
    const a = await createProgram(db, 'День A — грудь', ['bench-press', 'dips'], T);
    const b = await createProgram(db, 'День B — спина', ['lat-pulldown', 'pull-ups'], T + 1);
    const c = await createProgram(db, 'День C — ноги', ['squat'], T + 2);
    const list = await db.programs();
    expect(list.map((p) => p.name)).toEqual(['День A — грудь', 'День B — спина', 'День C — ноги']);

    const w = (programId: string, startedAt: number, finished = true): Workout => ({
      id: 'w' + startedAt, programId, name: '', startedAt, finishedAt: finished ? startedAt + 3600 : undefined, exercises: [],
    });
    expect(nextProgram(list, [])?.id).toBe(a.id);
    expect(nextProgram(list, [w(a.id, 1)])?.id).toBe(b.id);
    expect(nextProgram(list, [w(a.id, 1), w(b.id, 2)])?.id).toBe(c.id);
    expect(nextProgram(list, [w(b.id, 2), w(c.id, 3)])?.id).toBe(a.id);
    expect(nextProgram(list, [w(a.id, 1), w(c.id, 5, false)])?.id).toBe(b.id); // незаконченная не считается

    await db.putWorkout(w(b.id, T));
    expect((await db.workoutsBetween(T - 1, T + 1)).length).toBe(1);
    await db.deleteProgram(c.id);
    expect((await db.programs()).length).toBe(2);
    db.close();
  });
});
