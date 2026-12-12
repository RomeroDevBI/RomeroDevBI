const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','employee')),
  phone TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS clients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT NOT NULL,
  notes TEXT,
  lang TEXT NOT NULL DEFAULT 'pt',
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  employee_id INTEGER NOT NULL REFERENCES users(id),
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT,
  type TEXT NOT NULL DEFAULT 'Limpeza padrão',
  price REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'agendado' CHECK (status IN ('agendado','em_andamento','concluido','cancelado')),
  notes TEXT,
  checkin_at TEXT, checkin_lat REAL, checkin_lng REAL,
  checkout_at TEXT, checkout_lat REAL, checkout_lng REAL,
  checkout_notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_services_date ON services(date);
CREATE INDEX IF NOT EXISTS idx_services_emp ON services(employee_id, date);
CREATE TABLE IF NOT EXISTS supplies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  unit TEXT NOT NULL DEFAULT 'un',
  min_qty REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
-- tipos: entrada (compra → estoque central, com preço unitário), ajuste (± central), entrega (central → funcionário),
-- consumo (funcionário usa em serviço), devolucao (funcionário → central), baixa (saída do estoque central: perda, descarte)
CREATE TABLE IF NOT EXISTS supply_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supply_id INTEGER NOT NULL REFERENCES supplies(id),
  employee_id INTEGER REFERENCES users(id),
  service_id INTEGER REFERENCES services(id),
  type TEXT NOT NULL CHECK (type IN ('entrada','ajuste','entrega','consumo','devolucao','baixa')),
  qty REAL NOT NULL,
  unit_price REAL,
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_mov_supply ON supply_movements(supply_id);
CREATE INDEX IF NOT EXISTS idx_mov_emp ON supply_movements(employee_id);
`;

// Tabelas introduzidas na v2 (criadas tanto em bancos novos quanto migrados)
const SCHEMA_V2_TABLES = `
CREATE TABLE IF NOT EXISTS service_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES services(id),
  kind TEXT NOT NULL CHECK (kind IN ('before','after','incident')),
  file TEXT NOT NULL,
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_photos_service ON service_photos(service_id);
CREATE TABLE IF NOT EXISTS service_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES services(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_notes_service ON service_notes(service_id);
CREATE TABLE IF NOT EXISTS lunch_breaks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES users(id),
  date TEXT NOT NULL,
  start_at TEXT NOT NULL,
  end_at TEXT,
  UNIQUE (employee_id, date)
);
CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES services(id),
  channel TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent','failed','manual')),
  error TEXT,
  sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_rem_service ON reminders(service_id);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

// v3: registro de operações já processadas (envio offline pode repetir a mesma operação sem duplicar)
const IDEMPOTENCY_TABLE = `
CREATE TABLE IF NOT EXISTS idempotency (
  op_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  status INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (op_id, user_id)
);`;

const SCHEMA_VERSION = 3;

// v1 → v2: preserva todos os dados existentes
function migrateFromV1(db) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    const cols = db.prepare('PRAGMA table_info(clients)').all().map((c) => c.name);
    if (!cols.includes('lang')) db.exec("ALTER TABLE clients ADD COLUMN lang TEXT NOT NULL DEFAULT 'pt'");
    // SQLite não altera CHECK: recria a tabela de movimentos com o novo tipo 'baixa' e o preço unitário
    db.exec(`ALTER TABLE supply_movements RENAME TO supply_movements_old;
      DROP INDEX IF EXISTS idx_mov_supply; DROP INDEX IF EXISTS idx_mov_emp;`);
    db.exec(SCHEMA.match(/CREATE TABLE IF NOT EXISTS supply_movements[\s\S]*?\);/)[0]);
    db.exec(`INSERT INTO supply_movements (id,supply_id,employee_id,service_id,type,qty,note,created_by,created_at)
             SELECT id,supply_id,employee_id,service_id,type,qty,note,created_by,created_at FROM supply_movements_old;
             DROP TABLE supply_movements_old;
             CREATE INDEX IF NOT EXISTS idx_mov_supply ON supply_movements(supply_id);
             CREATE INDEX IF NOT EXISTS idx_mov_emp ON supply_movements(employee_id);`);
    db.exec(SCHEMA_V2_TABLES);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; } finally { db.exec('PRAGMA foreign_keys = ON'); }
}

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const existing = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'").get();
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (!existing) {
    db.exec(SCHEMA);
    db.exec(SCHEMA_V2_TABLES);
    db.exec(IDEMPOTENCY_TABLE);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  } else {
    if (version < 2) migrateFromV1(db);
    if (version < 3) { db.exec(IDEMPOTENCY_TABLE); db.exec('PRAGMA user_version = 3'); }
  }
  db.exec("DELETE FROM idempotency WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-45 days')");
  return db;
}

// Cria o administrador inicial se ainda não existir nenhum.
function seedAdmin(db, { username, password }) {
  const row = db.prepare("SELECT COUNT(*) c FROM users WHERE role='admin'").get();
  if (row.c > 0) return false;
  db.prepare("INSERT INTO users (name, username, password_hash, role) VALUES (?,?,?, 'admin')")
    .run('Administrador', username, bcrypt.hashSync(password, 10));
  return true;
}

module.exports = { openDb, seedAdmin };
