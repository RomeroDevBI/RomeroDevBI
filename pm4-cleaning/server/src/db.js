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
-- tipos: entrada (compra → estoque central), ajuste (± central), entrega (central → funcionário),
-- consumo (funcionário usa em serviço), devolucao (funcionário → central)
CREATE TABLE IF NOT EXISTS supply_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supply_id INTEGER NOT NULL REFERENCES supplies(id),
  employee_id INTEGER REFERENCES users(id),
  service_id INTEGER REFERENCES services(id),
  type TEXT NOT NULL CHECK (type IN ('entrada','ajuste','entrega','consumo','devolucao')),
  qty REAL NOT NULL,
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_mov_supply ON supply_movements(supply_id);
CREATE INDEX IF NOT EXISTS idx_mov_emp ON supply_movements(employee_id);
`;

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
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
