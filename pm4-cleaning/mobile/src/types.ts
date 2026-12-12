export type Role = 'admin' | 'employee';
export interface User { id: number; name: string; username: string; role: Role; phone?: string | null; active: boolean }
export interface Consumption { supply_id: number; name: string; unit: string; qty: number }
export type PhotoKind = 'before' | 'after' | 'incident';
export interface Photo { id: number; kind: PhotoKind; note: string | null; created_at: string; local_key?: string; pending?: boolean }
export interface NoteEntry { id: number; text: string; created_at: string; author: string; pending?: boolean }
export interface Service {
  id: number; client_id: number; employee_id: number; date: string; start_time: string; end_time: string | null;
  type: string; price: number; status: 'agendado' | 'em_andamento' | 'concluido' | 'cancelado'; notes: string | null;
  checkin_at: string | null; checkout_at: string | null; checkout_notes: string | null; duration_min: number | null;
  client_name: string; client_address: string; client_phone: string | null; client_notes: string | null;
  employee_name: string; consumption: Consumption[]; photos: Photo[]; notes_log: NoteEntry[]; has_pending?: boolean;
}
export interface MySupply { id: number; name: string; unit: string; qty: number }
export interface StockOverview {
  supplies: { id: number; name: string; unit: string; min_qty: number; central_qty: number; low: boolean; last_price: number | null }[];
  employees: { id: number; name: string; items: { supply_id: number; qty: number; consumed: number }[] }[];
}
export interface Workday {
  employee_id: number; employee_name: string; date: string; first_in: string | null; last_out: string | null; houses: number; ongoing: boolean;
  lunch_start: string | null; lunch_end: string | null; span_min: number | null; lunch_min: number | null; net_min: number | null;
}
export interface HouseTimes {
  clients: { client_id: number; client_name: string; count: number; avg_min: number; by_employee: { employee_id: number; employee_name: string; count: number; avg_min: number }[] }[];
  employees: { employee_id: number; employee_name: string; count: number; avg_min: number; vs_house_pct: number | null }[];
}
export interface Summary {
  from: string; to: string;
  totals: { total: number; agendado: number; em_andamento: number; concluido: number; cancelado: number; receita: number; a_receber: number; compras: number };
  byEmployee: { id: number; name: string; total: number; concluido: number; receita: number; horas: number }[];
  lowStock: { id: number; name: string; unit: string; min_qty: number; central_qty: number }[];
  incidents: { id: number; note: string; date: string; client_name: string; employee_name: string }[];
}
