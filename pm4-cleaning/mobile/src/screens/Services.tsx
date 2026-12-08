import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as API from '../api';
import { useAuth, RootStack } from '../App';
import type { Service, User } from '../types';
import { C } from '../theme';
import { Card, Chip, Empty, ErrorText, Loading, StatusTag, s } from '../ui';

export default function Services() {
  const { user } = useAuth();
  const nav = useNavigation<NativeStackNavigationProp<RootStack>>();
  const [date, setDate] = useState(API.todayStr());
  const [emp, setEmp] = useState<number | null>(null);
  const [emps, setEmps] = useState<User[]>([]);
  const [list, setList] = useState<Service[] | null>(null);
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const admin = user.role === 'admin';

  const load = useCallback(async () => {
    setErr('');
    try {
      if (admin && !emps.length) setEmps((await API.api<User[]>('GET', '/users')).filter((u) => u.role === 'employee' && u.active));
      setList(await API.api<Service[]>('GET', `/services?date=${date}${admin && emp ? '&employee_id=' + emp : ''}`));
    } catch (e) { setErr((e as Error).message); setList([]); }
  }, [date, emp, admin, emps.length]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const total = (list || []).filter((x) => x.status !== 'cancelado').reduce((a, x) => a + x.price, 0);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 }}>
        <Pressable onPress={() => { setList(null); setDate(API.addDays(date, -1)); }} hitSlop={12}><Text style={{ fontSize: 28, color: C.blue }}>‹</Text></Pressable>
        <Pressable onPress={() => { setList(null); setDate(API.todayStr()); }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.navy, textTransform: 'capitalize', textAlign: 'center' }}>{API.dateLabel(date)}</Text>
          {date !== API.todayStr() && <Text style={{ color: C.blue, textAlign: 'center', fontSize: 12 }}>Voltar para hoje</Text>}
        </Pressable>
        <Pressable onPress={() => { setList(null); setDate(API.addDays(date, 1)); }} hitSlop={12}><Text style={{ fontSize: 28, color: C.blue }}>›</Text></Pressable>
      </View>

      {admin && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, paddingHorizontal: 12, marginBottom: 8 }}>
          <Chip label="Todos" on={emp === null} onPress={() => { setList(null); setEmp(null); }} />
          {emps.map((e) => <Chip key={e.id} label={e.name} on={emp === e.id} onPress={() => { setList(null); setEmp(e.id); }} />)}
        </ScrollView>
      )}

      <ErrorText text={err} />
      {list === null ? <Loading /> : (
        <FlatList
          data={list} keyExtractor={(x) => String(x.id)} contentContainerStyle={{ padding: 12 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
          ListEmptyComponent={<Empty text="Nenhum serviço neste dia." />}
          ListHeaderComponent={list.length ? <Text style={[s.mut, { marginBottom: 8 }]}>{list.length} serviço(s){admin ? ` · ${API.money(total)} previstos` : ''}</Text> : undefined}
          renderItem={({ item }) => (
            <Pressable onPress={() => nav.navigate('ServiceDetail', { id: item.id })}>
              <Card>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: C.navy }}>{item.start_time}{item.end_time ? ` – ${item.end_time}` : ''}</Text>
                  <StatusTag status={item.status} />
                </View>
                <Text style={[s.title, { marginTop: 6 }]}>{item.client_name}</Text>
                <Text style={s.mut}>{item.client_address}</Text>
                <Text style={[s.mut, { marginTop: 4 }]}>{item.type}{admin ? ` · ${item.employee_name} · ${API.money(item.price)}` : ''}</Text>
              </Card>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}
