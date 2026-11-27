// Категории операций и как их угадывать (задача R-11, решение D-02).
//
// Порядок: 1) правило «всегда относить магазин к категории» (R-12),
//          2) перевод в банку / из банки и округления → «Накопления»,
//          3) приход денег → «Доходы»,
//          4) тип магазина (MCC от Monobank) → категория,
//          5) иначе «Другое».

import type { CategoryRule, Operation } from './types';

export type CategoryKind = 'expense' | 'income' | 'savings';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string; // цвет значка (светлая тема, как на макете)
  tint: string; // фон значка
}

export const CATEGORIES: Category[] = [
  { id: 'food', name: 'Продукты', kind: 'expense', color: '#5847E0', tint: '#ECEAFD' },
  { id: 'cafe', name: 'Кафе', kind: 'expense', color: '#B02E6E', tint: '#FBE8F1' },
  { id: 'transport', name: 'Транспорт', kind: 'expense', color: '#0A7280', tint: '#E2F4F6' },
  { id: 'home', name: 'Дом', kind: 'expense', color: '#A85308', tint: '#FCEFE2' },
  { id: 'clothes', name: 'Одежда', kind: 'expense', color: '#3B6FD4', tint: '#E6EEFB' },
  { id: 'health', name: 'Здоровье', kind: 'expense', color: '#0F7B55', tint: '#E3F4EC' },
  { id: 'fun', name: 'Развлечения', kind: 'expense', color: '#8E3BB8', tint: '#F3E8FA' },
  { id: 'subscriptions', name: 'Связь и подписки', kind: 'expense', color: '#3F5B8C', tint: '#E8EDF6' },
  { id: 'transfers', name: 'Переводы', kind: 'expense', color: '#5F6378', tint: '#EEEFF4' },
  { id: 'cash', name: 'Снятие наличных', kind: 'expense', color: '#5F6378', tint: '#EEEFF4' },
  { id: 'other', name: 'Другое', kind: 'expense', color: '#5F6378', tint: '#EEEFF4' },
  { id: 'savings', name: 'Накопления', kind: 'savings', color: '#0F7B55', tint: '#E3F4EC' },
  { id: 'income', name: 'Доходы', kind: 'income', color: '#0F7B55', tint: '#E3F4EC' },
];

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export function category(id: string | undefined): Category {
  return BY_ID.get(id ?? '') ?? BY_ID.get('other')!;
}

// Коды типов магазинов (MCC) → категория. Диапазоны включительно.
const MCC: [number, number, string][] = [
  [5411, 5411, 'food'], [5422, 5422, 'food'], [5441, 5441, 'food'], [5451, 5451, 'food'], [5462, 5462, 'food'], [5499, 5499, 'food'],
  [5300, 5300, 'food'], [5921, 5921, 'food'],
  [5811, 5814, 'cafe'],
  [4011, 4131, 'transport'], [4411, 4411, 'transport'], [4511, 4511, 'transport'], [4582, 4582, 'transport'], [4784, 4789, 'transport'],
  [5511, 5599, 'transport'], [7511, 7549, 'transport'], [3000, 3999, 'transport'], [5172, 5172, 'transport'],
  [4900, 4900, 'home'], [5039, 5039, 'home'], [5200, 5299, 'home'], [5712, 5722, 'home'], [7210, 7217, 'home'], [1520, 1799, 'home'],
  [5137, 5137, 'clothes'], [5611, 5699, 'clothes'], [5931, 5931, 'clothes'], [5948, 5948, 'clothes'], [7251, 7251, 'clothes'],
  [5047, 5047, 'health'], [5122, 5122, 'health'], [5912, 5912, 'health'], [5975, 5976, 'health'], [8011, 8099, 'health'], [7230, 7230, 'health'], [7297, 7298, 'health'],
  [7832, 7841, 'fun'], [7911, 7999, 'fun'], [5940, 5949, 'fun'], [5733, 5735, 'fun'], [4722, 4722, 'fun'], [7011, 7011, 'fun'],
  [4812, 4816, 'subscriptions'], [4899, 4899, 'subscriptions'], [5815, 5818, 'subscriptions'], [5968, 5968, 'subscriptions'],
  [4829, 4829, 'transfers'], [6012, 6012, 'transfers'], [6050, 6051, 'transfers'], [6529, 6540, 'transfers'],
  [6010, 6011, 'cash'],
];

export function categoryByMcc(mcc: number | undefined): string {
  if (mcc === undefined) return 'other';
  for (const [from, to, id] of MCC) if (mcc >= from && mcc <= to) return id;
  return 'other';
}

const norm = (s: string) => s.toLowerCase().replace(/[«»"']/g, '').replace(/\s+/g, ' ').trim();

/**
 * Перевод в банку / из банки или округление («Відкладати решту»).
 * В выписке карты Monobank такие операции подписаны «На банку …», «З банки …», «Поповнення банки …»
 * или названием самой банки; округления — «Округлення …» / «Решта …».
 */
export function isSavingsTransfer(description: string, jarTitles: string[], mcc?: number): boolean {
  const d = norm(description);
  // \b в JS не работает с кириллицей — границу слова задаём явно
  if (/(^|\s)(на|з|із|из|с) банк[уиі](?=\s|$)/.test(d) || /(поповнення|пополнение) банки/.test(d)) return true;
  if (/^(округлен|округлення|решта|відкладена решта|сдача)/.test(d)) return true;
  // Название банки в описании — только у переводов (MCC 4829), чтобы кафе «Еда» не стало банкой «Еда»
  if (mcc !== undefined && mcc !== 4829) return false;
  return jarTitles.some((t) => {
    const title = norm(t);
    return title.length >= 3 && (d === title || d.endsWith(` ${title}`) || d.startsWith(`${title} `));
  });
}

/** Категория для операции (без учёта ручной правки — её хранилище не затирает). */
export function categorize(op: Pick<Operation, 'amount' | 'description' | 'mcc' | 'merchantKey'>, jarTitles: string[], rules: Map<string, string>): string {
  const rule = rules.get(op.merchantKey);
  if (rule) return rule;
  if (isSavingsTransfer(op.description, jarTitles, op.mcc)) return 'savings';
  if (op.amount > 0) return 'income';
  return categoryByMcc(op.mcc);
}

export function rulesMap(rules: CategoryRule[]): Map<string, string> {
  return new Map(rules.map((r) => [r.merchantKey, r.categoryId]));
}
