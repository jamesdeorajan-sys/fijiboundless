// Minimal Cloudflare D1 adapter over node:sqlite for tests (same SQLite engine).
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

class Stmt {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...p) { return new Stmt(this.db, this.sql, p.map(v => v === undefined ? null : v)); }
  async first() { return this.db.prepare(this.sql).get(...this.params) ?? null; }
  async all() { return { results: this.db.prepare(this.sql).all(...this.params), success: true }; }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
}

export function makeD1(...migrationFiles) {
  const db = new DatabaseSync(':memory:');
  for (const f of migrationFiles) db.exec(readFileSync(f, 'utf8'));
  return {
    raw: db,
    prepare: sql => new Stmt(db, sql),
    // Like D1, a batch runs as one atomic transaction with no interleaving.
    async batch(stmts) {
      db.exec('BEGIN');
      try {
        const out = stmts.map(st => {
          const r = db.prepare(st.sql).run(...st.params);
          return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
        });
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
