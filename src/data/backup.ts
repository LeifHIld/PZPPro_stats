// Экспорт и импорт данных (задача R-18). Токена Monobank в файле нет (решение в роадмапе, R-18).

import type { Db } from './db';

export const BACKUP_APP = 'stats';
export const BACKUP_VERSION = 1;
export const META_LAST_EXPORT = 'lastExportAt';

/** Не попадают в файл: токен и отметки «когда последний раз ходили в Monobank». */
const SECRET_OR_LOCAL = ['monoToken', 'monoCallInfoAt', 'monoCallStmtAt'];
// Новые хранилища (тренировки, план 002) в старых файлах могут отсутствовать — тогда пусто.
const OPTIONAL = ['exercises', 'programs', 'workouts'] as const;

export interface Backup {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: number;
  data: Awaited<ReturnType<Db['dumpAll']>>;
}

export async function makeBackup(db: Db, now: number): Promise<Backup> {
  const data = await db.dumpAll();
  data.meta = data.meta.filter(([k]) => !SECRET_OR_LOCAL.includes(k));
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now, data };
}

export function backupFileName(now: number): string {
  const d = new Date(now * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `stats-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

/** Проверяет файл и возвращает копию; бросает понятную ошибку, если это не файл Stats. */
export function parseBackup(text: string): Backup {
  let b: Backup;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error('Это не файл экспорта Stats — не получилось прочитать.');
  }
  const d = b?.data;
  if (b?.app !== BACKUP_APP || typeof b.version !== 'number' || !d) throw new Error('Это не файл экспорта Stats.');
  if (b.version > BACKUP_VERSION) throw new Error('Файл сделан более новой версией Stats — обновите приложение.');
  for (const k of ['operations', 'accounts', 'rules', 'budgets', 'meta'] as const) {
    if (!Array.isArray(d[k])) throw new Error('Файл экспорта повреждён.');
  }
  for (const k of OPTIONAL) {
    if (d[k] !== undefined && !Array.isArray(d[k])) throw new Error('Файл экспорта повреждён.');
  }
  return b;
}

/** Заменяет все данные данными из файла. Токен на этом телефоне сохраняется. */
export async function restoreBackup(db: Db, b: Backup): Promise<void> {
  const data = { ...b.data, meta: b.data.meta.filter(([k]) => !SECRET_OR_LOCAL.includes(k)) };
  await db.replaceAll(data, SECRET_OR_LOCAL);
}

/** Отдаёт файл человеку: на iPhone — «Поделиться» (можно «Сохранить в Файлы»), иначе — загрузка. */
export async function shareFile(name: string, text: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([text], name, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: name });
      return 'shared';
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}
