// Lógica pura do modo offline (sem React Native): aplica por cima dos dados do servidor as operações
// que o funcionário já fez mas ainda não foram enviadas, para a tela refletir o estado real na hora.

export type PhotoKind = 'before' | 'after' | 'incident';
export interface SupplyUse { supply_id: number; qty: number; name?: string; unit?: string }

interface BaseOp { id: string; at: string; failed?: string; label?: string }
export type Op = BaseOp & (
  | { type: 'checkin'; serviceId: number; lat?: number; lng?: number }
  | { type: 'checkout'; serviceId: number; lat?: number; lng?: number; supplies: SupplyUse[]; notes?: string }
  | { type: 'lunch_start'; date: string }
  | { type: 'lunch_end'; date: string }
  | { type: 'photo'; serviceId: number; kind: PhotoKind; note?: string; photoKey: string }
  | { type: 'note'; serviceId: number; text: string; author?: string }
);

interface ServiceLike {
  id: number; status: string; checkin_at: string | null; checkout_at: string | null; checkout_notes: string | null; duration_min: number | null;
  consumption: { supply_id: number; name: string; unit: string; qty: number }[];
  photos: { id: number; kind: PhotoKind; note: string | null; created_at: string; local_key?: string; pending?: boolean }[];
  notes_log: { id: number; text: string; created_at: string; author: string; pending?: boolean }[];
  has_pending?: boolean;
}

// Operações com erro (rejeitadas pelo servidor) não entram na simulação: o servidor não as aceitou.
export const live = (ops: Op[]) => ops.filter((o) => !o.failed);
const minutes = (a: string, b: string) => Math.max(0, Math.round(((Date.parse(b) - Date.parse(a)) / 60000) * 10) / 10);

export function applyOps<S extends ServiceLike>(svc: S, ops: Op[]): S {
  const mine = live(ops).filter((o) => 'serviceId' in o && o.serviceId === svc.id);
  if (!mine.length) return svc;
  const s: S = { ...svc, consumption: [...svc.consumption], photos: [...svc.photos], notes_log: [...svc.notes_log], has_pending: true };
  let n = 0;
  for (const o of mine) {
    n += 1;
    if (o.type === 'checkin') { s.status = 'em_andamento'; s.checkin_at = o.at; }
    else if (o.type === 'checkout') {
      s.status = 'concluido';
      s.checkout_at = s.checkin_at && o.at < s.checkin_at ? s.checkin_at : o.at;
      s.checkout_notes = o.notes?.trim() || s.checkout_notes;
      for (const u of o.supplies) s.consumption.push({ supply_id: u.supply_id, name: u.name || '', unit: u.unit || '', qty: u.qty });
    } else if (o.type === 'photo') s.photos.push({ id: -n, kind: o.kind, note: o.note || null, created_at: o.at, local_key: o.photoKey, pending: true });
    else if (o.type === 'note') s.notes_log.push({ id: -n, text: o.text, created_at: o.at, author: o.author || '', pending: true });
  }
  s.duration_min = s.checkin_at && s.checkout_at ? minutes(s.checkin_at, s.checkout_at) : null;
  return s;
}

export interface WorkdayLike {
  employee_id: number; employee_name: string; date: string; first_in: string | null; last_out: string | null; houses: number; ongoing: boolean;
  lunch_start: string | null; lunch_end: string | null; span_min: number | null; lunch_min: number | null; net_min: number | null;
}

// Recalcula a jornada do dia (mesma regra do servidor): 1º check-in → último check-out, menos o almoço.
export function computeWorkday(date: string, services: ServiceLike[], base: WorkdayLike | null, ops: Op[], who: { id: number; name: string }, now = new Date().toISOString()): WorkdayLike | null {
  let lunchStart = base?.lunch_start ?? null, lunchEnd = base?.lunch_end ?? null;
  for (const o of live(ops)) {
    if (o.type === 'lunch_start' && o.date === date && !lunchStart) lunchStart = o.at;
    if (o.type === 'lunch_end' && o.date === date && lunchStart && !lunchEnd) lunchEnd = o.at < lunchStart ? lunchStart : o.at;
  }
  const started = services.filter((s) => s.status === 'em_andamento' || s.status === 'concluido');
  if (!started.length && !lunchStart) return null;
  const ins = started.map((s) => s.checkin_at).filter(Boolean) as string[];
  const outs = started.map((s) => s.checkout_at).filter(Boolean) as string[];
  const first_in = ins.length ? ins.reduce((a, b) => (a < b ? a : b)) : null;
  const last_out = outs.length ? outs.reduce((a, b) => (a > b ? a : b)) : null;
  const ongoing = started.some((s) => s.status === 'em_andamento');
  const end = ongoing ? now : last_out;
  const span = first_in && end ? minutes(first_in, end) : null;
  const lunch = lunchStart ? minutes(lunchStart, lunchEnd || now) : 0;
  return {
    employee_id: who.id, employee_name: who.name, date, first_in, last_out, houses: started.length, ongoing,
    lunch_start: lunchStart, lunch_end: lunchEnd, span_min: span, lunch_min: lunch,
    net_min: span === null ? null : Math.max(0, Math.round((span - lunch) * 10) / 10),
  };
}

// Insumos em mãos descontando o que já foi lançado em check-outs ainda não enviados.
export function applySupplyUse<T extends { id: number; qty: number }>(supplies: T[], ops: Op[]): T[] {
  const used = new Map<number, number>();
  for (const o of live(ops)) if (o.type === 'checkout') for (const u of o.supplies) used.set(u.supply_id, (used.get(u.supply_id) || 0) + u.qty);
  return supplies.map((s) => (used.has(s.id) ? { ...s, qty: s.qty - (used.get(s.id) as number) } : s));
}

export const pendingForService = (ops: Op[], id: number) => live(ops).some((o) => 'serviceId' in o && o.serviceId === id);

// Há outro serviço em andamento? (o servidor só permite um por vez; valida aqui para o aviso ser imediato)
export const otherInProgress = (services: ServiceLike[], id: number) => services.find((s) => s.id !== id && s.status === 'em_andamento') || null;
