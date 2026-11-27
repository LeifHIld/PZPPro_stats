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

const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'нояб', 'дек'];
const MONTHS_FULL = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WEEKDAYS = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** «Сегодня, 18:40», «Вчера, 09:12», «24 нояб». */
export function when(sec: number, nowSec: number): string {
  const d = new Date(sec * 1000);
  const days = Math.round((dayStart(new Date(nowSec * 1000)) - dayStart(d)) / 86400000);
  if (days === 0) return `Сегодня, ${hhmm(d)}`;
  if (days === 1) return `Вчера, ${hhmm(d)}`;
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

/** «сегодня в 14:32», «вчера в 21:10», «24 нояб в 08:05». */
export function updatedAt(sec: number, nowSec: number): string {
  const d = new Date(sec * 1000);
  const days = Math.round((dayStart(new Date(nowSec * 1000)) - dayStart(d)) / 86400000);
  const day = days === 0 ? 'сегодня' : days === 1 ? 'вчера' : `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  return `${day} в ${hhmm(d)}`;
}

/** «Пятница, 27 ноября». */
export function longDate(sec: number): string {
  const d = new Date(sec * 1000);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS_FULL[d.getMonth()]}`;
}

/** «Доброе утро» / «Добрый день» / «Добрый вечер» / «Доброй ночи». */
export function greeting(sec: number): string {
  const h = new Date(sec * 1000).getHours();
  if (h >= 5 && h < 12) return 'Доброе утро';
  if (h >= 12 && h < 18) return 'Добрый день';
  if (h >= 18 && h < 23) return 'Добрый вечер';
  return 'Доброй ночи';
}

/** Экранирует текст для вставки в разметку. */
export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
