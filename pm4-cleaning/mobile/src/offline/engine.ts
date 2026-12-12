// Motor de sincronização: fila persistente de operações feitas offline, enviada em ordem quando houver servidor.
// Sem dependências do React Native (armazenamento e envio são injetados) para poder ser testado.
import type { Op } from './overlay';

export interface KV { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void>; removeItem(k: string): Promise<void> }
// ok: aceito | network: sem conexão com o servidor (tentar depois) | retry: erro temporário (5xx/401) | rejected: o servidor recusou (não adianta repetir)
export type SendResult = { kind: 'ok' } | { kind: 'network' } | { kind: 'retry'; message: string } | { kind: 'rejected'; message: string };
export type NewOp = Op extends infer T ? (T extends Op ? Omit<T, 'id' | 'at'> & { at?: string } : never) : never;

export interface EngineState { pending: number; failed: number; syncing: boolean; lastSyncedAt: number; version: number }
export interface FlushResult { sent: number; rejected: number; stopped: 'network' | 'retry' | null }

export function createEngine(opts: { storage: KV; key: string; send: (op: Op) => Promise<SendResult>; now?: () => string; genId?: () => string; onSent?: (op: Op) => Promise<void> }) {
  const now = opts.now || (() => new Date().toISOString());
  const genId = opts.genId || (() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
  let queue: Op[] = [];
  let syncing = false;
  let lastSyncedAt = 0;
  let version = 0;
  const listeners = new Set<() => void>();
  let snapshot: EngineState = { pending: 0, failed: 0, syncing: false, lastSyncedAt: 0, version: 0 };

  const emit = () => {
    version += 1;
    snapshot = { pending: queue.filter((o) => !o.failed).length, failed: queue.filter((o) => o.failed).length, syncing, lastSyncedAt, version };
    listeners.forEach((l) => l());
  };
  const persist = () => opts.storage.setItem(opts.key, JSON.stringify(queue));

  return {
    async load() {
      try { queue = JSON.parse((await opts.storage.getItem(opts.key)) || '[]'); } catch { queue = []; }
      emit();
    },
    list: () => queue,
    state: () => snapshot,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },

    async enqueue(op: NewOp): Promise<Op> {
      const full = { ...op, id: genId(), at: op.at || now() } as Op;
      queue = [...queue, full];
      await persist(); // grava no aparelho ANTES de qualquer envio: nada se perde se o app fechar
      emit();
      return full;
    },
    async discard(id: string) {
      const op = queue.find((o) => o.id === id);
      queue = queue.filter((o) => o.id !== id);
      await persist();
      if (op && op.type === 'photo') await opts.onSent?.(op); // libera a foto guardada
      emit();
    },
    async retry(id: string) {
      queue = queue.map((o) => (o.id === id ? { ...o, failed: undefined } : o));
      await persist(); emit();
    },
    async clear() { queue = []; await opts.storage.removeItem(opts.key); emit(); },

    // Envia em ordem. Para ao primeiro problema de conexão; recusas do servidor ficam marcadas e a fila segue.
    async flush(): Promise<FlushResult> {
      const res: FlushResult = { sent: 0, rejected: 0, stopped: null };
      if (syncing) return res; // um envio por vez
      syncing = true; emit();
      try {
        for (const op of [...queue]) {
          if (op.failed) continue;
          if (!queue.some((o) => o.id === op.id)) continue; // descartada durante o envio
          const r = await opts.send(op);
          if (r.kind === 'ok') {
            queue = queue.filter((o) => o.id !== op.id);
            await persist(); await opts.onSent?.(op); res.sent += 1;
          } else if (r.kind === 'rejected') {
            queue = queue.map((o) => (o.id === op.id ? { ...o, failed: r.message } : o));
            await persist(); res.rejected += 1;
          } else { res.stopped = r.kind; break; }
          emit();
        }
        if (res.sent) lastSyncedAt = Date.now();
      } finally { syncing = false; emit(); }
      return res;
    },
  };
}
export type Engine = ReturnType<typeof createEngine>;
