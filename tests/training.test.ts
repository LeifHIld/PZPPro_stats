import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/data/db';
import { activeWorkout, cancelWorkout, createProgram, finishWorkout, lastSetsFor, nextProgram, setCounts, startWorkout } from '../src/data/workouts';
import { bestSet, perWeek, progressSeries, tonnage, weekDays, weekStart } from '../src/data/workoutStats';
import { BUILTIN_EXERCISES } from '../src/data/exercises';
import { makeBackup, parseBackup, restoreBackup } from '../src/data/backup';
import { mountWorkoutToday } from '../src/screens/workoutToday';
import { mountProgramEdit, programLetter } from '../src/screens/programs';
import { mountWorkout, setText } from '../src/screens/workout';
import { mountWorkoutHistory, mountWorkoutProgress, liftedText } from '../src/screens/workoutHistory';
import { matchExercise } from '../src/screens/exercisePicker';
import { clockFrom, duration, num, parseNum } from '../src/ui/fmt2';
import type { Workout } from '../src/data/types';

const T = Math.floor(new Date(2026, 10, 29, 18, 20).getTime() / 1000); // воскресенье, 29 ноября 2026
const DAY = 86400;
const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(cond: () => boolean) {
  for (let i = 0; i < 400 && !cond(); i++) await tick();
  expect(cond()).toBe(true);
}
const fresh = () => openDb('tr-' + Math.random());

describe('форматирование', () => {
  it('числа, длительность, таймер', () => {
    expect(num(67.5)).toBe('67,5');
    expect(parseNum('67,5')).toBe(67.5);
    expect(parseNum('абв')).toBe(0);
    expect(duration(70 * 60)).toBe('1 ч 10 мин');
    expect(duration(42 * 60)).toBe('42 мин');
    expect(clockFrom(42 * 60 + 15)).toBe('42:15');
    expect(setText('weight', { a: 65, b: 8, done: true })).toBe('65×8');
    expect(setText('body', { a: 0, b: 12, done: true })).toBe('×12');
    expect(setText('cardio', { a: 20, b: 3.2, done: true })).toBe('20 мин · 3,2 км');
    expect(liftedText(6850)).toBe('поднято 6,9 т');
    expect(programLetter('День B — спина')).toBe('B');
    expect(matchExercise(BUILTIN_EXERCISES.find((e) => e.id === 'bench-press')!, 'ЖИМ ЛЕЖ')).toBe(true); // е/ё
  });
});

describe('тренировка (R-26)', () => {
  it('старт по программе: подходы как в прошлый раз; закрыли — продолжается; конец — только отмеченные', async () => {
    const db = await fresh();
    const b = await createProgram(db, 'День B — спина', ['lat-pulldown', 'run'], T);
    const past: Workout = {
      id: 'old', programId: b.id, name: b.name, startedAt: T - 7 * DAY, finishedAt: T - 7 * DAY + 3600,
      exercises: [{ exerciseId: 'lat-pulldown', sets: [{ a: 50, b: 10, done: true }, { a: 55, b: 8, done: true }, { a: 55, b: 6, done: false }] }],
    };
    await db.putWorkout(past);

    const w = await startWorkout(db, b, T);
    expect(w.exercises[0].sets).toEqual([{ a: 50, b: 10, done: false }, { a: 55, b: 8, done: false }]); // только сделанные в прошлый раз
    expect(w.exercises[1].sets).toEqual([{ a: 0, b: 0, done: false }]); // бег впервые — 1 подход
    expect((await activeWorkout(db))?.id).toBe(w.id);
    expect((await startWorkout(db, null, T + 60)).id).toBe(w.id); // уже идёт — не создаём новую
    expect(lastSetsFor([past], 'lat-pulldown')?.sets).toHaveLength(2);

    w.exercises[0].sets[0].done = true;
    expect(setCounts(w)).toEqual({ done: 1, total: 3 });
    const fin = await finishWorkout(db, w, T + 3600);
    expect(fin.exercises).toEqual([{ exerciseId: 'lat-pulldown', sets: [{ a: 50, b: 10, done: true }] }]);
    expect(await activeWorkout(db)).toBeNull();
    expect(nextProgram(await db.programs(), await db.allWorkouts())?.id).toBe(b.id); // одна программа — снова она
    db.close();
  });

  it('нельзя закончить без отмеченных подходов; отмена удаляет', async () => {
    const db = await fresh();
    const w = await startWorkout(db, null, T);
    await expect(finishWorkout(db, w, T + 60)).rejects.toThrow('хотя бы один подход');
    await cancelWorkout(db, w.id);
    expect(await db.allWorkouts()).toEqual([]);
    expect(await activeWorkout(db)).toBeNull();
    db.close();
  });
});

describe('подсчёты (R-27…R-29)', () => {
  const wk = (startedAt: number, sets: [number, number][], exerciseId = 'bench-press'): Workout => ({
    id: 'w' + startedAt, name: 'A', startedAt, finishedAt: startedAt + 3600, exercises: [{ exerciseId, sets: sets.map(([a, b]) => ({ a, b, done: true })) }],
  });

  it('неделя кружками, поднятый вес, лучший подход, ряд прогресса', () => {
    const mon = weekStart(T);
    expect(new Date(mon * 1000).getDay()).toBe(1);
    const ws = [wk(mon + 10 * 3600, [[60, 10]]), wk(mon + 3 * DAY + 10 * 3600, [[65, 8]]), wk(mon - DAY, [[50, 10]])];
    expect(weekDays(ws, T).map((d) => d.done)).toEqual([true, false, false, true, false, false, false]);
    expect(weekDays(ws, T)[6].today).toBe(true);
    expect(tonnage(ws[0], BUILTIN_EXERCISES)).toBe(600);
    expect(bestSet('weight', [{ a: 60, b: 10, done: true }, { a: 70, b: 6, done: true }, { a: 80, b: 1, done: false }])).toEqual({ a: 70, b: 6, done: true });
    expect(progressSeries(ws, 'bench-press', 'weight').map((p) => p.value)).toEqual([50, 60, 65]);
    const weeks = perWeek(ws, T);
    expect(weeks).toHaveLength(8);
    expect(weeks.at(-1)!.count).toBe(2);
    expect(weeks.at(-2)!.count).toBe(1);
  });
});

describe('экраны тренировок', () => {
  it('первый раз → «Начнём с программы»; есть программа → «Начать «День A»»', async () => {
    const db = await fresh();
    const root = document.createElement('div');
    document.body.appendChild(root);
    let stop = mountWorkoutToday(root, { db, now: () => T });
    await until(() => root.textContent!.includes('Начнём с программы'));
    stop();
    await createProgram(db, 'День A — грудь', ['bench-press'], T);
    stop = mountWorkoutToday(root, { db, now: () => T });
    await until(() => !!root.querySelector('.wt-hero-btn'));
    expect(root.querySelector('.wt-hero-btn')!.textContent).toBe('Начать «День A»');
    stop();
    root.remove();
    db.close();
  });

  it('правка программы: название + упражнения сохраняются', async () => {
    const db = await fresh();
    const root = document.createElement('div');
    document.body.appendChild(root);
    const go = vi.fn();
    mountProgramEdit(root, { db, id: 'new', now: () => T, go });
    await until(() => !!root.querySelector('#pe-name'));
    root.querySelector<HTMLButtonElement>('#pe-done')!.click();
    await until(() => !root.querySelector<HTMLElement>('#pe-error')!.hidden); // без названия — нельзя
    const input = root.querySelector<HTMLInputElement>('#pe-name')!;
    input.value = 'День C — ноги';
    input.dispatchEvent(new Event('input'));
    root.querySelector<HTMLButtonElement>('#pe-add')!.click();
    await until(() => !!document.querySelector('[data-ex="squat"]'));
    document.querySelector<HTMLButtonElement>('[data-ex="squat"]')!.click();
    await until(() => root.textContent!.includes('Присед со штангой'));
    root.querySelector<HTMLButtonElement>('#pe-done')!.click();
    await until(() => go.mock.calls.length > 0);
    expect((await db.programs()).map((p) => [p.name, p.exerciseIds])).toEqual([['День C — ноги', ['squat']]]);
    root.remove();
    db.close();
  });

  it('экран тренировки: ввод, галочка, «+ Подход», «Закончить» → история и прогресс', async () => {
    const db = await fresh();
    const a = await createProgram(db, 'День A — грудь', ['bench-press'], T);
    const root = document.createElement('div');
    document.body.appendChild(root);
    const go = vi.fn();
    let clock = T;
    const stop = mountWorkout(root, { db, start: a.id, now: () => clock, go, confirmFn: () => true });
    await until(() => root.querySelectorAll('.wo-in').length === 6); // 3 подхода × 2 поля
    const [w1, r1] = [...root.querySelectorAll<HTMLInputElement>('.wo-in')];
    w1.value = '60';
    w1.dispatchEvent(new Event('input'));
    r1.value = '10';
    r1.dispatchEvent(new Event('input'));
    root.querySelector<HTMLButtonElement>('[data-check="0:0"]')!.click();
    await until(() => root.querySelector('[data-check="0:0"]')!.getAttribute('aria-pressed') === 'true');
    root.querySelector<HTMLButtonElement>('[data-addset="0"]')!.click();
    await until(() => root.querySelectorAll('.wo-in').length === 8);
    clock = T + 70 * 60;
    root.querySelector<HTMLButtonElement>('#wo-finish')!.click();
    await until(() => go.mock.calls.length > 0);
    expect(go).toHaveBeenCalledWith('#/w/history');
    stop();
    await new Promise((r) => setTimeout(r, 500));
    const all = await db.allWorkouts();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ finishedAt: T + 70 * 60, exercises: [{ exerciseId: 'bench-press', sets: [{ a: 60, b: 10, done: true }] }] });

    root.innerHTML = '';
    mountWorkoutHistory(root, { db, now: () => T + DAY });
    await until(() => !!root.querySelector('.wh-item'));
    expect(root.textContent).toContain('60×10');
    expect(root.textContent).toContain('1 ч 10 мин');
    root.innerHTML = '';
    mountWorkoutProgress(root, { db, now: () => T + DAY });
    await until(() => !!root.querySelector('.wp-big'));
    expect(root.querySelector('.wp-big')!.textContent).toBe('60 кг');
    root.remove();
    db.close();
  });
});

describe('экспорт и импорт с тренировками (R-30)', () => {
  it('программы, свои упражнения и тренировки — в файле и восстанавливаются; старый файл без них тоже принимается', async () => {
    const db = await fresh();
    await createProgram(db, 'День A — грудь', ['bench-press'], T);
    await db.putExercise({ id: 'ex-my', name: 'Моё', group: 'back', kind: 'weight', custom: true });
    const w = await startWorkout(db, null, T);
    w.exercises.push({ exerciseId: 'ex-my', sets: [{ a: 40, b: 10, done: true }] });
    await finishWorkout(db, w, T + 60);
    const text = JSON.stringify(await makeBackup(db, T));
    db.close();

    const other = await fresh();
    await restoreBackup(other, parseBackup(text));
    expect((await other.programs()).map((p) => p.name)).toEqual(['День A — грудь']);
    expect((await other.customExercises()).map((e) => e.name)).toEqual(['Моё']);
    expect((await other.allWorkouts())[0].exercises[0].sets[0].a).toBe(40);

    const old = JSON.parse(text);
    delete old.data.exercises;
    delete old.data.programs;
    delete old.data.workouts;
    await restoreBackup(other, parseBackup(JSON.stringify(old)));
    expect(await other.programs()).toEqual([]);
    expect(await other.allWorkouts()).toEqual([]);
    other.close();
  });
});
