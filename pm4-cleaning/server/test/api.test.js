const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb, seedAdmin } = require('../src/db');
const { createApp } = require('../src/app');

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
let server, base, app, sent, theDb;
const j = async (method, path, body, token) => {
  const r = await fetch(base + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json() };
};
const login = async (username, password) => (await j('POST', '/api/auth/login', { username, password })).body.token;

before(async () => {
  const db = openDb(':memory:');
  theDb = db;
  seedAdmin(db, { username: 'admin', password: 'admin123' });
  sent = [];
  app = createApp({ db, jwtSecret: 'test', dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pm4t-')), reminderSender: async (m) => { if (m.to.endsWith('0000')) throw new Error('boom'); sent.push(m); } });
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('fluxo completo: agendamento, check-in/out, estoque', async () => {
  assert.equal((await j('GET', '/api/services')).status, 401);
  assert.equal((await j('POST', '/api/auth/login', { username: 'admin', password: 'x' })).status, 401);
  const admin = await login('admin', 'admin123');

  const maria = (await j('POST', '/api/users', { name: 'Maria', username: 'maria', password: 'maria123', role: 'employee' }, admin)).body;
  const ana = (await j('POST', '/api/users', { name: 'Ana', username: 'ana', password: 'ana12345', role: 'employee' }, admin)).body;
  const tm = await login('maria', 'maria123');
  const ta = await login('ana', 'ana12345');
  assert.equal((await j('GET', '/api/users', null, tm)).status, 403);

  const cli = (await j('POST', '/api/clients', { name: 'Sr. João', address: 'Rua A, 10' }, admin)).body;
  const mk = (emp, date, price) => j('POST', '/api/services', { client_id: cli.id, employee_id: emp, date, start_time: '09:00', price }, admin);
  const s1 = (await mk(maria.id, '2026-12-10', 200)).body;
  await mk(ana.id, '2026-12-10', 150);
  assert.equal((await mk(maria.id, '10/12/2026', 1)).status, 400);

  // funcionário só enxerga os próprios serviços
  assert.equal((await j('GET', '/api/services?date=2026-12-10', null, tm)).body.length, 1);
  assert.equal((await j('GET', '/api/services?date=2026-12-10', null, admin)).body.length, 2);
  assert.equal((await j('POST', `/api/services/${s1.id}/checkin`, {}, ta)).status, 404);
  assert.equal((await j('POST', `/api/services/${s1.id}/checkout`, {}, ta)).status, 404); // de outro funcionário

  // estoque
  const sp = (await j('POST', '/api/supplies', { name: 'Detergente', unit: 'L', min_qty: 2 }, admin)).body;
  assert.equal((await j('POST', '/api/supplies/movements', { supply_id: sp.id, type: 'entrega', employee_id: maria.id, qty: 1 }, admin)).status, 400);
  await j('POST', '/api/supplies/movements', { supply_id: sp.id, type: 'entrada', qty: 10 }, admin);
  await j('POST', '/api/supplies/movements', { supply_id: sp.id, type: 'entrega', employee_id: maria.id, qty: 4 }, admin);

  // check-in / check-out com consumo
  const ci = await j('POST', `/api/services/${s1.id}/checkin`, { lat: -23.5, lng: -46.6 }, tm);
  assert.equal(ci.body.status, 'em_andamento');
  assert.equal((await j('POST', `/api/services/${s1.id}/checkin`, {}, tm)).status, 400);
  const co = await j('POST', `/api/services/${s1.id}/checkout`, { supplies: [{ supply_id: sp.id, qty: 1.5 }], notes: 'ok' }, tm);
  assert.equal(co.body.status, 'concluido');
  assert.equal(co.body.consumption[0].qty, 1.5);

  const mine = (await j('GET', '/api/supplies', null, tm)).body;
  assert.equal(mine[0].qty, 2.5);
  const ov = (await j('GET', '/api/stock/overview', null, admin)).body;
  assert.equal(ov.supplies[0].central_qty, 6);
  assert.equal(ov.employees.find((e) => e.id === maria.id).items[0].consumed, 1.5);

  const rep = (await j('GET', '/api/reports/summary?from=2026-12-01&to=2026-12-31', null, admin)).body;
  assert.equal(rep.totals.receita, 200);
  assert.equal(rep.totals.agendado, 1);
  assert.equal(rep.byEmployee.find((e) => e.id === maria.id).concluido, 1);
  assert.equal((await j('GET', '/api/reports/summary', null, tm)).status, 403);

  // admin não pode se desativar
  const me = (await j('GET', '/api/me', null, admin)).body;
  assert.equal((await j('PATCH', `/api/users/${me.id}`, { active: false }, admin)).status, 400);
  // desativar funcionário bloqueia o login
  await j('PATCH', `/api/users/${ana.id}`, { active: false }, admin);
  assert.equal((await j('GET', '/api/me', null, ta)).status, 401);
});

// PNG 1x1 válido
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function setup() {
  const admin = await login('admin', 'admin123');
  const uname = 'u' + Math.random().toString(36).slice(2, 8);
  const emp = (await j('POST', '/api/users', { name: 'Joana Lima', username: uname, password: 'senha123', role: 'employee' }, admin)).body;
  const tok = await login(uname, 'senha123');
  const cli = (await j('POST', '/api/clients', { name: 'Maria Souza', address: 'Rua B, 5', phone: '(555) 123-4567', lang: 'en' }, admin)).body;
  return { admin, emp, tok, cli };
}

test('check-in opcional, fotos, incidente e anotações', async () => {
  const { admin, emp, tok, cli } = await setup();
  const s = (await j('POST', '/api/services', { client_id: cli.id, employee_id: emp.id, date: '2026-12-14', start_time: '08:00', price: 100 }, admin)).body;
  // fotos antes/depois sem check-in
  const b = await j('POST', `/api/services/${s.id}/photos`, { kind: 'before', data: PNG }, tok);
  assert.equal(b.status, 200);
  assert.equal((await j('POST', `/api/services/${s.id}/photos`, { kind: 'incident', data: PNG }, tok)).status, 400); // exige descrição
  assert.equal((await j('POST', `/api/services/${s.id}/photos`, { kind: 'incident', data: PNG, note: 'Vaso quebrado' }, tok)).status, 200);
  assert.equal((await j('POST', `/api/services/${s.id}/photos`, { kind: 'before', data: Buffer.from('not an image at all!!').toString('base64') }, tok)).status, 400);
  // anotação de mudança pedida pelo cliente
  assert.equal((await j('POST', `/api/services/${s.id}/notes`, { text: 'Cliente pediu para limpar a varanda' }, tok)).status, 200);
  // download da imagem: com header e com ?token=
  const img = await fetch(`${base}/api/photos/${b.body.id}?token=${tok}`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(`${base}/api/photos/${b.body.id}`)).status, 401);
  // outro funcionário não enxerga a foto
  const o = (await j('POST', '/api/users', { name: 'Outro', username: 'outro1', password: 'senha123', role: 'employee' }, admin)).body;
  assert.ok(o.id);
  assert.equal((await fetch(`${base}/api/photos/${b.body.id}?token=${await login('outro1', 'senha123')}`)).status, 404);
  // concluir direto, sem check-in
  const co = await j('POST', `/api/services/${s.id}/checkout`, { notes: 'ok' }, tok);
  assert.equal(co.body.status, 'concluido');
  assert.equal(co.body.checkin_at, null);
  assert.equal(co.body.photos.length, 2);
  assert.equal(co.body.notes_log[0].text, 'Cliente pediu para limpar a varanda');
  const sum = (await j('GET', '/api/reports/summary?from=2026-12-01&to=2026-12-31', null, admin)).body;
  assert.equal(sum.incidents.length, 1);
  // erros traduzidos
  const en = await fetch(base + '/api/services/9999', { headers: { authorization: 'Bearer ' + admin, 'x-lang': 'en' } });
  assert.equal((await en.json()).error, 'Service not found');
});

test('jornada: 1ª casa até a última + almoço; comparação de tempo por casa', async () => {
  const { admin, emp, tok, cli } = await setup();
  const mk = (d, t) => j('POST', '/api/services', { client_id: cli.id, employee_id: emp.id, date: d, start_time: t, price: 50 }, admin);
  const a = (await mk('2026-12-15', '08:00')).body, b = (await mk('2026-12-15', '13:00')).body;
  assert.equal((await j('POST', '/api/lunch/end', { date: '2026-12-15' }, tok)).status, 400);
  await j('POST', `/api/services/${a.id}/checkin`, {}, tok);
  await j('POST', `/api/services/${a.id}/checkout`, {}, tok);
  assert.equal((await j('POST', '/api/lunch/start', { date: '2026-12-15' }, tok)).status, 200);
  assert.equal((await j('POST', '/api/lunch/start', { date: '2026-12-15' }, tok)).status, 400);
  assert.equal((await j('POST', '/api/lunch/end', { date: '2026-12-15' }, tok)).status, 200);
  await j('POST', `/api/services/${b.id}/checkin`, {}, tok);
  await j('POST', `/api/services/${b.id}/checkout`, {}, tok);
  const w = (await j('GET', '/api/workdays?date=2026-12-15', null, tok)).body;
  assert.equal(w.length, 1);
  assert.equal(w[0].houses, 2);
  assert.ok(w[0].first_in && w[0].last_out && w[0].lunch_start && w[0].lunch_end);
  assert.ok(w[0].span_min >= 0 && w[0].net_min <= w[0].span_min);
  // funcionário só enxerga a própria jornada; admin vê todas
  assert.ok((await j('GET', '/api/workdays?date=2026-12-15', null, admin)).body.length >= 1);
  const ht = (await j('GET', '/api/reports/house-times?from=2026-12-01&to=2026-12-31', null, admin)).body;
  assert.ok(Array.isArray(ht.clients) && Array.isArray(ht.employees));
  assert.equal((await j('GET', '/api/reports/house-times', null, tok)).status, 403);
});

test('estoque: preço de compra, baixa e alerta de estoque baixo', async () => {
  const admin = await login('admin', 'admin123');
  const sp = (await j('POST', '/api/supplies', { name: 'Esponja', unit: 'un', min_qty: 5 }, admin)).body;
  await j('POST', '/api/supplies/movements', { supply_id: sp.id, type: 'entrada', qty: 10, unit_price: 2.5 }, admin);
  await j('POST', '/api/supplies/movements', { supply_id: sp.id, type: 'baixa', qty: 6, note: 'perda' }, admin);
  assert.equal((await j('POST', '/api/supplies/movements', { supply_id: sp.id, type: 'baixa', qty: 99 }, admin)).status, 400);
  const row = (await j('GET', '/api/supplies', null, admin)).body.find((x) => x.id === sp.id);
  assert.equal(row.central_qty, 4);
  assert.equal(row.last_price, 2.5);
  assert.equal(row.stock_value, 10);
  assert.equal(row.low, true);
  assert.equal((await j('GET', '/api/reports/summary', null, admin)).body.lowStock.some((x) => x.id === sp.id), true);
});

test('importação de clientes em massa', async () => {
  const admin = await login('admin', 'admin123');
  const rows = [
    { Nome: 'Ana Costa', Telefone: '555-111-2222', 'Endereço': 'Av. 1', 'Observações': 'cão', Idioma: 'English' },
    { name: 'Bruno', phone: '555-333-4444', address: 'Av. 2' },
    { name: 'Sem endereço' },
    { name: 'Ana Costa', address: 'Av. 1', notes: 'repetida' }, // repete a primeira
    {},
  ];
  const dry = await j('POST', '/api/clients/import', { rows, dry_run: true }, admin);
  assert.equal(dry.body.created, 2); assert.equal(dry.body.updated, 1); assert.equal(dry.body.errors.length, 1); assert.equal(dry.body.skipped, 1);
  const before = (await j('GET', '/api/clients', null, admin)).body.length;
  const r = await j('POST', '/api/clients/import', { rows }, admin);
  assert.equal(r.body.errors[0].row, 4);
  const list = (await j('GET', '/api/clients', null, admin)).body;
  assert.equal(list.length, before + 2);
  const ana = list.find((c) => c.name === 'Ana Costa');
  assert.equal(ana.lang, 'en'); assert.equal(ana.notes, 'repetida');
  // reimportar não duplica
  const again = await j('POST', '/api/clients/import', { rows }, admin);
  assert.equal(again.body.created, 0);
  assert.equal((await j('GET', '/api/clients', null, admin)).body.length, before + 2);
  assert.equal((await j('POST', '/api/clients/import', { rows: [] }, admin)).status, 400);
});

test('lembretes: mensagem por idioma, links e envio automático sem duplicar', async () => {
  const { admin, emp, cli } = await setup();
  const d = new Date(); d.setDate(d.getDate() + 1);
  const tomorrow = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const s = (await j('POST', '/api/services', { client_id: cli.id, employee_id: emp.id, date: tomorrow, start_time: '09:30', price: 1 }, admin)).body;
  const bad = (await j('POST', '/api/clients', { name: 'Zero', address: 'x', phone: '555 0000' }, admin)).body;
  const s2 = (await j('POST', '/api/services', { client_id: bad.id, employee_id: emp.id, date: tomorrow, start_time: '10:00', price: 1 }, admin)).body;
  const list = (await j('GET', '/api/reminders', null, admin)).body;
  const it = list.items.find((x) => x.service_id === s.id);
  assert.match(it.message, /^Hi Maria!.*09:30.*Joana/);
  assert.equal(it.phone, '+15551234567');
  assert.ok(it.wa_link.startsWith('https://wa.me/15551234567?text='));
  sent.length = 0;
  const hora = (await j('GET', '/api/reminders/config', null, admin)).body.hour;
  assert.equal((await app.locals.runReminders(new Date(2026, 0, 1, hora - 1))).length, 0); // antes da hora
  const r1 = await app.locals.runReminders(new Date(2026, 0, 1, hora));
  assert.equal(r1.filter((x) => x.status === 'sent').length >= 1, true);
  assert.equal(sent.some((m) => m.to === '+15551234567'), true);
  const n = sent.length;
  await app.locals.runReminders(new Date(2026, 0, 1, hora)); // não reenvia o que já foi
  assert.equal(sent.filter((m) => m.to === '+15551234567').length, 1);
  const after = (await j('GET', '/api/reminders', null, admin)).body.items;
  assert.equal(after.find((x) => x.service_id === s.id).status, 'sent');
  assert.equal(after.find((x) => x.service_id === s2.id).status, 'failed'); // falha registrada
  assert.ok(n >= 1);
  const put = await j('PUT', '/api/reminders/config', { template_pt: 'Oi {cliente}, amanhã {hora}!' }, admin);
  assert.equal(put.status, 200);
});

test('cálculo de jornada e tempo por casa com horários reais', async () => {
  const { admin, emp, cli } = await setup();
  const emp2 = (await j('POST', '/api/users', { name: 'Rápida', username: 'rapida1', password: 'senha123', role: 'employee' }, admin)).body;
  const mk = async (e, date, t0, in_, out) => {
    const s = (await j('POST', '/api/services', { client_id: cli.id, employee_id: e.id, date, start_time: t0, price: 10 }, admin)).body;
    theDb.prepare("UPDATE services SET status='concluido', checkin_at=?, checkout_at=? WHERE id=?").run(`${date}T${in_}:00.000Z`, `${date}T${out}:00.000Z`, s.id);
  };
  // Joana: casa 1 das 08:00 às 10:00 (120 min) e casa 2 das 13:00 às 15:30 (150 min); almoço 11:00–12:00
  await mk(emp, '2026-11-02', '08:00', '08:00', '10:00');
  await mk(emp, '2026-11-02', '13:00', '13:00', '15:30');
  theDb.prepare("INSERT INTO lunch_breaks (employee_id,date,start_at,end_at) VALUES (?,?,?,?)").run(emp.id, '2026-11-02', '2026-11-02T11:00:00.000Z', '2026-11-02T12:00:00.000Z');
  // Rápida faz a mesma casa em 60 min
  await mk(emp2, '2026-11-03', '08:00', '08:00', '09:00');
  await mk(emp, '2026-11-04', '08:00', '08:00', '11:00'); // Joana: 180 min na mesma casa
  const w = (await j('GET', `/api/workdays?from=2026-11-02&to=2026-11-02&employee_id=${emp.id}`, null, admin)).body[0];
  assert.equal(w.span_min, 450);   // 08:00 → 15:30
  assert.equal(w.lunch_min, 60);
  assert.equal(w.net_min, 390);
  assert.equal(w.houses, 2);
  const ht = (await j('GET', '/api/reports/house-times?from=2026-11-01&to=2026-11-30', null, admin)).body;
  const house = ht.clients.find((c) => c.client_id === cli.id);
  assert.equal(house.count, 4);
  assert.equal(house.by_employee[0].employee_name, 'Rápida');   // mais rápido primeiro
  assert.equal(house.by_employee[0].avg_min, 60);
  assert.equal(house.by_employee[1].avg_min, 150);               // (120+150+180)/3
  const rap = ht.employees.find((e) => e.employee_name === 'Rápida'), joa = ht.employees.find((e) => e.employee_id === emp.id);
  assert.ok(rap.vs_house_pct < 0 && joa.vs_house_pct > 0);
});

test('offline: horário real da ação (at) e reenvio idempotente (X-Op-Id)', async () => {
  const { admin, emp, tok, cli } = await setup();
  const s = (await j('POST', '/api/services', { client_id: cli.id, employee_id: emp.id, date: '2026-12-16', start_time: '08:00', price: 10 }, admin)).body;
  const post = (path, body, op) => fetch(base + '/api' + path, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok, ...(op ? { 'x-op-id': op } : {}) }, body: JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();

  // check-in feito há 3h, sincronizado agora
  const ci = await post(`/services/${s.id}/checkin`, { at: hoursAgo(3) }, 'op-checkin-1');
  assert.equal(ci.status, 200);
  assert.equal(ci.body.checkin_at, hoursAgo(3).slice(0, 16) === ci.body.checkin_at.slice(0, 16) ? ci.body.checkin_at : null);
  assert.ok(Date.now() - Date.parse(ci.body.checkin_at) > 2.9 * 3600e3);
  // repetição do MESMO envio (resposta perdida) → mesma resposta, sem erro de "já iniciado"
  const again = await post(`/services/${s.id}/checkin`, { at: hoursAgo(3) }, 'op-checkin-1');
  assert.equal(again.status, 200);
  assert.equal(again.body.checkin_at, ci.body.checkin_at);
  // sem X-Op-Id a repetição é rejeitada normalmente
  assert.equal((await post(`/services/${s.id}/checkin`, {}, null)).status, 400);
  // horário no futuro é ignorado (usa o do servidor); anterior ao check-in é ajustado
  const co = await post(`/services/${s.id}/checkout`, { at: hoursAgo(5), supplies: [] }, 'op-checkout-1');
  assert.equal(co.body.checkout_at, co.body.checkin_at);
  // foto e anotação com horário do aparelho, sem duplicar no reenvio
  const p1 = await post(`/services/${s.id}/photos`, { kind: 'after', data: PNG, at: hoursAgo(2) }, 'op-photo-1');
  const p2 = await post(`/services/${s.id}/photos`, { kind: 'after', data: PNG, at: hoursAgo(2) }, 'op-photo-1');
  assert.equal(p1.body.id, p2.body.id);
  assert.ok(Date.now() - Date.parse(p1.body.created_at) > 1.9 * 3600e3);
  await post(`/services/${s.id}/notes`, { text: 'oi' }, 'op-note-1');
  await post(`/services/${s.id}/notes`, { text: 'oi' }, 'op-note-1');
  const det = (await j('GET', `/api/services/${s.id}`, null, tok)).body;
  assert.equal(det.photos.length, 1);
  assert.equal(det.notes_log.length, 1);
  // mesmo op-id de OUTRO usuário não colide
  const fut = await post(`/services/${s.id}/notes`, { text: 'x', at: new Date(Date.now() + 3600e3).toISOString() }, 'op-note-2');
  assert.ok(Date.parse(fut.body.created_at) < Date.now() + 60e3);
  // almoço com horário do aparelho
  await post('/lunch/start', { date: '2026-12-16', at: hoursAgo(4) }, 'op-l1');
  await post('/lunch/end', { date: '2026-12-16', at: hoursAgo(3.5) }, 'op-l2');
  const w = (await j('GET', '/api/workdays?date=2026-12-16', null, tok)).body[0];
  assert.equal(Math.round(w.lunch_min), 30);
});

test('migração v2 → v3 cria a tabela de idempotência em bancos existentes', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pm4m-')), 'x.sqlite');
  const d = openDb(f);
  d.exec('DROP TABLE idempotency; PRAGMA user_version = 2');
  d.close();
  const d2 = openDb(f);
  assert.equal(d2.prepare('PRAGMA user_version').get().user_version, 3);
  assert.ok(d2.prepare("SELECT 1 FROM sqlite_master WHERE name='idempotency'").get());
});
