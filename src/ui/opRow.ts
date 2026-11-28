// Строка операции — общая для Главной и «Всех операций».

import type { Account, Operation } from '../data/types';
import { category } from '../data/categories';
import { esc, money, when } from './format';

/** `timeOnly` — в списке по дням дата уже в заголовке, показываем только время. */
export function opRow(o: Operation, accounts: Account[], now: number, timeOnly = false): string {
  const c = category(o.categoryId);
  const income = c.kind === 'income';
  const transfer = c.kind === 'savings';
  const letter = (o.description.trim()[0] ?? '•').toUpperCase();
  const acc = accounts.find((a) => a.id === o.accountId);
  const d = new Date(o.time * 1000);
  const time = timeOnly ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : when(o.time, now);
  const meta = [c.name, time, acc?.kind === 'manual' ? acc.name : ''].filter(Boolean).join(' · ');
  const sum = transfer ? money(Math.abs(o.amount)) : (o.amount > 0 ? '+' : '') + money(o.amount);
  return `<li><button type="button" class="op${transfer ? ' is-transfer' : ''}" data-op="${esc(o.id)}">
    <span class="op-ava" style="background:${c.tint};color:${c.color}" aria-hidden="true">${esc(letter)}</span>
    <span class="op-main"><span class="op-name">${esc(o.description)}</span><span class="op-meta">${esc(meta)}</span></span>
    <span class="op-sum${income ? ' is-income' : ''}">${esc(sum)}</span>
  </button></li>`;
}
