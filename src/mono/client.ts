// Запросы в Monobank (api.monobank.ua) с личным токеном. Токен уходит только туда.
// Описание API: https://api.monobank.ua/docs/

import type { Account } from '../data/types';

export const MONO_API = 'https://api.monobank.ua';

export type MonoErrorCode = 'token' | 'rate' | 'network' | 'server';

export class MonoError extends Error {
  constructor(
    readonly code: MonoErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'MonoError';
  }
}

export interface MonoAccount {
  id: string;
  balance: number; // копейки, вместе с кредитным лимитом
  creditLimit: number;
  type: string; // black | white | platinum | iron | fop | yellow | eAid | …
  currencyCode: number;
  maskedPan: string[];
}

export interface MonoJar {
  id: string;
  title: string;
  balance: number;
  goal?: number | null;
  currencyCode: number;
}

export interface MonoClientInfo {
  accounts: MonoAccount[];
  jars?: MonoJar[];
}

type FetchFn = typeof fetch;

/** GET с токеном; ошибки Monobank превращает в понятные MonoError. */
export async function monoGet<T>(path: string, token: string, fetchFn: FetchFn = fetch): Promise<T> {
  let res: Response;
  try {
    res = await fetchFn(MONO_API + path, { headers: { 'X-Token': token } });
  } catch {
    throw new MonoError('network', 'Нет связи с Monobank. Проверьте интернет.');
  }
  if (res.status === 401 || res.status === 403) throw new MonoError('token', 'Токен не подошёл. Проверьте, что скопировали его целиком.');
  if (res.status === 429) throw new MonoError('rate', 'Monobank разрешает обновлять раз в минуту — попробуйте чуть позже.');
  if (!res.ok) throw new MonoError('server', `Monobank не ответил (код ${res.status}). Попробуйте позже.`);
  return (await res.json()) as T;
}

export function fetchClientInfo(token: string, fetchFn: FetchFn = fetch): Promise<MonoClientInfo> {
  return monoGet<MonoClientInfo>('/personal/client-info', token.trim(), fetchFn);
}

const CARD_NAMES: Record<string, string> = {
  black: 'Чёрная карта',
  white: 'Белая карта',
  platinum: 'Платиновая карта',
  iron: 'Iron-карта',
  fop: 'Карта ФОП',
  yellow: 'Детская карта',
  eAid: 'єПідтримка',
  madeInUkraine: 'Карта «Made in Ukraine»',
};

const CURRENCIES: Record<number, string> = { 980: 'UAH', 840: 'USD', 978: 'EUR', 985: 'PLN', 826: 'GBP' };

export function currencyName(code: number): string {
  return CURRENCIES[code] ?? String(code);
}

/** Карты и банки Monobank → счета приложения. Баланс карты — свои деньги, без кредитного лимита. */
export function accountsFromClientInfo(info: MonoClientInfo, now: number): Account[] {
  const cards: Account[] = info.accounts.map((a) => {
    const pan = a.maskedPan?.[0] ?? '';
    const base = CARD_NAMES[a.type] ?? 'Карта Monobank';
    return {
      id: a.id,
      kind: 'mono-card',
      name: a.currencyCode === 980 ? base : `${base} (${currencyName(a.currencyCode)})`,
      balance: a.balance - (a.creditLimit ?? 0),
      currency: a.currencyCode,
      maskedPan: pan ? `•• ${pan.slice(-4)}` : undefined,
      updatedAt: now,
    };
  });
  const jars: Account[] = (info.jars ?? []).map((j) => ({
    id: j.id,
    kind: 'mono-jar',
    name: j.title || 'Банка',
    balance: j.balance,
    currency: j.currencyCode,
    goal: j.goal ? j.goal : undefined,
    updatedAt: now,
  }));
  return [...cards, ...jars];
}
