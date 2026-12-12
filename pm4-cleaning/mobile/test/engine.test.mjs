import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/offline/engine.ts';

const mem = () => { const m = new Map(); return { m, getItem: async (k) => m.get(k) ?? null, setItem: async (k, v) => { m.set(k, v); }, removeItem: async (k) => { m.delete(k); } }; };
const mk = (send, storage = mem(), extra = {}) => ({ storage, eng: createEngine({ storage, key: 'q', send, ...extra }) });

test('fila persiste e sobrevive a reiniciar o app', async () => {
  const { storage, eng } = mk(async () => ({ kind: 'network' }));
  await eng.load();
  await eng.enqueue({ type: 'checkin', serviceId: 1 });
  await eng.enqueue({ type: 'note', serviceId: 1, text: 'oi' });
  const eng2 = createEngine({ storage, key: 'q', send: async () => ({ kind: 'ok' }) });
  await eng2.load();
  assert.equal(eng2.list().length, 2);
  assert.equal(eng2.state().pending, 2);
});

test('sem conexão: nada é enviado, fila intacta e na mesma ordem; depois envia tudo', async () => {
  let online = false; const sent = [];
  const { eng } = mk(async (op) => { if (!online) return { kind: 'network' }; sent.push(op.type); return { kind: 'ok' }; });
  await eng.load();
  await eng.enqueue({ type: 'checkin', serviceId: 1 });
  await eng.enqueue({ type: 'checkout', serviceId: 1, supplies: [] });
  await eng.enqueue({ type: 'lunch_start', date: '2026-12-16' });
  const r1 = await eng.flush();
  assert.deepEqual([r1.sent, r1.stopped], [0, 'network']);
  assert.equal(eng.state().pending, 3);
  online = true;
  const r2 = await eng.flush();
  assert.equal(r2.sent, 3);
  assert.deepEqual(sent, ['checkin', 'checkout', 'lunch_start']);   // ordem preservada
  assert.equal(eng.state().pending, 0);
});

test('cai a rede no meio: o que foi enviado sai da fila, o resto fica', async () => {
  let n = 0;
  const { eng } = mk(async () => (++n <= 2 ? { kind: 'ok' } : { kind: 'network' }));
  await eng.load();
  for (let i = 0; i < 4; i++) await eng.enqueue({ type: 'note', serviceId: 1, text: 'n' + i });
  const r = await eng.flush();
  assert.equal(r.sent, 2);
  assert.deepEqual(eng.list().map((o) => o.text), ['n2', 'n3']);
});

test('recusa do servidor marca a operação com erro e NÃO trava as demais', async () => {
  const { eng } = mk(async (op) => (op.text === 'ruim' ? { kind: 'rejected', message: 'Serviço não encontrado' } : { kind: 'ok' }));
  await eng.load();
  await eng.enqueue({ type: 'note', serviceId: 1, text: 'ok1' });
  await eng.enqueue({ type: 'note', serviceId: 1, text: 'ruim' });
  await eng.enqueue({ type: 'note', serviceId: 1, text: 'ok2' });
  const r = await eng.flush();
  assert.deepEqual([r.sent, r.rejected], [2, 1]);
  assert.equal(eng.state().failed, 1);
  assert.equal(eng.state().pending, 0);
  assert.equal(eng.list()[0].failed, 'Serviço não encontrado');
  const id = eng.list()[0].id;
  await eng.retry(id);
  assert.equal(eng.state().pending, 1);
  await eng.discard(id);
  assert.equal(eng.list().length, 0);
});

test('o mesmo id da operação é reusado em cada tentativa (base da idempotência no servidor)', async () => {
  const ids = []; let n = 0;
  const { eng } = mk(async (op) => { ids.push(op.id); return ++n < 3 ? { kind: 'retry', message: '503' } : { kind: 'ok' }; });
  await eng.load();
  await eng.enqueue({ type: 'checkin', serviceId: 1 });
  await eng.flush(); await eng.flush(); await eng.flush();
  assert.equal(new Set(ids).size, 1);
  assert.equal(ids.length, 3);
  assert.equal(eng.state().pending, 0);
});

test('só um envio por vez (flush simultâneos não duplicam)', async () => {
  let calls = 0;
  const { eng } = mk(async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return { kind: 'ok' }; });
  await eng.load();
  await eng.enqueue({ type: 'checkin', serviceId: 1 });
  await Promise.all([eng.flush(), eng.flush(), eng.flush()]);
  assert.equal(calls, 1);
});

test('horário da ação é o de quando o funcionário fez, não o do envio', async () => {
  let t = '2026-12-16T08:00:00.000Z';
  const { eng } = mk(async () => ({ kind: 'ok' }), mem(), { now: () => t });
  await eng.load();
  const op = await eng.enqueue({ type: 'checkin', serviceId: 1 });
  t = '2026-12-16T18:00:00.000Z';
  assert.equal(op.at, '2026-12-16T08:00:00.000Z');
});

test('descartar foto libera o arquivo guardado', async () => {
  const freed = [];
  const { eng } = mk(async () => ({ kind: 'network' }), mem(), { onSent: async (op) => { freed.push(op.photoKey); } });
  await eng.load();
  const op = await eng.enqueue({ type: 'photo', serviceId: 1, kind: 'before', photoKey: 'k9' });
  await eng.discard(op.id);
  assert.deepEqual(freed, ['k9']);
});
