// 폰 안의 저장소 (expo-sqlite). 밖으로 보내지 않는다.
import * as SQLite from 'expo-sqlite';

import type { Pt } from './track';

export type Walk = {
  id: number;
  started_at: number;
  ended_at: number | null;
  battery_start: number | null;
  battery_end: number | null;
  photo_access: string | null; // 'all' | 'limited' | 'none' | null(아직 안 물음)
};

export type Photo = { id: number; walk_id: number; asset_id: string; path: string; taken_at: number };

let db: SQLite.SQLiteDatabase | null = null;

export function getDb(): SQLite.SQLiteDatabase {
  if (db) return db;
  db = SQLite.openDatabaseSync('walks.db');
  db.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS walks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at INTEGER NOT NULL,
      ended_at INTEGER,
      battery_start REAL,
      battery_end REAL,
      photo_access TEXT
    );
    CREATE TABLE IF NOT EXISTS points (
      walk_id INTEGER NOT NULL,
      t INTEGER NOT NULL,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      acc REAL,
      alt REAL,
      speed REAL,
      PRIMARY KEY (walk_id, t)
    );
    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      walk_id INTEGER NOT NULL,
      asset_id TEXT NOT NULL,
      path TEXT NOT NULL,
      taken_at INTEGER NOT NULL,
      UNIQUE (walk_id, asset_id)
    );
  `);
  return db;
}

export function activeWalk(): Walk | null {
  return getDb().getFirstSync<Walk>(
    'SELECT * FROM walks WHERE ended_at IS NULL ORDER BY id DESC LIMIT 1'
  );
}

export function startWalk(at: number, battery: number | null): number {
  const r = getDb().runSync(
    'INSERT INTO walks (started_at, battery_start) VALUES (?, ?)',
    at,
    battery
  );
  return Number(r.lastInsertRowId);
}

export function endWalk(id: number, at: number, battery: number | null): void {
  getDb().runSync(
    'UPDATE walks SET ended_at = ?, battery_end = ? WHERE id = ? AND ended_at IS NULL',
    at,
    battery,
    id
  );
}

export function setPhotoAccess(id: number, access: string): void {
  getDb().runSync('UPDATE walks SET photo_access = ? WHERE id = ?', access, id);
}

/** 받은 값 그대로 저장한다. 같은 시각의 점이 두 번 오면 하나만 남긴다. */
export function addPoint(
  walkId: number,
  p: { t: number; lat: number; lon: number; acc: number | null; alt: number | null; speed: number | null }
): void {
  getDb().runSync(
    'INSERT OR IGNORE INTO points (walk_id, t, lat, lon, acc, alt, speed) VALUES (?, ?, ?, ?, ?, ?, ?)',
    walkId,
    p.t,
    p.lat,
    p.lon,
    p.acc,
    p.alt,
    p.speed
  );
}

export function points(walkId: number): Pt[] {
  return getDb().getAllSync<Pt>(
    'SELECT t, lat, lon FROM points WHERE walk_id = ? ORDER BY t',
    walkId
  );
}

export function walks(): Walk[] {
  return getDb().getAllSync<Walk>('SELECT * FROM walks WHERE ended_at IS NOT NULL ORDER BY id DESC');
}

export function walk(id: number): Walk | null {
  return getDb().getFirstSync<Walk>('SELECT * FROM walks WHERE id = ?', id);
}

export function addPhoto(walkId: number, assetId: string, path: string, takenAt: number): void {
  getDb().runSync(
    'INSERT OR IGNORE INTO photos (walk_id, asset_id, path, taken_at) VALUES (?, ?, ?, ?)',
    walkId,
    assetId,
    path,
    takenAt
  );
}

export function photos(walkId: number): Photo[] {
  return getDb().getAllSync<Photo>(
    'SELECT * FROM photos WHERE walk_id = ? ORDER BY taken_at',
    walkId
  );
}
