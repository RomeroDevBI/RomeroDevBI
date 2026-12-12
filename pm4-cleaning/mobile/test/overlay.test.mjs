import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOps, computeWorkday, applySupplyUse, otherInProgress } from '../src/offline/overlay.ts';

const svc = (id, over = {}) => ({ id, status: 'agendado', checkin_at: null, checkout_at: null, checkout_notes: null, duration_min: null, consumption: [], photos: [], notes_log: [], ...over });
const T = (hhmm) => `2026-12-16T${hhmm}:00.000Z`;

test('check-in + check-out offline refletem na tela com a duração real', () => {
  const ops = [
    { id: 'a', type: 'checkin', serviceId: 1, at: T('08:00') },
    { id: 'b', type: 'checkout', serviceId: 1, at: T('10:30'), supplies: [{ supply_id: 5, qty: 1.5, name: 'Detergente', unit: 'L' }], notes: 'ok' },
  ];
  const s = applyOps(svc(1), ops);
  assert.equal(s.status, 'concluido');
  assert.equal(s.duration_min, 150);
  assert.equal(s.consumption[0].name, 'Detergente');
  assert.equal(s.has_pending, true);
  assert.equal(applyOps(svc(2), ops).status, 'agendado'); // outro serviço intacto
});

test('check-out sem check-in (opcional) conclui sem duração', () => {
  const s = applyOps(svc(1), [{ id: 'a', type: 'checkout', serviceId: 1, at: T('10:30'), supplies: [] }]);
  assert.equal(s.status, 'concluido');
  assert.equal(s.checkin_at, null);
  assert.equal(s.duration_min, null);
});

test('fotos e anotações pendentes aparecem marcadas como pendentes; erradas (failed) são ignoradas', () => {
  const ops = [
    { id: 'p', type: 'photo', serviceId: 1, kind: 'before', photoKey: 'k1', at: T('08:01') },
    { id: 'n', type: 'note', serviceId: 1, text: 'limpar varanda', at: T('08:02') },
    { id: 'x', type: 'note', serviceId: 1, text: 'rejeitada', at: T('08:03'), failed: 'erro' },
  ];
  const s = applyOps(svc(1), ops);
  assert.equal(s.photos.length, 1);
  assert.equal(s.photos[0].pending, true);
  assert.equal(s.photos[0].local_key, 'k1');
  assert.equal(s.notes_log.length, 1);
});

test('jornada: 1ª casa → última, menos almoço; calculada offline', () => {
  const ops = [
    { id: '1', type: 'checkin', serviceId: 1, at: T('08:00') }, { id: '2', type: 'checkout', serviceId: 1, at: T('10:00'), supplies: [] },
    { id: '3', type: 'lunch_start', date: '2026-12-16', at: T('11:00') }, { id: '4', type: 'lunch_end', date: '2026-12-16', at: T('12:00') },
    { id: '5', type: 'checkin', serviceId: 2, at: T('13:00') }, { id: '6', type: 'checkout', serviceId: 2, at: T('15:30'), supplies: [] },
  ];
  const services = [applyOps(svc(1), ops), applyOps(svc(2), ops)];
  const w = computeWorkday('2026-12-16', services, null, ops, { id: 9, name: 'Joana' });
  assert.equal(w.span_min, 450);
  assert.equal(w.lunch_min, 60);
  assert.equal(w.net_min, 390);
  assert.equal(w.houses, 2);
  assert.equal(w.ongoing, false);
});

test('jornada em curso usa "agora"; sem nada iniciado devolve null', () => {
  const ops = [{ id: '1', type: 'checkin', serviceId: 1, at: T('08:00') }];
  const w = computeWorkday('2026-12-16', [applyOps(svc(1), ops)], null, ops, { id: 9, name: 'J' }, T('09:30'));
  assert.equal(w.ongoing, true);
  assert.equal(w.span_min, 90);
  assert.equal(computeWorkday('2026-12-16', [svc(1)], null, [], { id: 9, name: 'J' }), null);
});

test('insumos em mãos descontam check-outs pendentes', () => {
  const ops = [{ id: '1', type: 'checkout', serviceId: 1, at: T('10:00'), supplies: [{ supply_id: 5, qty: 1.5 }] }];
  const r = applySupplyUse([{ id: 5, qty: 4 }, { id: 6, qty: 2 }], ops);
  assert.deepEqual(r.map((x) => x.qty), [2.5, 2]);
});

test('detecta outro serviço em andamento', () => {
  assert.equal(otherInProgress([svc(1), svc(2, { status: 'em_andamento' })], 1)?.id, 2);
  assert.equal(otherInProgress([svc(2, { status: 'em_andamento' })], 2), null);
});
