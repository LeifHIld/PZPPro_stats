import { describe, expect, it } from 'vitest';
import { renderTabs, tabFromHash } from '../src/ui/tabs';

describe('вкладки', () => {
  it('берут вкладку из адреса, незнакомое ведёт на Главную', () => {
    expect(tabFromHash('#/accounts')).toBe('accounts');
    expect(tabFromHash('#/goals/x')).toBe('goals');
    expect(tabFromHash('')).toBe('home');
    expect(tabFromHash('#/nope')).toBe('home');
  });

  it('рисуют 4 раздела и «+» по центру, активная одна', () => {
    const box = document.createElement('nav');
    box.innerHTML = renderTabs('analytics');
    const items = [...box.children].map((el) => el.getAttribute('aria-label') ?? el.textContent!.trim());
    expect(items).toEqual(['Главная', 'Счета', 'Добавить операцию', 'Аналитика', 'Цели']);
    const active = box.querySelectorAll('[aria-current="page"]');
    expect(active.length).toBe(1);
    expect(active[0].textContent!.trim()).toBe('Аналитика');
  });
});
