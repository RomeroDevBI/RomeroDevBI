import React, { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Location from 'expo-location';
import * as API from '../api';
import { useAuth, RootStack } from '../App';
import type { MySupply, Service } from '../types';
import { C } from '../theme';
import { Btn, Card, ErrorText, Loading, StatusTag, s } from '../ui';

async function getCoords(): Promise<{ lat?: number; lng?: number }> {
  try {
    const p = await Location.requestForegroundPermissionsAsync();
    if (p.status !== 'granted') return {};
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch { return {}; }
}

const confirm = (title: string, msg: string) =>
  new Promise<boolean>((res) => Alert.alert(title, msg, [{ text: 'Cancelar', style: 'cancel', onPress: () => res(false) }, { text: 'Confirmar', onPress: () => res(true) }]));

export default function ServiceDetail({ route, navigation }: NativeStackScreenProps<RootStack, 'ServiceDetail'>) {
  const { user } = useAuth();
  const [svc, setSvc] = useState<Service | null>(null);
  const [stock, setStock] = useState<MySupply[]>([]);
  const [used, setUsed] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const isMine = user.role === 'employee';

  const load = useCallback(async () => {
    try {
      setSvc(await API.api<Service>('GET', `/services/${route.params.id}`));
      if (isMine) setStock(await API.api<MySupply[]>('GET', '/supplies'));
    } catch (e) { setErr((e as Error).message); }
  }, [route.params.id, isMine]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!svc) return err ? <ErrorText text={err} /> : <Loading />;

  const checkin = async () => {
    if (!(await confirm('Check-in', `Iniciar o serviço em ${svc.client_name}?`))) return;
    setBusy(true); setErr('');
    try { setSvc(await API.api<Service>('POST', `/services/${svc.id}/checkin`, await getCoords())); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const checkout = async () => {
    const supplies = Object.entries(used)
      .map(([id, v]) => ({ supply_id: Number(id), qty: Number(v.replace(',', '.')) }))
      .filter((x) => x.qty > 0);
    if (supplies.some((x) => !Number.isFinite(x.qty))) { setErr('Quantidade de insumo inválida'); return; }
    if (!(await confirm('Check-out', 'Finalizar o serviço e registrar os insumos usados?'))) return;
    setBusy(true); setErr('');
    try {
      setSvc(await API.api<Service>('POST', `/services/${svc.id}/checkout`, { ...(await getCoords()), supplies, notes }));
      setUsed({}); setNotes('');
      Alert.alert('Serviço concluído', 'Check-out registrado com sucesso.', [{ text: 'OK', onPress: () => navigation.goBack() }]);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 14 }} keyboardShouldPersistTaps="handled">
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 20, fontWeight: '800', color: C.navy }}>{svc.client_name}</Text>
            <StatusTag status={svc.status} />
          </View>
          <Text style={[s.mut, { marginTop: 4 }]}>{API.dateLabel(svc.date)} · {svc.start_time}{svc.end_time ? ` – ${svc.end_time}` : ''}</Text>
          <Text style={{ marginTop: 8, color: C.txt }}>{svc.type}</Text>
          {user.role === 'admin' && <Text style={s.mut}>{svc.employee_name} · {API.money(svc.price)}</Text>}
          <Text style={[s.h]}>Endereço</Text>
          <Text style={{ color: C.blue, fontSize: 16 }} onPress={() => Linking.openURL('http://maps.apple.com/?q=' + encodeURIComponent(svc.client_address))}>{svc.client_address}</Text>
          {svc.client_phone ? <Text style={{ color: C.blue, marginTop: 6 }} onPress={() => Linking.openURL('tel:' + svc.client_phone)}>📞 {svc.client_phone}</Text> : null}
          {svc.client_notes ? <><Text style={s.h}>Obs. do cliente</Text><Text>{svc.client_notes}</Text></> : null}
          {svc.notes ? <><Text style={s.h}>Obs. do serviço</Text><Text>{svc.notes}</Text></> : null}
        </Card>

        {(svc.checkin_at || svc.checkout_at) && (
          <Card>
            <Text style={s.title}>Registro</Text>
            <Text style={{ marginTop: 6 }}>Check-in: {API.hhmm(svc.checkin_at)}</Text>
            <Text>Check-out: {API.hhmm(svc.checkout_at)}</Text>
            {svc.checkout_notes ? <Text style={[s.mut, { marginTop: 4 }]}>“{svc.checkout_notes}”</Text> : null}
            {svc.consumption.length > 0 && <>
              <Text style={s.h}>Insumos utilizados</Text>
              {svc.consumption.map((c) => <Text key={c.supply_id}>• {c.name}: {API.fmtN(c.qty)} {c.unit}</Text>)}
            </>}
          </Card>
        )}

        {isMine && svc.status === 'em_andamento' && (
          <Card>
            <Text style={s.title}>Insumos utilizados</Text>
            {stock.length === 0 && <Text style={[s.mut, { marginTop: 6 }]}>Nenhum insumo cadastrado.</Text>}
            {stock.map((m) => (
              <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '600' }}>{m.name}</Text>
                  <Text style={s.mut}>Em mãos: {API.fmtN(m.qty)} {m.unit}</Text>
                </View>
                <TextInput style={[s.input, { width: 90, textAlign: 'right' }]} keyboardType="decimal-pad" placeholder="0"
                  value={used[m.id] || ''} onChangeText={(v) => setUsed({ ...used, [m.id]: v })} />
                <Text style={{ width: 30, marginLeft: 6 }}>{m.unit}</Text>
              </View>
            ))}
            <Text style={s.h}>Observações do serviço</Text>
            <TextInput style={[s.input, { minHeight: 70 }]} multiline value={notes} onChangeText={setNotes} placeholder="Algo a registrar? (opcional)" />
          </Card>
        )}

        <ErrorText text={err} />
        {isMine && svc.status === 'agendado' && <Btn title="Fazer check-in" onPress={checkin} loading={busy} />}
        {isMine && svc.status === 'em_andamento' && <Btn title="Fazer check-out" onPress={checkout} loading={busy} kind="blue" />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
