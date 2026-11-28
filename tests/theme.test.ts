import { describe, expect, it } from 'vitest';
import { applyTheme, getTheme, setTheme } from '../src/ui/theme';

describe('тема (R-19)', () => {
  it('по умолчанию — как в iPhone; ручной выбор запоминается и ставится на страницу', () => {
    localStorage.clear();
    document.head.innerHTML = '<meta name="theme-color" content="#F3F4F9" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#0D0E16" media="(prefers-color-scheme: dark)">';
    expect(getTheme()).toBe('auto');

    setTheme('dark');
    expect(getTheme()).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect([...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((m) => m.content)).toEqual(['#0D0E16', '#0D0E16']);

    setTheme('auto');
    expect(localStorage.getItem('stats-theme')).toBeNull();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect([...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((m) => m.content)).toEqual(['#F3F4F9', '#0D0E16']);

    applyTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
