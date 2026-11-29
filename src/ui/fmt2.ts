// Мелкое форматирование для тренировок.

/** 67.5 → «67,5»; 70 → «70». */
export function num(n: number): string {
  return (Math.round(n * 100) / 100).toString().replace('.', ',');
}

/** «67,5» / «67.5» → 67.5; пусто или мусор → 0. */
export function parseNum(s: string): number {
  const v = Number(s.trim().replace(',', '.'));
  return Number.isFinite(v) && v >= 0 ? v : 0;
}

/** Секунды → «1 ч 10 мин» / «42 мин». */
export function duration(sec: number): string {
  const m = Math.max(0, Math.round(sec / 60));
  const h = Math.floor(m / 60);
  return h ? `${h} ч ${String(m % 60).padStart(2, '0')} мин` : `${m} мин`;
}

/** Секунды → «42:15» или «1:05:09». */
export function clockFrom(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
