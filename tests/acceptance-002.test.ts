// R-31: сквозная проверка пунктов «Готово, когда» плана 002 — разделы, «Работа», тренировки, экспорт.
// Проверено вручную на iPhone 29.11.2026 («Всё работает»): открытие бота в Telegram, тёмная тема, установка.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/data/db';
import { renderSwitcher, renderWorkoutTabs, rememberRoute, routeFromHash, startHash } from '../src/ui/sections';
import { botLink, normalizeBotName } from '../src/screens/work';
import { addCustomExercise, createProgram, finishWorkout, lastSetsFor, nextProgram, startWorkout } from '../src/data/workouts';
import { monthCount, perWeek, progressSeries } from '../src/data/workoutStats';
import { makeBackup, parseBackup, restoreBackup } from '../src/data/backup';

const T = Math.floor(new Date(2026, 10, 29, 18).getTime() / 1000);
const DAY = 86400;

describe('план 002 — «Готово, когда»', () => {
  it('все пункты подряд', async () => {
    localStorage.clear();
    // «Вверху есть переключатель «Деньги | Тренировки | Работа»; в «Деньгах» всё как раньше»
    const box = document.createElement('div');
    box.innerHTML = renderSwitcher('money');
    expect([...box.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Деньги', 'Тренировки', 'Работа']);
    expect(routeFromHash('#/home')?.section).toBe('money');
    rememberRoute(routeFromHash('#/w/progress')!);
    expect(startHash()).toBe('#/w/progress');
    box.innerHTML = renderWorkoutTabs('today');
    expect(box.querySelectorAll('a').length).toBe(5);

    // «Работа» открывает бота в Telegram
    expect(botLink(normalizeBotName('@payday_helper_bot')!)).toBe('https://t.me/payday_helper_bot');

    const db = await openDb('acc2-' + Math.random());
    await db.putOperations([{ id: 'money', accountId: 'cash', time: T, amount: -9500, description: 'Кофе', merchantKey: 'кофе', source: 'manual' }]);

    // «Можно составить программу из упражнений (готовых и своих)»
    const own = await addCustomExercise(db, 'Тяга Т-грифа', 'back', 'weight');
    const a = await createProgram(db, 'День A — грудь', ['bench-press', 'run'], T);
    const b = await createProgram(db, 'День B — спина', ['lat-pulldown', own.id], T + 1);

    // «Начать» предлагает следующую по очереди; виден прошлый результат
    expect(nextProgram(await db.programs(), [])?.id).toBe(a.id);
    const w1 = await startWorkout(db, a, T - 7 * DAY);
    w1.exercises[0].sets = [{ a: 60, b: 10, done: true }, { a: 65, b: 8, done: true }];
    w1.exercises[1].sets = [{ a: 20, b: 3.2, done: true }];
    await finishWorkout(db, w1, T - 7 * DAY + 3600);
    expect(nextProgram(await db.programs(), await db.allWorkouts())?.id).toBe(b.id);
    expect(lastSetsFor(await db.allWorkouts(), 'bench-press')?.sets.map((s) => s.a)).toEqual([60, 65]);

    // Подходы и кардио сохраняются; закрытая и снова открытая тренировка продолжается
    const w2 = await startWorkout(db, a, T);
    expect(w2.exercises[0].sets.map((s) => [s.a, s.b])).toEqual([[60, 10], [65, 8]]); // подставлено с прошлого раза
    w2.exercises[0].sets[1] = { a: 70, b: 6, done: true };
    await db.putWorkout(w2);
    expect((await startWorkout(db, null, T + 600)).exercises[0].sets[1]).toEqual({ a: 70, b: 6, done: true }); // «открыли снова»
    await finishWorkout(db, await db.getWorkout(w2.id).then((x) => x!), T + 3600);

    // История и прогресс
    expect((await db.allWorkouts()).filter((w) => w.finishedAt)).toHaveLength(2);
    expect(progressSeries(await db.allWorkouts(), 'bench-press', 'weight').map((p) => p.value)).toEqual([65, 70]);
    expect(perWeek(await db.allWorkouts(), T).reduce((s, w) => s + w.count, 0)).toBe(2);
    expect(monthCount(await db.allWorkouts(), T, 0)).toBe(2);

    // Экспорт/импорт сохраняют и восстанавливают тренировки
    const file = JSON.stringify(await makeBackup(db, T));
    const other = await openDb('acc2-new-' + Math.random());
    await restoreBackup(other, parseBackup(file));
    expect((await other.programs()).map((p) => p.name)).toEqual(['День A — грудь', 'День B — спина']);
    expect((await other.customExercises()).map((e) => e.name)).toEqual(['Тяга Т-грифа']);
    expect((await other.allWorkouts()).length).toBe(2);
    expect((await other.getOperation('money'))?.description).toBe('Кофе'); // и деньги тоже
    other.close();
    db.close();
  });
});
