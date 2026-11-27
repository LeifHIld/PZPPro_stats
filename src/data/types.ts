// Что хранится на телефоне. Деньги — в копейках (целые числа, как отдаёт Monobank),
// время — в секундах Unix (тоже как у Monobank).

export type AccountKind = 'mono-card' | 'mono-jar' | 'manual';

export interface Account {
  id: string;
  kind: AccountKind;
  name: string; // «Чёрная карта», «Наличные», «Отпуск в Карпатах»
  balance: number; // копейки
  currency: number; // код ISO 4217: 980 — гривна
  maskedPan?: string; // «•• 4821»
  goal?: number; // цель банки, копейки
  updatedAt: number; // секунды
}

export type OperationSource = 'mono' | 'manual';

export interface Operation {
  id: string; // у Monobank — его id, у ручных — «m-…»
  accountId: string;
  time: number; // секунды
  amount: number; // копейки; минус — расход, плюс — доход
  description: string; // «Сільпо»
  merchantKey: string; // ключ магазина для правил категорий (нормализованное описание)
  mcc?: number; // код типа магазина от Monobank
  categoryId?: string;
  categoryManual?: boolean; // категорию поменял человек — не трогать при обновлении
  comment?: string;
  source: OperationSource;
}

/** «Всегда относить магазин к категории» (план 001 v2). */
export interface CategoryRule {
  merchantKey: string;
  categoryId: string;
  at: number;
}

/** Лимит на месяц по категории. */
export interface Budget {
  categoryId: string;
  limit: number; // копейки
}
