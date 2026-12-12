// Traduz cada operação offline na requisição HTTP correspondente (usado pelo app e pelos testes).
import type { Op } from './overlay';

export interface Req { method: 'POST'; path: string; body: Record<string, unknown>; timeoutMs: number }

export function toRequest(op: Op, photoData?: string): Req {
  switch (op.type) {
    case 'checkin': return { method: 'POST', path: `/services/${op.serviceId}/checkin`, body: { lat: op.lat, lng: op.lng, at: op.at }, timeoutMs: 20000 };
    case 'checkout': return { method: 'POST', path: `/services/${op.serviceId}/checkout`, timeoutMs: 20000,
      body: { lat: op.lat, lng: op.lng, at: op.at, notes: op.notes, supplies: op.supplies.map((u) => ({ supply_id: u.supply_id, qty: u.qty })) } };
    case 'lunch_start': return { method: 'POST', path: '/lunch/start', body: { date: op.date, at: op.at }, timeoutMs: 20000 };
    case 'lunch_end': return { method: 'POST', path: '/lunch/end', body: { date: op.date, at: op.at }, timeoutMs: 20000 };
    case 'note': return { method: 'POST', path: `/services/${op.serviceId}/notes`, body: { text: op.text, at: op.at }, timeoutMs: 20000 };
    case 'photo': return { method: 'POST', path: `/services/${op.serviceId}/photos`, body: { kind: op.kind, note: op.note, data: photoData, at: op.at }, timeoutMs: 120000 };
  }
}
