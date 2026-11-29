import { beforeEach, describe, expect, it } from 'vitest';
import { rememberRoute, renderSwitcher, renderWorkoutTabs, routeFromHash, sectionHash, startHash } from '../src/ui/sections';

describe('разделы (R-22)', () => {
  beforeEach(() => localStorage.clear());

  it('адрес → раздел и вкладка', () => {
    expect(routeFromHash('#/home')).toMatchObject({ section: 'money', tab: 'home' });
    expect(routeFromHash('#/analytics')).toMatchObject({ section: 'money', tab: 'analytics' });
    expect(routeFromHash('#/w/progress')).toMatchObject({ section: 'workouts', tab: 'progress' });
    expect(routeFromHash('#/work')).toMatchObject({ section: 'work' });
    expect(routeFromHash('#/w/nope')).toBeNull();
    expect(routeFromHash('#/settings')).toBeNull();
    expect(routeFromHash('')).toBeNull();
  });

  it('первый запуск — «Деньги», Главная', () => {
    expect(startHash()).toBe('#/home');
  });

  it('запоминает раздел и вкладку в каждом разделе', () => {
    rememberRoute(routeFromHash('#/goals')!);
    rememberRoute(routeFromHash('#/w/history')!);
    expect(startHash()).toBe('#/w/history');
    expect(sectionHash('money')).toBe('#/goals'); // вернуться в «Деньги» — туда, где были
    expect(sectionHash('work')).toBe('#/work');
  });

  it('переключатель: три раздела, выбран один, ссылки ведут на последнюю вкладку', () => {
    rememberRoute(routeFromHash('#/accounts')!);
    const box = document.createElement('nav');
    box.innerHTML = renderSwitcher('workouts');
    const links = [...box.querySelectorAll('a')];
    expect(links.map((a) => a.textContent)).toEqual(['Деньги', 'Тренировки', 'Работа']);
    expect(links.map((a) => a.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(links[0].getAttribute('href')).toBe('#/accounts');
  });

  it('вкладки тренировок как в M-003', () => {
    const box = document.createElement('nav');
    box.innerHTML = renderWorkoutTabs('programs');
    expect([...box.children].map((e) => e.getAttribute('aria-label') ?? e.textContent!.trim())).toEqual([
      'Сегодня', 'История', 'Начать тренировку', 'Прогресс', 'Программы',
    ]);
    expect(box.querySelector('[aria-current="page"]')!.textContent!.trim()).toBe('Программы');
  });
});
