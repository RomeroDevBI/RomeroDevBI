const express = require('express');
const cors = require('cors');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const os = require('node:os');
const { tr, langOf } = require('./i18n');

const ROLES = ['admin', 'employee'];
const STATUS = ['agendado', 'em_andamento', 'concluido', 'cancelado'];
const MOV_TYPES = ['entrada', 'ajuste', 'entrega', 'devolucao', 'baixa'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg) => new HttpError(400, msg);
const must = (cond, msg) => { if (!cond) throw bad(msg); };
const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const optNum = (v) => (v === undefined || v === null || v === '' ? null : Number(v));

function createApp({ db, jwtSecret, dataDir = path.join(os.tmpdir(), 'pm4-data'), reminderSender = null }) {
  const app = express();
  app.use(cors());
  // Parsers com limite maior só onde é necessário (devem vir antes do parser global)
  app.use('/api/services/:id/photos', express.json({ limit: '15mb' }));
  app.use('/api/clients/import', express.json({ limit: '5mb' }));
  app.use(express.json({ limit: '1mb' }));

  const wrap = (fn) => (req, res, next) => {
    try { const out = fn(req, res); if (out !== undefined) res.json(out); } catch (e) { next(e); }
  };
  const nn = (p) => p.map((v) => (v === undefined ? null : v));
  const q = (sql, ...p) => db.prepare(sql).all(...nn(p));
  const one = (sql, ...p) => db.prepare(sql).get(...nn(p));
  const run = (sql, ...p) => db.prepare(sql).run(...nn(p));
  const tx = (fn) => {
    db.exec('BEGIN');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };

  // ---------- auth ----------
  const publicUser = (u) => ({ id: u.id, name: u.name, username: u.username, role: u.role, phone: u.phone, active: !!u.active });

  const auth = (req, _res, next) => {
    const h = req.headers.authorization || '';
    let token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token && req.method === 'GET' && req.path.startsWith('/photos/') && typeof req.query.token === 'string') token = req.query.token; // <img src>
    if (!token) return next(new HttpError(401, 'Não autenticado'));
    try {
      const { id } = jwt.verify(token, jwtSecret);
      const u = one('SELECT * FROM users WHERE id = ? AND active = 1', id);
      if (!u) throw new Error('inactive');
      req.user = u;
      next();
    } catch { next(new HttpError(401, 'Sessão inválida ou expirada')); }
  };
  const adminOnly = (req, _res, next) =>
    req.user.role === 'admin' ? next() : next(new HttpError(403, 'Acesso restrito ao administrador'));

  // Horário em que a ação ocorreu no aparelho (pode ser anterior ao envio, se estava sem internet).
  // Aceita até 30 dias no passado e 5 min no futuro (relógio do aparelho); fora disso usa o horário do servidor.
  const atOf = (req) => {
    const v = req.body && req.body.at;
    const t = typeof v === 'string' ? Date.parse(v) : NaN;
    const now = Date.now();
    return Number.isFinite(t) && t <= now + 5 * 60 * 1000 && t >= now - 30 * 86400000 ? new Date(t).toISOString() : new Date(now).toISOString();
  };

  const attempts = new Map(); // anti força-bruta simples por usuário+IP
  app.post('/api/auth/login', wrap((req) => {
    const username = str(req.body.username);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const key = `${req.ip}|${username.toLowerCase()}`;
    const a = attempts.get(key);
    if (a && a.count >= 8 && Date.now() - a.last < 15 * 60 * 1000) throw new HttpError(429, 'Muitas tentativas. Aguarde 15 minutos.');
    const u = one('SELECT * FROM users WHERE username = ? AND active = 1', username);
    if (!u || !bcrypt.compareSync(password, u.password_hash)) {
      attempts.set(key, { count: (a?.count || 0) + 1, last: Date.now() });
      throw new HttpError(401, 'Usuário ou senha incorretos');
    }
    attempts.delete(key);
    const token = jwt.sign({ id: u.id }, jwtSecret, { expiresIn: '30d' });
    return { token, user: publicUser(u) };
  }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api', auth);

  // Idempotência: o app offline reenvia operações com o mesmo X-Op-Id até receber resposta.
  // Se a operação já foi processada, devolve a mesma resposta em vez de executar de novo.
  app.use('/api', (req, res, next) => {
    const opId = req.method === 'POST' ? String(req.headers['x-op-id'] || '').slice(0, 80) : '';
    if (!opId) return next();
    const row = one('SELECT status, body FROM idempotency WHERE op_id = ? AND user_id = ?', opId, req.user.id);
    if (row) return res.status(row.status).type('json').send(row.body);
    const send = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        run('INSERT OR IGNORE INTO idempotency (op_id, user_id, status, body) VALUES (?,?,?,?)', opId, req.user.id, res.statusCode, JSON.stringify(body));
      }
      return send(body);
    };
    next();
  });

  app.get('/api/me', wrap((req) => publicUser(req.user)));
  app.post('/api/me/password', wrap((req) => {
    const { current, next } = req.body;
    must(bcrypt.compareSync(current || '', req.user.password_hash), 'Senha atual incorreta');
    must(typeof next === 'string' && next.length >= 6, 'A nova senha deve ter ao menos 6 caracteres');
    run('UPDATE users SET password_hash = ? WHERE id = ?', bcrypt.hashSync(next, 10), req.user.id);
    return { ok: true };
  }));

  // ---------- contas de usuário (admin) ----------
  app.get('/api/users', adminOnly, wrap(() =>
    q('SELECT id,name,username,role,phone,active FROM users ORDER BY active DESC, name').map((u) => ({ ...u, active: !!u.active }))));

  app.post('/api/users', adminOnly, wrap((req) => {
    const b = req.body;
    const name = str(b.name), username = str(b.username);
    must(name && username, 'Nome e usuário são obrigatórios');
    must(ROLES.includes(b.role), 'Perfil inválido');
    must(typeof b.password === 'string' && b.password.length >= 6, 'Senha deve ter ao menos 6 caracteres');
    must(!one('SELECT 1 FROM users WHERE username = ?', username), 'Este usuário já existe');
    const r = run('INSERT INTO users (name,username,password_hash,role,phone) VALUES (?,?,?,?,?)',
      name, username, bcrypt.hashSync(b.password, 10), b.role, str(b.phone) || null);
    return publicUser(one('SELECT * FROM users WHERE id = ?', r.lastInsertRowid));
  }));

  app.patch('/api/users/:id', adminOnly, wrap((req) => {
    const id = Number(req.params.id);
    const u = one('SELECT * FROM users WHERE id = ?', id);
    if (!u) throw new HttpError(404, 'Usuário não encontrado');
    const b = req.body;
    const name = b.name !== undefined ? str(b.name) : u.name;
    const role = b.role !== undefined ? b.role : u.role;
    const active = b.active !== undefined ? (b.active ? 1 : 0) : u.active;
    must(name, 'Nome é obrigatório');
    must(ROLES.includes(role), 'Perfil inválido');
    if (id === req.user.id) must(role === 'admin' && active, 'Você não pode remover seu próprio acesso de administrador');
    let hash = u.password_hash;
    if (b.password) { must(b.password.length >= 6, 'Senha deve ter ao menos 6 caracteres'); hash = bcrypt.hashSync(b.password, 10); }
    run('UPDATE users SET name=?, role=?, active=?, phone=?, password_hash=? WHERE id=?',
      name, role, active, b.phone !== undefined ? (str(b.phone) || null) : u.phone, hash, id);
    return publicUser(one('SELECT * FROM users WHERE id = ?', id));
  }));

  // ---------- clientes ----------
  app.get('/api/clients', wrap((req) =>
    req.user.role === 'admin'
      ? q('SELECT * FROM clients ORDER BY active DESC, name').map((c) => ({ ...c, active: !!c.active }))
      : q(`SELECT DISTINCT c.id, c.name, c.address FROM clients c JOIN services s ON s.client_id = c.id WHERE s.employee_id = ?`, req.user.id)));

  const clientFields = (b, old = {}) => {
    const c = {
      name: b.name !== undefined ? str(b.name) : old.name,
      phone: b.phone !== undefined ? (str(b.phone) || null) : old.phone,
      address: b.address !== undefined ? str(b.address) : old.address,
      notes: b.notes !== undefined ? (str(b.notes) || null) : old.notes,
      lang: b.lang !== undefined ? b.lang : (old.lang || 'pt'),
      active: b.active !== undefined ? (b.active ? 1 : 0) : (old.active ?? 1),
    };
    must(c.name && c.address, 'Nome e endereço são obrigatórios');
    must(['pt', 'en'].includes(c.lang), 'Idioma inválido');
    return c;
  };
  app.post('/api/clients', adminOnly, wrap((req) => {
    const c = clientFields(req.body);
    const r = run('INSERT INTO clients (name,phone,address,notes,lang) VALUES (?,?,?,?,?)', c.name, c.phone, c.address, c.notes, c.lang);
    return one('SELECT * FROM clients WHERE id = ?', r.lastInsertRowid);
  }));
  app.patch('/api/clients/:id', adminOnly, wrap((req) => {
    const old = one('SELECT * FROM clients WHERE id = ?', Number(req.params.id));
    if (!old) throw new HttpError(404, 'Cliente não encontrado');
    const c = clientFields(req.body, old);
    run('UPDATE clients SET name=?, phone=?, address=?, notes=?, lang=?, active=? WHERE id=?', c.name, c.phone, c.address, c.notes, c.lang, c.active, old.id);
    return one('SELECT * FROM clients WHERE id = ?', old.id);
  }));

  // ---------- serviços ----------
  const SERVICE_SELECT = `
    SELECT s.*, c.name AS client_name, c.address AS client_address, c.phone AS client_phone, c.notes AS client_notes,
           u.name AS employee_name,
           CASE WHEN s.checkin_at IS NOT NULL AND s.checkout_at IS NOT NULL
                THEN ROUND((julianday(s.checkout_at) - julianday(s.checkin_at)) * 1440, 1) END AS duration_min
    FROM services s JOIN clients c ON c.id = s.client_id JOIN users u ON u.id = s.employee_id`;

  const withConsumption = (rows) => rows.map((s) => ({
    ...s,
    consumption: q(`SELECT m.supply_id, sp.name, sp.unit, m.qty FROM supply_movements m JOIN supplies sp ON sp.id = m.supply_id
                    WHERE m.service_id = ? AND m.type = 'consumo'`, s.id),
    photos: q(`SELECT id, kind, note, created_at FROM service_photos WHERE service_id = ? ORDER BY id`, s.id),
    notes_log: q(`SELECT n.id, n.text, n.created_at, u.name AS author FROM service_notes n JOIN users u ON u.id = n.user_id
                  WHERE n.service_id = ? ORDER BY n.id`, s.id),
  }));

  app.get('/api/services', wrap((req) => {
    const { date, from, to, status } = req.query;
    let employeeId = req.query.employee_id ? Number(req.query.employee_id) : null;
    if (req.user.role !== 'admin') employeeId = req.user.id;
    const where = [], p = [];
    if (date) { must(DATE_RE.test(date), 'Data inválida'); where.push('s.date = ?'); p.push(date); }
    if (from) { must(DATE_RE.test(from), 'Data inicial inválida'); where.push('s.date >= ?'); p.push(from); }
    if (to) { must(DATE_RE.test(to), 'Data final inválida'); where.push('s.date <= ?'); p.push(to); }
    if (employeeId) { where.push('s.employee_id = ?'); p.push(employeeId); }
    if (status) { must(STATUS.includes(status), 'Status inválido'); where.push('s.status = ?'); p.push(status); }
    const sql = `${SERVICE_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY s.date, s.start_time, s.id`;
    return withConsumption(q(sql, ...p));
  }));

  app.get('/api/services/:id', wrap((req) => {
    const s = one(`${SERVICE_SELECT} WHERE s.id = ?`, Number(req.params.id));
    if (!s || (req.user.role !== 'admin' && s.employee_id !== req.user.id)) throw new HttpError(404, 'Serviço não encontrado');
    return withConsumption([s])[0];
  }));

  const serviceFields = (b, old = {}) => {
    const s = {
      client_id: b.client_id !== undefined ? Number(b.client_id) : old.client_id,
      employee_id: b.employee_id !== undefined ? Number(b.employee_id) : old.employee_id,
      date: b.date !== undefined ? b.date : old.date,
      start_time: b.start_time !== undefined ? b.start_time : old.start_time,
      end_time: b.end_time !== undefined ? (b.end_time || null) : (old.end_time ?? null),
      type: b.type !== undefined ? (str(b.type) || 'Limpeza padrão') : (old.type || 'Limpeza padrão'),
      price: b.price !== undefined ? num(b.price || 0) : (old.price ?? 0),
      notes: b.notes !== undefined ? (str(b.notes) || null) : (old.notes ?? null),
      status: b.status !== undefined ? b.status : (old.status || 'agendado'),
    };
    must(one('SELECT 1 FROM clients WHERE id = ? AND active = 1', s.client_id), 'Cliente inválido');
    must(one("SELECT 1 FROM users WHERE id = ? AND active = 1 AND role = 'employee'", s.employee_id), 'Funcionário inválido');
    must(DATE_RE.test(s.date || ''), 'Data inválida (use AAAA-MM-DD)');
    must(TIME_RE.test(s.start_time || ''), 'Horário inválido (use HH:MM)');
    must(!s.end_time || TIME_RE.test(s.end_time), 'Horário final inválido');
    must(Number.isFinite(s.price) && s.price >= 0, 'Valor inválido');
    must(STATUS.includes(s.status), 'Status inválido');
    return s;
  };

  app.post('/api/services', adminOnly, wrap((req) => {
    const s = serviceFields({ ...req.body, status: 'agendado' });
    const r = run(`INSERT INTO services (client_id,employee_id,date,start_time,end_time,type,price,notes) VALUES (?,?,?,?,?,?,?,?)`,
      s.client_id, s.employee_id, s.date, s.start_time, s.end_time, s.type, s.price, s.notes);
    return withConsumption([one(`${SERVICE_SELECT} WHERE s.id = ?`, r.lastInsertRowid)])[0];
  }));

  app.patch('/api/services/:id', adminOnly, wrap((req) => {
    const old = one('SELECT * FROM services WHERE id = ?', Number(req.params.id));
    if (!old) throw new HttpError(404, 'Serviço não encontrado');
    const s = serviceFields(req.body, old);
    run(`UPDATE services SET client_id=?,employee_id=?,date=?,start_time=?,end_time=?,type=?,price=?,notes=?,status=? WHERE id=?`,
      s.client_id, s.employee_id, s.date, s.start_time, s.end_time, s.type, s.price, s.notes, s.status, old.id);
    return withConsumption([one(`${SERVICE_SELECT} WHERE s.id = ?`, old.id)])[0];
  }));

  const myService = (req) => {
    const s = one('SELECT * FROM services WHERE id = ?', Number(req.params.id));
    if (!s || s.employee_id !== req.user.id) throw new HttpError(404, 'Serviço não encontrado');
    return s;
  };
  const coord = (v, min, max) => { const n = optNum(v); return n !== null && Number.isFinite(n) && n >= min && n <= max ? n : null; };

  app.post('/api/services/:id/checkin', wrap((req) => {
    const s = myService(req);
    must(s.status === 'agendado', 'Este serviço não está disponível para check-in');
    // Só permite um serviço em andamento por vez
    must(!one("SELECT 1 FROM services WHERE employee_id = ? AND status = 'em_andamento'", req.user.id),
      'Finalize o serviço em andamento antes de iniciar outro');
    run(`UPDATE services SET status='em_andamento', checkin_at=?, checkin_lat=?, checkin_lng=? WHERE id=?`,
      atOf(req), coord(req.body.lat, -90, 90), coord(req.body.lng, -180, 180), s.id);
    return withConsumption([one(`${SERVICE_SELECT} WHERE s.id = ?`, s.id)])[0];
  }));

  app.post('/api/services/:id/checkout', wrap((req) => {
    const s = myService(req);
    // check-in é opcional: é possível concluir direto um serviço agendado
    must(s.status === 'em_andamento' || s.status === 'agendado', 'Este serviço não pode ser concluído');
    const items = Array.isArray(req.body.supplies) ? req.body.supplies : [];
    for (const it of items) {
      must(one('SELECT 1 FROM supplies WHERE id = ?', Number(it.supply_id)), 'Insumo inválido');
      must(Number.isFinite(num(it.qty)) && num(it.qty) > 0, 'Quantidade de insumo inválida');
    }
    const outAt = atOf(req);
    tx(() => {
      run(`UPDATE services SET status='concluido', checkout_at=?, checkout_lat=?, checkout_lng=?, checkout_notes=? WHERE id=?`,
        s.checkin_at && outAt < s.checkin_at ? s.checkin_at : outAt, coord(req.body.lat, -90, 90), coord(req.body.lng, -180, 180), str(req.body.notes) || null, s.id);
      for (const it of items) {
        run(`INSERT INTO supply_movements (supply_id, employee_id, service_id, type, qty, created_by, created_at) VALUES (?,?,?,?,?,?,?)`,
          Number(it.supply_id), req.user.id, s.id, 'consumo', num(it.qty), req.user.id, outAt);
      }
    });
    return withConsumption([one(`${SERVICE_SELECT} WHERE s.id = ?`, s.id)])[0];
  }));

  // ---------- estoque ----------
  // central = entrada + ajuste - entrega + devolucao ; funcionário = entrega - consumo - devolucao
  const centralStock = `COALESCE((SELECT SUM(CASE type WHEN 'entrada' THEN qty WHEN 'ajuste' THEN qty WHEN 'devolucao' THEN qty WHEN 'entrega' THEN -qty WHEN 'baixa' THEN -qty ELSE 0 END)
                                  FROM supply_movements WHERE supply_id = s.id),0)`;
  const empHeld = `COALESCE((SELECT SUM(CASE type WHEN 'entrega' THEN qty WHEN 'consumo' THEN -qty WHEN 'devolucao' THEN -qty ELSE 0 END)
                             FROM supply_movements WHERE supply_id = s.id AND employee_id = ?),0)`;

  const lastPrice = `(SELECT unit_price FROM supply_movements WHERE supply_id = s.id AND type = 'entrada' AND unit_price IS NOT NULL ORDER BY id DESC LIMIT 1)`;
  app.get('/api/supplies', wrap((req) => {
    if (req.user.role === 'admin') {
      return q(`SELECT s.id,s.name,s.unit,s.min_qty,s.active, ${centralStock} AS central_qty, ${lastPrice} AS last_price,
                COALESCE((SELECT SUM(CASE type WHEN 'consumo' THEN qty ELSE 0 END) FROM supply_movements WHERE supply_id = s.id),0) AS consumed_total
                FROM supplies s ORDER BY s.active DESC, s.name`).map((r) => ({ ...r, active: !!r.active, low: r.central_qty <= r.min_qty, stock_value: r.last_price == null ? null : r.central_qty * r.last_price }));
    }
    return q(`SELECT s.id,s.name,s.unit, ${empHeld} AS qty FROM supplies s WHERE s.active = 1 ORDER BY s.name`, req.user.id);
  }));

  app.post('/api/supplies', adminOnly, wrap((req) => {
    const name = str(req.body.name);
    must(name, 'Nome é obrigatório');
    must(!one('SELECT 1 FROM supplies WHERE name = ?', name), 'Insumo já cadastrado');
    const min = num(req.body.min_qty || 0);
    must(Number.isFinite(min) && min >= 0, 'Estoque mínimo inválido');
    const r = run('INSERT INTO supplies (name,unit,min_qty) VALUES (?,?,?)', name, str(req.body.unit) || 'un', min);
    return one('SELECT * FROM supplies WHERE id = ?', r.lastInsertRowid);
  }));

  app.patch('/api/supplies/:id', adminOnly, wrap((req) => {
    const old = one('SELECT * FROM supplies WHERE id = ?', Number(req.params.id));
    if (!old) throw new HttpError(404, 'Insumo não encontrado');
    const b = req.body;
    const name = b.name !== undefined ? str(b.name) : old.name;
    must(name, 'Nome é obrigatório');
    const min = b.min_qty !== undefined ? num(b.min_qty) : old.min_qty;
    must(Number.isFinite(min) && min >= 0, 'Estoque mínimo inválido');
    run('UPDATE supplies SET name=?, unit=?, min_qty=?, active=? WHERE id=?', name,
      b.unit !== undefined ? (str(b.unit) || 'un') : old.unit, min, b.active !== undefined ? (b.active ? 1 : 0) : old.active, old.id);
    return one('SELECT * FROM supplies WHERE id = ?', old.id);
  }));

  app.post('/api/supplies/movements', adminOnly, wrap((req) => {
    const { supply_id, type, employee_id, note } = req.body;
    const qty = num(req.body.qty);
    const unitPrice = optNum(req.body.unit_price);
    must(unitPrice === null || (Number.isFinite(unitPrice) && unitPrice >= 0), 'Preço inválido');
    must(MOV_TYPES.includes(type), 'Tipo de movimentação inválido');
    must(one('SELECT 1 FROM supplies WHERE id = ?', Number(supply_id)), 'Insumo inválido');
    must(Number.isFinite(qty) && qty !== 0, 'Quantidade inválida');
    if (type !== 'ajuste') must(qty > 0, 'Quantidade deve ser positiva');
    let emp = null;
    if (type === 'entrega' || type === 'devolucao') {
      emp = Number(employee_id);
      must(one("SELECT 1 FROM users WHERE id = ? AND role = 'employee'", emp), 'Funcionário inválido');
    }
    if (type === 'entrega' || type === 'baixa') {
      const c = one(`SELECT ${centralStock} AS v FROM supplies s WHERE s.id = ?`, Number(supply_id)).v;
      must(qty <= c, `Estoque central insuficiente (disponível: ${c})`);
    }
    if (type === 'devolucao') {
      const h = one(`SELECT ${empHeld} AS v FROM supplies s WHERE s.id = ?`, emp, Number(supply_id)).v;
      must(qty <= h, `Funcionário possui apenas ${h} em mãos`);
    }
    const r = run('INSERT INTO supply_movements (supply_id,employee_id,type,qty,unit_price,note,created_by) VALUES (?,?,?,?,?,?,?)',
      Number(supply_id), emp, type, qty, type === 'entrada' ? unitPrice : null, str(note) || null, req.user.id);
    return one('SELECT * FROM supply_movements WHERE id = ?', r.lastInsertRowid);
  }));

  app.get('/api/supplies/movements', adminOnly, wrap((req) => {
    const p = [];
    let where = '';
    if (req.query.employee_id) { where = 'WHERE m.employee_id = ?'; p.push(Number(req.query.employee_id)); }
    return q(`SELECT m.*, sp.name AS supply_name, sp.unit, u.name AS employee_name
              FROM supply_movements m JOIN supplies sp ON sp.id = m.supply_id LEFT JOIN users u ON u.id = m.employee_id
              ${where} ORDER BY m.id DESC LIMIT 300`, ...p);
  }));

  // visão geral + por funcionário
  app.get('/api/stock/overview', adminOnly, wrap(() => {
    const supplies = q(`SELECT s.id,s.name,s.unit,s.min_qty, ${centralStock} AS central_qty, ${lastPrice} AS last_price FROM supplies s WHERE s.active = 1 ORDER BY s.name`);
    const employees = q("SELECT id,name FROM users WHERE role='employee' AND active=1 ORDER BY name");
    const held = q(`SELECT employee_id, supply_id,
        SUM(CASE type WHEN 'entrega' THEN qty WHEN 'consumo' THEN -qty WHEN 'devolucao' THEN -qty ELSE 0 END) AS qty,
        SUM(CASE type WHEN 'consumo' THEN qty ELSE 0 END) AS consumed
      FROM supply_movements WHERE employee_id IS NOT NULL GROUP BY employee_id, supply_id`);
    return {
      supplies: supplies.map((s) => ({ ...s, low: s.central_qty <= s.min_qty })),
      employees: employees.map((e) => ({
        ...e,
        items: held.filter((h) => h.employee_id === e.id).map((h) => ({ supply_id: h.supply_id, qty: h.qty, consumed: h.consumed })),
      })),
    };
  }));

  // ---------- painel / contas financeiras (admin) ----------
  app.get('/api/reports/summary', adminOnly, wrap((req) => {
    const today = new Date().toISOString().slice(0, 10);
    const from = req.query.from || today.slice(0, 8) + '01';
    const to = req.query.to || today;
    must(DATE_RE.test(from) && DATE_RE.test(to), 'Período inválido');
    const totals = one(`SELECT
        COUNT(*) AS total,
        SUM(status='agendado') AS agendado, SUM(status='em_andamento') AS em_andamento,
        SUM(status='concluido') AS concluido, SUM(status='cancelado') AS cancelado,
        COALESCE(SUM(CASE WHEN status='concluido' THEN price END),0) AS receita,
        COALESCE(SUM(CASE WHEN status IN ('agendado','em_andamento') THEN price END),0) AS a_receber
      FROM services WHERE date BETWEEN ? AND ?`, from, to);
    const byEmployee = q(`SELECT u.id, u.name,
        COUNT(s.id) AS total, COALESCE(SUM(s.status='concluido'),0) AS concluido,
        COALESCE(SUM(CASE WHEN s.status='concluido' THEN s.price END),0) AS receita,
        COALESCE(SUM(CASE WHEN s.status='concluido' AND s.checkin_at IS NOT NULL AND s.checkout_at IS NOT NULL
                          THEN (julianday(s.checkout_at) - julianday(s.checkin_at)) * 24 END),0) AS horas
      FROM users u LEFT JOIN services s ON s.employee_id = u.id AND s.date BETWEEN ? AND ?
      WHERE u.role = 'employee' AND u.active = 1 GROUP BY u.id ORDER BY u.name`, from, to);
    const lowStock = q(`SELECT s.id,s.name,s.unit,s.min_qty, ${centralStock} AS central_qty FROM supplies s WHERE s.active = 1`)
      .filter((s) => s.central_qty <= s.min_qty);
    const spend = one(`SELECT COALESCE(SUM(qty * unit_price),0) AS v FROM supply_movements
      WHERE type = 'entrada' AND unit_price IS NOT NULL AND substr(created_at,1,10) BETWEEN ? AND ?`, from, to).v;
    const incidents = q(`SELECT p.id, p.note, p.created_at, s.id AS service_id, s.date, c.name AS client_name, u.name AS employee_name
      FROM service_photos p JOIN services s ON s.id = p.service_id JOIN clients c ON c.id = s.client_id JOIN users u ON u.id = s.employee_id
      WHERE p.kind = 'incident' AND s.date BETWEEN ? AND ? ORDER BY p.id DESC LIMIT 50`, from, to);
    const byDay = q(`SELECT date, COUNT(*) AS total, COALESCE(SUM(CASE WHEN status='concluido' THEN price END),0) AS receita
      FROM services WHERE date BETWEEN ? AND ? GROUP BY date ORDER BY date`, from, to);
    return { from, to, totals: { ...Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, v ?? 0])), compras: spend }, byEmployee, lowStock, byDay, incidents };
  }));

  // ---------- módulos: fotos/anotações, almoço/jornada/relatórios, lembretes, importação ----------
  const ctx = { atOf, app, q, one, run, tx, wrap, must, bad, HttpError, adminOnly, str, num, optNum, db, dataDir, reminderSender, SERVICE_SELECT, withConsumption };
  require('./photos')(ctx);
  require('./workday')(ctx);
  require('./reminders').register(ctx);
  require('./clientsImport')(ctx);

  // ---------- painel web ----------
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Rota não encontrada')));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    const lang = langOf(req);
    if (err instanceof HttpError) return res.status(err.status).json({ error: tr(err.message, lang) });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: tr('JSON inválido', lang) });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: tr('Arquivo muito grande', lang) });
    console.error(err);
    res.status(500).json({ error: tr('Erro interno do servidor', lang) });
  });
  return app;
}

module.exports = { createApp };
