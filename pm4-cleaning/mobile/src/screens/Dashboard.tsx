import React, { useCallback, useState } from 'react';
import { Image, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as API from '../api';
import { t } from '../i18n';
import type { HouseTimes, Summary, Workday } from '../types';
import { C } from '../theme';
import { Card, ErrorText, Loading, s } from '../ui';

const Kpi = ({ label, value }: { label: string; value: string }) => (
  <Card style={{ flex: 1, marginHorizontal: 4 }}><Text style={s.mut}>{label}</Text><Text style={{ fontSize: 18, fontWeight: '800', color: C.navy }}>{value}</Text></Card>
);

export default function Dashboard() {
  const [sum, setSum] = useState<Summary | null>(null);
  const [wd, setWd] = useState<Workday[]>([]);
  const [ht, setHt] = useState<HouseTimes | null>(null);
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    const from = API.monthStart(), to = API.todayStr();
    try {
      const [a, b, c] = await Promise.all([
        API.api<Summary>('GET', `/reports/summary?from=${from}&to=${to}`),
        API.api<Workday[]>('GET', `/workdays?date=${to}`),
        API.api<HouseTimes>('GET', `/reports/house-times?from=${from}&to=${to}`),
      ]);
      setSum(a); setWd(b); setHt(c);
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 12, paddingBottom: 30 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <ErrorText text={err} />
      {!sum || !ht ? <Loading /> : <>
        <Text style={s.h}>{t('Mês atual')}</Text>
        <View style={{ flexDirection: 'row', marginHorizontal: -4 }}>
          <Kpi label={t('Receita')} value={API.money(sum.totals.receita)} />
          <Kpi label={t('A receber')} value={API.money(sum.totals.a_receber)} />
          <Kpi label={t('Compras')} value={API.money(sum.totals.compras)} />
        </View>
        <View style={{ flexDirection: 'row', marginHorizontal: -4 }}>
          <Kpi label={t('Concluídos')} value={String(sum.totals.concluido)} />
          <Kpi label={t('Agendados')} value={String(sum.totals.agendado)} />
          <Kpi label={t('Cancelados')} value={String(sum.totals.cancelado)} />
        </View>

        <Text style={s.h}>{t('Jornada dos funcionários (hoje)')}</Text>
        {wd.length === 0 ? <Text style={s.mut}>{t('Ninguém iniciou o dia ainda.')}</Text> : wd.map((w) => (
          <Card key={w.employee_id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.title}>{w.employee_name}</Text>
              <Text style={{ fontWeight: '800', color: C.navy }}>{API.dur(w.net_min)}</Text>
            </View>
            <Text style={s.mut}>{API.hhmm(w.first_in)} → {w.ongoing ? t('em curso') : API.hhmm(w.last_out)} · {w.houses} {t('casas')}{w.lunch_start ? ` · 🍽 ${API.dur(w.lunch_min)}` : ''}</Text>
          </Card>
        ))}

        <Text style={s.h}>{t('Tempo por casa')}</Text>
        <Text style={[s.mut, { marginBottom: 6 }]}>{t('Quem fez e quanto tempo levou (média)')}</Text>
        {ht.clients.length === 0 ? <Text style={s.mut}>{t('Sem execuções com check-in e check-out no mês.')}</Text> : ht.clients.map((c) => (
          <Card key={c.client_id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.title}>{c.client_name}</Text>
              <Text style={{ fontWeight: '800', color: C.navy }}>{API.dur(c.avg_min)}</Text>
            </View>
            {c.by_employee.map((e, i) => (
              <View key={e.employee_id} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                <Text>{i === 0 && c.by_employee.length > 1 ? '🏆 ' : ''}{e.employee_name} <Text style={s.mut}>({e.count}×)</Text></Text>
                <Text>{API.dur(e.avg_min)}</Text>
              </View>
            ))}
          </Card>
        ))}

        <Text style={s.h}>{t('Comparação por funcionário')}</Text>
        {ht.employees.map((e) => (
          <Card key={e.employee_id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.title}>{e.employee_name}</Text>
              <Text style={{ fontWeight: '700' }}>{API.dur(e.avg_min)} <Text style={s.mut}>({e.count} {t('casas')})</Text></Text>
            </View>
            {e.vs_house_pct != null && (
              <Text style={{ color: e.vs_house_pct <= 0 ? '#1d7a24' : C.red, fontWeight: '600', marginTop: 2 }}>
                {Math.abs(e.vs_house_pct)}% {e.vs_house_pct <= 0 ? t('mais rápido') : t('mais lento')} {t('que a média das casas')}
              </Text>
            )}
          </Card>
        ))}

        <Text style={s.h}>{t('Incidentes do mês')}</Text>
        {sum.incidents.length === 0 ? <Text style={s.mut}>{t('Nenhum incidente no mês.')}</Text> : sum.incidents.map((i) => (
          <Card key={i.id}>
            <View style={{ flexDirection: 'row' }}>
              <Image source={API.photoSource(i.id)} style={{ width: 72, height: 72, borderRadius: 8, backgroundColor: '#e8eef7', marginRight: 10 }} />
              <View style={{ flex: 1 }}>
                <Text style={s.title}>{i.client_name}</Text>
                <Text style={s.mut}>{i.date} · {i.employee_name}</Text>
                <Text numberOfLines={3}>{i.note}</Text>
              </View>
            </View>
          </Card>
        ))}

        {sum.lowStock.length > 0 && <>
          <Text style={s.h}>{t('Estoque baixo')}</Text>
          {sum.lowStock.map((x) => <Card key={x.id}><Text style={{ color: C.red, fontWeight: '700' }}>⚠️ {x.name}: {API.fmtN(x.central_qty)} {x.unit} ({t('mínimo')} {API.fmtN(x.min_qty)})</Text></Card>)}
        </>}
      </>}
    </ScrollView>
  );
}
