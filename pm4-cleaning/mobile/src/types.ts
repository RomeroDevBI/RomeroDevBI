export type Role = 'admin' | 'employee';
export interface User { id: number; name: string; username: string; role: Role; phone?: string | null; active: boolean }
export interface Consumption { supply_id: number; name: string; unit: string; qty: number }
export interface Service {
  id: number; client_id: number; employee_id: number; date: string; start_time: string; end_time: string | null;
  type: string; price: number; status: 'agendado' | 'em_andamento' | 'concluido' | 'cancelado'; notes: string | null;
  checkin_at: string | null; checkout_at: string | null; checkout_notes: string | null;
  client_name: string; client_address: string; client_phone: string | null; client_notes: string | null;
  employee_name: string; consumption: Consumption[];
}
export interface MySupply { id: number; name: string; unit: string; qty: number }
export interface StockOverview {
  supplies: { id: number; name: string; unit: string; min_qty: number; central_qty: number; low: boolean }[];
  employees: { id: number; name: string; items: { supply_id: number; qty: number; consumed: number }[] }[];
}
export interface Summary {
  from: string; to: string;
  totals: { total: number; agendado: number; em_andamento: number; concluido: number; cancelado: number; receita: number; a_receber: number };
  byEmployee: { id: number; name: string; total: number; concluido: number; receita: number; horas: number }[];
  lowStock: { id: number; name: string; unit: string; min_qty: number; central_qty: number }[];
}
