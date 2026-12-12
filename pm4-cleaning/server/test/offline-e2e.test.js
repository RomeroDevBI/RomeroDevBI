// Ponta a ponta: o motor offline do app (mobile/src/offline) conversando com o servidor REAL,
// com a conexão caindo e voltando.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb, seedAdmin } = require('../src/db');
const { createApp } = require('../src/app');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

test('funcionário trabalha o dia inteiro offline e tudo sobe certo ao voltar o sinal', async () => {
  const { createEngine } = await import('../../mobile/src/offline/engine.ts');
  const { toRequest } = await import('../../mobile/src/offline/requests.ts');
  const { applyOps, computeWorkday } = await import('../../mobile/src/offline/overlay.ts');

  const db = openDb(':memory:'); seedAdmin(db, { username: 'admin', password: 'admin123' });
  const server = createApp({ db, jwtSecret: 's', dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pm4e-')) }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (method, p, body, token, extra = {}) => {
    const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  try {
    const admin = (await call('POST', '/auth/login', { username: 'admin', password: 'admin123' })).body.token;
    const emp = (await call('POST', '/users', { name: 'Joana', username: 'joana', password: 'senha123', role: 'employee' }, admin)).body;
    const tok = (await call('POST', '/auth/login', { username: 'joana', password: 'senha123' })).body.token;
    const cli = (await call('POST', '/clients', { name: 'Casa A', address: 'Rua 1' }, admin)).body;
    const cli2 = (await call('POST', '/clients', { name: 'Casa B', address: 'Rua 2' }, admin)).body;
    const sp = (await call('POST', '/supplies', { name: 'Detergente', unit: 'L' }, admin)).body;
    await call('POST', '/supplies/movements', { supply_id: sp.id, type: 'entrada', qty: 10, unit_price: 3 }, admin);
    await call('POST', '/supplies/movements', { supply_id: sp.id, type: 'entrega', employee_id: emp.id, qty: 5 }, admin);
    const date = '2026-12-20';
    const s1 = (await call('POST', '/services', { client_id: cli.id, employee_id: emp.id, date, start_time: '08:00', price: 100 }, admin)).body;
    const s2 = (await call('POST', '/services', { client_id: cli2.id, employee_id: emp.id, date, start_time: '13:00', price: 100 }, admin)).body;

    // "Aparelho": rede controlada. Cada envio usa toRequest (o mesmo código do app) + X-Op-Id.
    let online = false, dropAfterSend = 0; const log = [];
    const send = async (op) => {
      if (!online) return { kind: 'network' };
      const r = toRequest(op, op.type === 'photo' ? PNG : undefined);
      const res = await call(r.method, r.path, r.body, tok, { 'x-op-id': op.id });
      log.push(`${op.type}:${res.status}`);
      if (dropAfterSend > 0) { dropAfterSend--; return { kind: 'network' }; }   // servidor processou, mas a resposta "se perdeu"
      if (res.status >= 200 && res.status < 300) return { kind: 'ok' };
      return res.status >= 500 ? { kind: 'retry', message: res.body.error } : { kind: 'rejected', message: res.body.error };
    };
    const store = new Map();
    const eng = createEngine({ storage: { getItem: async (k) => store.get(k) ?? null, setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); } }, key: 'q', send });
    await eng.load();

    // ---- dia inteiro SEM sinal, horários reais do aparelho ----
    const at = (h, m) => { const d = new Date(Date.now() - 12 * 3600e3); d.setUTCHours(h, m, 0, 0); return d.toISOString(); };
    const enq = (o, h, m) => eng.enqueue({ ...o, at: at(h, m) });
    await enq({ type: 'checkin', serviceId: s1.id }, 8, 0);
    await enq({ type: 'photo', serviceId: s1.id, kind: 'before', photoKey: 'k1' }, 8, 5);
    await enq({ type: 'note', serviceId: s1.id, text: 'Cliente pediu varanda' }, 8, 30);
    await enq({ type: 'photo', serviceId: s1.id, kind: 'incident', note: 'Vaso quebrado', photoKey: 'k2' }, 9, 0);
    await enq({ type: 'checkout', serviceId: s1.id, supplies: [{ supply_id: sp.id, qty: 1.5 }] }, 10, 0);
    await enq({ type: 'lunch_start', date }, 11, 0);
    await enq({ type: 'lunch_end', date }, 12, 0);
    await enq({ type: 'checkout', serviceId: s2.id, supplies: [] }, 15, 30);   // 2ª casa: SEM check-in (opcional)
    assert.equal(eng.state().pending, 8);
    assert.deepEqual((await eng.flush()).stopped, 'network');
    assert.equal((await call('GET', `/services/${s1.id}`, null, tok)).body.status, 'agendado'); // servidor ainda não sabe de nada

    // a tela offline já mostra o resultado (overlay) e a jornada calculada no aparelho
    const base1 = (await call('GET', `/services/${s1.id}`, null, tok)).body, base2 = (await call('GET', `/services/${s2.id}`, null, tok)).body;
    const o1 = applyOps(base1, eng.list()), o2 = applyOps(base2, eng.list());
    assert.equal(o1.status, 'concluido'); assert.equal(o1.duration_min, 120); assert.equal(o2.status, 'concluido');

    // ---- volta o sinal; a 1ª resposta se perde (reenvio idempotente) ----
    online = true; dropAfterSend = 1;
    const r1 = await eng.flush();
    assert.equal(r1.stopped, 'network');            // parou na resposta perdida
    const r2 = await eng.flush();                   // reenvia a MESMA operação (mesmo X-Op-Id) e segue
    assert.equal(r2.stopped, null);
    assert.equal(eng.state().pending, 0);
    assert.equal(eng.state().failed, 0);

    // ---- servidor ficou exatamente como se tivesse sido feito online, com os horários reais ----
    const d1 = (await call('GET', `/services/${s1.id}`, null, tok)).body;
    assert.equal(d1.status, 'concluido');
    assert.equal(d1.checkin_at, at(8, 0));
    assert.equal(d1.checkout_at, at(10, 0));
    assert.equal(d1.duration_min, 120);
    assert.equal(d1.photos.length, 2);                                  // sem duplicar apesar do reenvio
    assert.equal(d1.photos.find((p) => p.kind === 'incident').note, 'Vaso quebrado');
    assert.equal(d1.notes_log.length, 1);
    assert.equal(d1.notes_log[0].created_at, at(8, 30));
    assert.equal(d1.consumption[0].qty, 1.5);
    const d2 = (await call('GET', `/services/${s2.id}`, null, tok)).body;
    assert.equal(d2.status, 'concluido'); assert.equal(d2.checkin_at, null);
    const mine = (await call('GET', '/supplies', null, tok)).body[0];
    assert.equal(mine.qty, 3.5);                                        // 5 − 1,5 uma única vez
    // jornada no servidor == jornada calculada no aparelho (mesma regra)
    const [wdServer] = (await call('GET', `/workdays?from=${date}&to=${date}`, null, tok)).body;
    const wdLocal = computeWorkday(wdServer.date, [o1, o2], null, [], { id: emp.id, name: 'Joana' });
    assert.ok(wdServer.first_in && wdServer.last_out);
    assert.equal(wdServer.lunch_min, 60);
    assert.equal(wdLocal.first_in, wdServer.first_in);
    // check-out sem check-in: só a 1ª casa tem horário de início → jornada 08:00 → 10:00 (último check-out com horário = 15:30 também conta)
    assert.equal(wdServer.last_out, at(15, 30));
    assert.equal(wdServer.span_min, 450);
    assert.equal(wdServer.net_min, 390);
    assert.ok(log.length >= 8);
  } finally { server.close(); }
});

test('operação rejeitada pelo servidor não trava as outras (ex.: serviço cancelado pelo admin)', async () => {
  const { createEngine } = await import('../../mobile/src/offline/engine.ts');
  const { toRequest } = await import('../../mobile/src/offline/requests.ts');
  const db = openDb(':memory:'); seedAdmin(db, { username: 'admin', password: 'admin123' });
  const server = createApp({ db, jwtSecret: 's', dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pm4e-')) }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (method, p, body, token, extra = {}) => {
    const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  try {
    const admin = (await call('POST', '/auth/login', { username: 'admin', password: 'admin123' })).body.token;
    const emp = (await call('POST', '/users', { name: 'J', username: 'jj', password: 'senha123', role: 'employee' }, admin)).body;
    const tok = (await call('POST', '/auth/login', { username: 'jj', password: 'senha123' })).body.token;
    const cli = (await call('POST', '/clients', { name: 'C', address: 'R' }, admin)).body;
    const a = (await call('POST', '/services', { client_id: cli.id, employee_id: emp.id, date: '2026-12-21', start_time: '08:00' }, admin)).body;
    const b = (await call('POST', '/services', { client_id: cli.id, employee_id: emp.id, date: '2026-12-21', start_time: '10:00' }, admin)).body;
    await call('PATCH', `/services/${a.id}`, { status: 'cancelado' }, admin);     // admin cancelou enquanto o funcionário estava offline
    const send = async (op) => {
      const r = toRequest(op); const res = await call(r.method, r.path, r.body, tok, { 'x-op-id': op.id });
      return res.status < 300 ? { kind: 'ok' } : res.status >= 500 ? { kind: 'retry', message: res.body.error } : { kind: 'rejected', message: res.body.error };
    };
    const m = new Map();
    const eng = createEngine({ storage: { getItem: async (k) => m.get(k) ?? null, setItem: async (k, v) => { m.set(k, v); }, removeItem: async (k) => { m.delete(k); } }, key: 'q', send });
    await eng.load();
    await eng.enqueue({ type: 'checkin', serviceId: a.id });
    await eng.enqueue({ type: 'checkin', serviceId: b.id });
    const r = await eng.flush();
    assert.equal(r.rejected, 1); assert.equal(r.sent, 1);
    assert.equal(eng.list()[0].failed.length > 0, true);
    assert.equal((await call('GET', `/services/${b.id}`, null, tok)).body.status, 'em_andamento');
  } finally { server.close(); }
});
