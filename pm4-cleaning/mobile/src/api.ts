import * as SecureStore from 'expo-secure-store';
import type { User } from './types';
import { getLang, locale, t, Lang, detectLang, setCurrentLang } from './i18n';

const K_TOKEN = 'pm4_token';
const K_URL = 'pm4_server_url';
const K_LANG = 'pm4_lang';
const K_USER = 'pm4_user';

let serverUrl = '';
let token = '';
let onUnauthorized: () => void = () => {};

// Erros distintos para o modo offline: sem conexão com o servidor × servidor respondeu com erro
export class NetworkError extends Error {}
export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }

// Alcançabilidade do servidor (o que importa é falar com o NOSSO servidor, não ter internet em geral)
let up = true;
let onReach: (up: boolean) => void = () => {};
export const isUp = () => up;
export const setReachHandler = (fn: (up: boolean) => void) => { onReach = fn; };
const markReach = (v: boolean) => { if (up !== v) { up = v; onReach(v); } };

export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };
export const normalizeUrl = (u: string) => {
  let v = u.trim().replace(/\/+$/, '');
  if (v && !/^https?:\/\//i.test(v)) v = 'http://' + v;
  return v;
};

export async function loadLang(): Promise<Lang> {
  const saved = (await SecureStore.getItemAsync(K_LANG)) as Lang | null;
  const l = saved === 'pt' || saved === 'en' ? saved : detectLang();
  setCurrentLang(l);
  return l;
}
export async function saveLang(l: Lang) { setCurrentLang(l); await SecureStore.setItemAsync(K_LANG, l); }

export async function loadSession(): Promise<{ url: string; user: User | null }> {
  serverUrl = (await SecureStore.getItemAsync(K_URL)) || '';
  token = (await SecureStore.getItemAsync(K_TOKEN)) || '';
  if (!serverUrl || !token) return { url: serverUrl, user: null };
  try {
    const u = await api<User>('GET', '/me', undefined, 8000);
    await SecureStore.setItemAsync(K_USER, JSON.stringify(u));
    return { url: serverUrl, user: u };
  } catch (e) {
    // Sem conexão ao abrir o app: continua com o usuário salvo (só uma resposta 401 derruba a sessão)
    if (e instanceof NetworkError) {
      try { return { url: serverUrl, user: JSON.parse((await SecureStore.getItemAsync(K_USER)) || 'null') as User | null }; } catch { /* sem cache */ }
    }
    return { url: serverUrl, user: null };
  }
}

export async function login(url: string, username: string, password: string): Promise<User> {
  serverUrl = normalizeUrl(url);
  const r = await api<{ token: string; user: User }>('POST', '/auth/login', { username, password });
  token = r.token;
  await SecureStore.setItemAsync(K_URL, serverUrl);
  await SecureStore.setItemAsync(K_TOKEN, token);
  await SecureStore.setItemAsync(K_USER, JSON.stringify(r.user));
  return r.user;
}

export async function logout() {
  token = '';
  await SecureStore.deleteItemAsync(K_TOKEN);
  await SecureStore.deleteItemAsync(K_USER);
}

export async function api<T>(method: string, path: string, body?: unknown, timeoutMs = 20000, extraHeaders?: Record<string, string>): Promise<T> {
  if (!serverUrl) throw new Error(t('Informe o endereço do servidor'));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(serverUrl + '/api' + path, {
      method, signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'X-Lang': getLang(), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    markReach(false);
    throw new NetworkError(t('Não foi possível conectar ao servidor. Verifique o endereço e a rede Wi‑Fi.'));
  } finally { clearTimeout(timer); }
  markReach(true);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onUnauthorized();
  if (!res.ok) throw new ApiError((data as { error?: string }).error || `Erro ${res.status}`, res.status);
  return data as T;
}

// Foto protegida: o <Image> envia o token no cabeçalho
export const photoSource = (id: number) => ({ uri: `${serverUrl}/api/photos/${id}`, headers: { Authorization: 'Bearer ' + token } });

export const todayStr = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const monthStart = () => todayStr().slice(0, 8) + '01';
export const addDays = (date: string, n: number) => {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const dateLabel = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString(locale(), { weekday: 'long', day: '2-digit', month: 'long' });
export const money = (v: number) => (v || 0).toLocaleString(locale(), { style: 'currency', currency: getLang() === 'en' ? 'USD' : 'BRL' });
export const fmtN = (v: number) => (v || 0).toLocaleString(locale(), { maximumFractionDigits: 2 });
export const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '—');
export const dur = (m: number | null | undefined) => (m == null ? '—' : `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`);
