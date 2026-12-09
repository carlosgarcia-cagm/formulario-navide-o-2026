// D1 de pruebas sobre SQLite real (node:sqlite) con las migraciones del proyecto.
// Así se prueban de verdad las claves foráneas, el ON DELETE CASCADE, UNIQUE y CHECK.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

// D1 entrega y recibe BLOBs como ArrayBuffer; SQLite de node los quiere como Uint8Array.
const toSql = (v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v === undefined ? null : v);

export function makeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON'); // D1 tiene las claves foráneas activas
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
  }
  const DB = {
    prepare(sql) {
      let args = [];
      const stmt = {
        bind: (...a) => ((args = a.map(toSql)), stmt),
        first: async () => db.prepare(sql).get(...args) ?? null,
        all: async () => ({ results: db.prepare(sql).all(...args) }),
        run: async () => {
          const r = db.prepare(sql).run(...args);
          return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
        },
      };
      return stmt;
    },
    // Como D1: el lote es atómico.
    batch: async (stmts) => {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    // Solo para las pruebas: lectura directa del estado.
    _raw: db,
  };
  return DB;
}
