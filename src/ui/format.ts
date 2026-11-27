// Форматирование для экрана.

const NBSP = ' ';

/** 2438000 копеек → «24 380 ₴»; копейки показываем, только если они есть. Знак минуса — «−». */
export function money(kopecks: number, currency = 980): string {
  const sign = kopecks < 0 ? '−' : '';
  const abs = Math.abs(kopecks);
  const whole = Math.floor(abs / 100);
  const cents = abs % 100;
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const symbol = currency === 980 ? '₴' : currency === 840 ? '$' : currency === 978 ? '€' : '';
  const num = cents ? `${grouped},${String(cents).padStart(2, '0')}` : grouped;
  return `${sign}${num}${symbol ? NBSP + symbol : ''}`;
}

/** Экранирует текст для вставки в разметку. */
export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
