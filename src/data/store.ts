// Одна открытая база на всё приложение.
import { openDb, requestPersistence, type Db } from './db';

let opening: Promise<Db> | null = null;

export function getDb(): Promise<Db> {
  if (!opening) {
    opening = openDb();
    void requestPersistence();
  }
  return opening;
}
