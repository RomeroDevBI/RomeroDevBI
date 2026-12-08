const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb, seedAdmin } = require('../src/db');
const { createApp } = require('../src/app');

let server, base;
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
  seedAdmin(db, { username: 'admin', password: 'admin123' });
  server = createApp({ db, jwtSecret: 'test' }).listen(0);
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
  assert.equal((await j('POST', `/api/services/${s1.id}/checkout`, {}, tm)).status, 400);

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
