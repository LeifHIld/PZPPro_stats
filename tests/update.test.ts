import { describe, expect, it } from 'vitest';
import { isBusy } from '../src/ui/update';

describe('самообновление', () => {
  it('не перезапускает, пока курсор в поле ввода', () => {
    document.body.innerHTML = '<input id="a"><button id="b">x</button>';
    document.getElementById('a')!.focus();
    expect(isBusy()).toBe(true);
    document.getElementById('b')!.focus();
    expect(isBusy()).toBe(false);
  });
});
