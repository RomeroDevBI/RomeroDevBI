// Camada de integração do modo offline com o React Native: armazenamento, rede, cache de leitura,
// fila de envio e sincronização automática.
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import { useSyncExternalStore } from 'react';
import * as API from '../api';
import type { Service, User, Workday, MySupply } from '../types';
import { createEngine, Engine, NewOp, SendResult } from './engine';
import { applyOps, applySupplyUse, computeWorkday, Op } from './overlay';
import { toRequest } from './requests';

const SYNC_EVERY_MS = 20_000;
const PREFETCH_EVERY_MS = 5 * 60_000;
const PREFETCH_DAYS_BACK = 1;
const PREFETCH_DAYS_AHEAD = 7;

let engine: Engine | null = null;
let uid = 0;
let me: User | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let unsubs: (() => void)[] = [];
let lastPrefetch = 0;
let dataVersion = 0;

// ---------- estado observável (banner, telas) ----------
export interface SyncView { pending: number; failed: number; syncing: boolean; up: boolean; lastSyncedAt: number; dataVersion: number }
let view: SyncView = { pending: 0, failed: 0, syncing: false, up: true, lastSyncedAt: 0, dataVersion: 0 };
const listeners = new Set<() => void>();
const refreshView = () => {
  const s = engine?.state();
  view = { pending: s?.pending ?? 0, failed: s?.failed ?? 0, syncing: s?.syncing ?? false, up: API.isUp(), lastSyncedAt: s?.lastSyncedAt ?? 0, dataVersion };
  listeners.forEach((l) => l());
};
const bumpData = () => { dataVersion += 1; refreshView(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useSync = (): SyncView => useSyncExternalStore(subscribe, () => view);

// ---------- armazenamento local ----------
const ck = (path: string) => `pm4:c:${uid}:${path}`;
const setCache = (path: string, data: unknown) => AsyncStorage.setItem(ck(path), JSON.stringify(data)).catch(() => {});
const getCache = async <T,>(path: string): Promise<T | null> => {
  try { const r = await AsyncStorage.getItem(ck(path)); return r ? (JSON.parse(r) as T) : null; } catch { return null; }
};

export async function savePhoto(base64: string): Promise<string> {
  const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  await AsyncStorage.setItem(`pm4:p:${uid}:${key}`, base64);
  return key;
}
export const loadPhoto = (key: string) => AsyncStorage.getItem(`pm4:p:${uid}:${key}`);
const dropPhoto = (key: string) => AsyncStorage.removeItem(`pm4:p:${uid}:${key}`).catch(() => {});

// ---------- envio ----------
const hdr = (op: Op) => ({ 'X-Op-Id': op.id });
async function send(op: Op): Promise<SendResult> {
  try {
    let photo: string | undefined;
    if (op.type === 'photo') {
      photo = (await loadPhoto(op.photoKey)) ?? undefined;
      if (!photo) return { kind: 'rejected', message: 'Foto não encontrada no aparelho' };
    }
    const r = toRequest(op, photo);
    await API.api(r.method, r.path, r.body, r.timeoutMs, hdr(op));
    return { kind: 'ok' };
  } catch (e) {
    if (e instanceof API.NetworkError) return { kind: 'network' };
    if (e instanceof API.ApiError) {
      // 401 (sessão), 408/429 e 5xx são temporários; as demais 4xx são recusas definitivas do servidor
      return e.status === 401 || e.status === 408 || e.status === 429 || e.status >= 500 ? { kind: 'retry', message: e.message } : { kind: 'rejected', message: e.message };
    }
    return { kind: 'retry', message: String((e as Error).message) };
  }
}

export async function syncNow() {
  if (!engine) return;
  const r = await engine.flush();
  if (r.sent || r.rejected) { bumpData(); }
  if (r.sent) await prefetch(true);
  refreshView();
}

// Verifica se o servidor responde; se sim, envia o que estiver pendente.
export async function probe() {
  try { await API.api('GET', '/health', undefined, 5000); } catch { /* marcado como offline pelo api() */ }
  refreshView();
  if (API.isUp()) await syncNow();
}

// ---------- leitura com cache ----------
export async function cachedGet<T>(path: string): Promise<{ data: T; offline: boolean }> {
  if (uid && API.isUp()) {
    try {
      const data = await API.api<T>('GET', path, undefined, 8000);
      void setCache(path, data);
      return { data, offline: false };
    } catch (e) { if (!(e instanceof API.NetworkError)) throw e; }
  } else if (!uid) {
    return { data: await API.api<T>('GET', path), offline: false }; // administrador: sem modo offline
  }
  const cached = await getCache<T>(path);
  if (cached !== null) return { data: cached, offline: true };
  throw new API.NetworkError('Sem conexão e sem dados salvos para esta tela.');
}

const ops = () => engine?.list() ?? [];

export async function getDay(date: string): Promise<{ services: Service[]; workday: Workday | null; offline: boolean }> {
  const r = await cachedGet<Service[]>(`/services?date=${date}`);
  if (uid && !r.offline) for (const s of r.data) void setCache(`/services/${s.id}`, s);
  const services = r.data.map((s) => applyOps(s, ops()));
  let base: Workday | null = null;
  try { base = (await cachedGet<Workday[]>(`/workdays?date=${date}`)).data[0] || null; } catch { /* sem base: calcula só com o local */ }
  const wd = me ? computeWorkday(date, services, base, ops(), { id: me.id, name: me.name }) : base;
  return { services, workday: wd as Workday | null, offline: r.offline };
}

export async function getService(id: number): Promise<{ service: Service; offline: boolean }> {
  const r = await cachedGet<Service>(`/services/${id}`);
  return { service: applyOps(r.data, ops()), offline: r.offline };
}

export async function getMySupplies(): Promise<{ supplies: MySupply[]; offline: boolean }> {
  const r = await cachedGet<MySupply[]>('/supplies');
  return { supplies: applySupplyUse(r.data, ops()), offline: r.offline };
}

// Pré-carrega agenda dos próximos dias, detalhes e insumos para o app funcionar sem sinal.
export async function prefetch(force = false) {
  if (!uid || !API.isUp()) return;
  if (!force && Date.now() - lastPrefetch < 60_000) return;
  lastPrefetch = Date.now();
  try {
    for (let i = -PREFETCH_DAYS_BACK; i <= PREFETCH_DAYS_AHEAD; i++) {
      const d = API.addDays(API.todayStr(), i);
      const list = await API.api<Service[]>('GET', `/services?date=${d}`, undefined, 10000);
      await setCache(`/services?date=${d}`, list);
      for (const s of list) await setCache(`/services/${s.id}`, s);
    }
    await setCache('/supplies', await API.api('GET', '/supplies', undefined, 10000));
    const today = API.todayStr();
    await setCache(`/workdays?date=${today}`, await API.api('GET', `/workdays?date=${today}`, undefined, 10000));
    await prune();
    bumpData();
  } catch { /* sem conexão: tenta de novo no próximo ciclo */ }
}

// Remove do cache dias antigos (mantém o armazenamento pequeno)
async function prune() {
  try {
    const cutoff = API.addDays(API.todayStr(), -14);
    const stale = (await AsyncStorage.getAllKeys()).filter((k) => {
      const m = k.startsWith(`pm4:c:${uid}:`) && k.match(/date=(\d{4}-\d{2}-\d{2})/);
      return m && m[1] < cutoff;
    });
    if (stale.length) await AsyncStorage.removeMany(stale);
  } catch { /* ignore */ }
}

// ---------- operações (sempre gravam no aparelho primeiro) ----------
export async function enqueue(op: NewOp) {
  if (!engine) throw new Error('offline engine not started');
  const full = await engine.enqueue(op);
  bumpData();
  void syncNow(); // tenta enviar já; se estiver sem sinal, fica na fila
  return full;
}
export const pendingOps = () => ops();
export async function discard(id: string) { await engine?.discard(id); bumpData(); }
export async function retry(id: string) { await engine?.retry(id); bumpData(); void syncNow(); }

// ---------- ciclo de vida ----------
export async function startOffline(user: User) {
  stopListeners();
  me = user; uid = user.id;
  engine = createEngine({ storage: AsyncStorage, key: `pm4:q:${uid}`, send, onSent: async (op) => { if (op.type === 'photo') await dropPhoto(op.photoKey); } });
  engine.subscribe(refreshView);
  await engine.load();
  API.setReachHandler(() => refreshView());
  refreshView();
  unsubs.push(NetInfo.addEventListener((s) => { if (s.isConnected) void probe(); else refreshView(); }));
  const appSub = AppState.addEventListener('change', (st) => { if (st === 'active') { void probe(); void prefetch(); } });
  unsubs.push(() => appSub.remove());
  timer = setInterval(() => {
    void (async () => {
      if (!API.isUp() || (engine?.state().pending ?? 0) > 0) await probe();
      if (API.isUp() && Date.now() - lastPrefetch > PREFETCH_EVERY_MS) await prefetch(true);
    })();
  }, SYNC_EVERY_MS);
  void probe().then(() => prefetch(true));
}

function stopListeners() {
  if (timer) clearInterval(timer);
  timer = null;
  unsubs.forEach((u) => u());
  unsubs = [];
}

// Encerra a sessão local. clearData=true apaga fila e cache (só use depois de avisar o usuário).
export async function stopOffline(clearData: boolean) {
  stopListeners();
  if (clearData && uid) {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(`pm4:c:${uid}:`) || k.startsWith(`pm4:p:${uid}:`) || k === `pm4:q:${uid}`);
    if (keys.length) await AsyncStorage.removeMany(keys);
  }
  engine = null; me = null; uid = 0; lastPrefetch = 0;
  refreshView();
}
export const isEmployeeOffline = () => !!engine;
