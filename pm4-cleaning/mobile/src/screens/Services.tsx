import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as API from '../api';
import { useAuth, RootStack } from '../App';
import { t } from '../i18n';
import type { Service, User, Workday } from '../types';
import { C } from '../theme';
import { Btn, Card, Chip, Empty, ErrorText, Loading, StatusTag, s } from '../ui';
import { SyncBanner } from '../ui_sync';
import { enqueue, getDay, useSync } from '../offline/store';

// Cartão do funcionário: jornada do dia (início da 1ª casa → fim da última) e almoço
function WorkdayCard({ date, wd, onChange }: { date: string; wd: Workday | null; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const isToday = date === API.todayStr();
  const act = async (type: 'lunch_start' | 'lunch_end') => {
    setBusy(true); setErr('');
    try { await enqueue({ type, date }); onChange(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const lunchStarted = !!wd?.lunch_start, lunchEnded = !!wd?.lunch_end;
  return (
    <Card style={{ marginHorizontal: 12, marginBottom: 4 }}>
      <Text style={s.h}>{t('Jornada de hoje')}</Text>
      {wd?.first_in ? (
        <>
          <Text style={{ fontSize: 22, fontWeight: '800', color: C.navy }}>{API.dur(wd.net_min)} <Text style={{ fontSize: 13, color: C.mut, fontWeight: '400' }}>{t('Líquido')} ({t('descontando o almoço')})</Text></Text>
          <Text style={s.mut}>{t('Início')} {API.hhmm(wd.first_in)} · {t('Fim')} {wd.ongoing ? t('em curso') : API.hhmm(wd.last_out)} · {wd.houses} {t('casas')}</Text>
        </>
      ) : <Text style={s.mut}>{t('Sem casas iniciadas ainda')}</Text>}
      {lunchStarted && lunchEnded && <Text style={{ marginTop: 6 }}>🍽 {t('Almoço registrado')}: {API.hhmm(wd!.lunch_start)} – {API.hhmm(wd!.lunch_end)} ({API.dur(wd!.lunch_min)})</Text>}
      {lunchStarted && !lunchEnded && <Text style={{ marginTop: 6 }}>🍽 {t('Almoço iniciado às')} {API.hhmm(wd!.lunch_start)}</Text>}
      {isToday && !lunchStarted && <Btn title={t('Iniciar almoço')} kind="ghost" onPress={() => act('lunch_start')} loading={busy} />}
      {isToday && lunchStarted && !lunchEnded && <Btn title={t('Finalizar almoço')} kind="blue" onPress={() => act('lunch_end')} loading={busy} />}
      <ErrorText text={err} />
    </Card>
  );
}

export default function Services() {
  const { user } = useAuth();
  const nav = useNavigation<NativeStackNavigationProp<RootStack>>();
  const [date, setDate] = useState(API.todayStr());
  const [emp, setEmp] = useState<number | null>(null);
  const [emps, setEmps] = useState<User[]>([]);
  const [list, setList] = useState<Service[] | null>(null);
  const [wd, setWd] = useState<Workday | null>(null);
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const sync = useSync();
  const admin = user.role === 'admin';

  const load = useCallback(async () => {
    setErr('');
    try {
      if (admin && !emps.length) setEmps((await API.api<User[]>('GET', '/users')).filter((u) => u.role === 'employee' && u.active));
      if (admin) {
        setList(await API.api<Service[]>('GET', `/services?date=${date}${emp ? '&employee_id=' + emp : ''}`));
      } else {
        // Funcionário: lê do servidor (ou do cache, sem sinal) e aplica o que ainda não foi enviado
        const r = await getDay(date);
        setList(r.services); setWd(r.workday); setOffline(r.offline);
      }
    } catch (e) { setErr((e as Error).message); setList([]); }
  }, [date, emp, admin, emps.length, sync.dataVersion]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const total = (list || []).filter((x) => x.status !== 'cancelado').reduce((a, x) => a + x.price, 0);
  const go = (d: string) => { setList(null); setWd(null); setDate(d); };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {!admin && <SyncBanner />}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 }}>
        <Pressable onPress={() => go(API.addDays(date, -1))} hitSlop={12}><Text style={{ fontSize: 28, color: C.blue }}>‹</Text></Pressable>
        <Pressable onPress={() => go(API.todayStr())}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.navy, textTransform: 'capitalize', textAlign: 'center' }}>{API.dateLabel(date)}</Text>
          {date !== API.todayStr() && <Text style={{ color: C.blue, textAlign: 'center', fontSize: 12 }}>{t('Voltar para hoje')}</Text>}
        </Pressable>
        <Pressable onPress={() => go(API.addDays(date, 1))} hitSlop={12}><Text style={{ fontSize: 28, color: C.blue }}>›</Text></Pressable>
      </View>

      {admin && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, paddingHorizontal: 12, marginBottom: 8 }}>
          <Chip label={t('Todos')} on={emp === null} onPress={() => { setList(null); setEmp(null); }} />
          {emps.map((e) => <Chip key={e.id} label={e.name} on={emp === e.id} onPress={() => { setList(null); setEmp(e.id); }} />)}
        </ScrollView>
      )}
      {!admin && list !== null && <WorkdayCard date={date} wd={wd} onChange={load} />}

      {offline && <Text style={[s.mut, { textAlign: 'center', fontSize: 12 }]}>{t('Dados salvos no aparelho (sem conexão)')}</Text>}
      <ErrorText text={err} />
      {list === null ? <Loading /> : (
        <FlatList
          data={list} keyExtractor={(x) => String(x.id)} contentContainerStyle={{ padding: 12 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
          ListEmptyComponent={<Empty text={t('Nenhum serviço neste dia.')} />}
          ListHeaderComponent={list.length ? <Text style={[s.mut, { marginBottom: 8 }]}>{list.length} {t('serviço(s)')}{admin ? ` · ${API.money(total)} ${t('previstos')}` : ''}</Text> : undefined}
          renderItem={({ item }) => (
            <Pressable onPress={() => nav.navigate('ServiceDetail', { id: item.id })}>
              <Card>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: C.navy }}>{item.start_time}{item.end_time ? ` – ${item.end_time}` : ''}</Text>
                  <StatusTag status={item.status} />
                </View>
                <Text style={[s.title, { marginTop: 6 }]}>{item.client_name}</Text>
                <Text style={s.mut}>{item.client_address}</Text>
                <Text style={[s.mut, { marginTop: 4 }]}>{item.type}{admin ? ` · ${item.employee_name} · ${API.money(item.price)}` : ''}{item.duration_min != null ? ` · ⏱ ${API.dur(item.duration_min)}` : ''}</Text>
                {item.photos.some((p) => p.kind === 'incident') && <Text style={{ color: C.red, fontWeight: '700', marginTop: 4 }}>⚠ {t('Incidente')}</Text>}
                {item.has_pending && <Text style={{ color: '#8a6500', fontWeight: '600', marginTop: 4 }}>⏳ {t('Aguardando envio ao servidor')}</Text>}
              </Card>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}
