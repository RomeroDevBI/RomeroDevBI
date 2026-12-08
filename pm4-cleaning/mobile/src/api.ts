import * as SecureStore from 'expo-secure-store';
import type { User } from './types';

const K_TOKEN = 'pm4_token';
const K_URL = 'pm4_server_url';

let serverUrl = '';
let token = '';
let onUnauthorized: () => void = () => {};

export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };
export const normalizeUrl = (u: string) => {
  let v = u.trim().replace(/\/+$/, '');
  if (v && !/^https?:\/\//i.test(v)) v = 'http://' + v;
  return v;
};

export async function loadSession(): Promise<{ url: string; user: User | null }> {
  serverUrl = (await SecureStore.getItemAsync(K_URL)) || '';
  token = (await SecureStore.getItemAsync(K_TOKEN)) || '';
  if (!serverUrl || !token) return { url: serverUrl, user: null };
  try { return { url: serverUrl, user: await api<User>('GET', '/me') }; } catch { return { url: serverUrl, user: null }; }
}

export async function login(url: string, username: string, password: string): Promise<User> {
  serverUrl = normalizeUrl(url);
  const r = await api<{ token: string; user: User }>('POST', '/auth/login', { username, password });
  token = r.token;
  await SecureStore.setItemAsync(K_URL, serverUrl);
  await SecureStore.setItemAsync(K_TOKEN, token);
  return r.user;
}

export async function logout() {
  token = '';
  await SecureStore.deleteItemAsync(K_TOKEN);
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!serverUrl) throw new Error('Informe o endereço do servidor');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(serverUrl + '/api' + path, {
      method, signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Não foi possível conectar ao servidor. Verifique o endereço e a rede Wi‑Fi.');
  } finally { clearTimeout(timer); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onUnauthorized();
  if (!res.ok) throw new Error((data as { error?: string }).error || `Erro ${res.status}`);
  return data as T;
}

export const todayStr = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const addDays = (date: string, n: number) => {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const dateLabel = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
export const money = (v: number) => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const fmtN = (v: number) => (v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
export const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—');
