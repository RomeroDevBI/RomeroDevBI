import React, { useCallback, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import * as API from '../api';
import { useAuth, RootStack } from '../App';
import { t } from '../i18n';
import type { MySupply, PhotoKind, Service } from '../types';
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
  new Promise<boolean>((res) => Alert.alert(title, msg, [{ text: t('Cancelar'), style: 'cancel', onPress: () => res(false) }, { text: t('Confirmar'), onPress: () => res(true) }]));

// Abre câmera ou galeria e devolve a imagem em base64 (qualidade reduzida para subir rápido)
async function pickImage(): Promise<string | null> {
  const source = await new Promise<'camera' | 'library' | null>((res) =>
    Alert.alert(t('Adicionar foto'), undefined, [
      { text: t('Tirar foto'), onPress: () => res('camera') },
      { text: t('Escolher da galeria'), onPress: () => res('library') },
      { text: t('Cancelar'), style: 'cancel', onPress: () => res(null) },
    ], { onDismiss: () => res(null) }));
  if (!source) return null;
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.5, base64: true };
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { Alert.alert(t('Erro'), t('Permita o acesso à câmera nos Ajustes do iPhone.')); return null; }
    const r = await ImagePicker.launchCameraAsync(opts);
    return r.canceled ? null : r.assets[0].base64 ?? null;
  }
  const r = await ImagePicker.launchImageLibraryAsync(opts);
  return r.canceled ? null : r.assets[0].base64 ?? null;
}

const KINDS: PhotoKind[] = ['before', 'after'];
const KIND_LABEL = (k: PhotoKind) => ({ before: t('Antes'), after: t('Depois'), incident: t('Incidente') }[k]);

export default function ServiceDetail({ route, navigation }: NativeStackScreenProps<RootStack, 'ServiceDetail'>) {
  const { user } = useAuth();
  const [svc, setSvc] = useState<Service | null>(null);
  const [stock, setStock] = useState<MySupply[]>([]);
  const [used, setUsed] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState('');
  const [note, setNote] = useState('');
  const [incident, setIncident] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const isMine = user.role === 'employee';
  const open = svc && (svc.status === 'agendado' || svc.status === 'em_andamento');

  const load = useCallback(async () => {
    try {
      setSvc(await API.api<Service>('GET', `/services/${route.params.id}`));
      if (isMine) setStock(await API.api<MySupply[]>('GET', '/supplies'));
    } catch (e) { setErr((e as Error).message); }
  }, [route.params.id, isMine]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!svc) return err ? <ErrorText text={err} /> : <Loading />;

  const guard = async (fn: () => Promise<void>) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };

  const checkin = async () => {
    if (!(await confirm(t('Check-in'), `${t('Iniciar o serviço em')} ${svc.client_name}?`))) return;
    await guard(async () => setSvc(await API.api<Service>('POST', `/services/${svc.id}/checkin`, await getCoords())));
  };

  const checkout = async () => {
    const supplies = Object.entries(used).map(([id, v]) => ({ supply_id: Number(id), qty: Number(v.replace(',', '.')) })).filter((x) => x.qty > 0 || Number.isNaN(x.qty));
    if (supplies.some((x) => !Number.isFinite(x.qty))) { setErr(t('Quantidade de insumo inválida')); return; }
    if (!(await confirm(t('Check-out'), t('Finalizar o serviço e registrar os insumos usados?')))) return;
    await guard(async () => {
      setSvc(await API.api<Service>('POST', `/services/${svc.id}/checkout`, { ...(await getCoords()), supplies, notes }));
      setUsed({}); setNotes('');
      Alert.alert(t('Serviço concluído'), t('Check-out registrado com sucesso.'), [{ text: t('OK'), onPress: () => navigation.goBack() }]);
    });
  };

  const addPhoto = async (kind: PhotoKind, text?: string) => {
    if (kind === 'incident' && !text?.trim()) { setErr(t('Descreva o incidente primeiro.')); return; }
    const data = await pickImage();
    if (!data) return;
    setUploading(true); setErr('');
    try {
      await API.api('POST', `/services/${svc.id}/photos`, { kind, data, note: text }, 90000);
      if (kind === 'incident') { setIncident(''); Alert.alert(t('Incidente reportado')); }
      await load();
    } catch (e) { setErr((e as Error).message); } finally { setUploading(false); }
  };

  const delPhoto = (id: number) => Alert.alert(t('Excluir foto?'), undefined, [
    { text: t('Cancelar'), style: 'cancel' },
    { text: t('Excluir'), style: 'destructive', onPress: () => guard(async () => { await API.api('DELETE', `/photos/${id}`); await load(); }) },
  ]);

  const addNote = () => guard(async () => { await API.api('POST', `/services/${svc.id}/notes`, { text: note }); setNote(''); await load(); });

  const Photos = ({ kind }: { kind: PhotoKind }) => {
    const ph = svc.photos.filter((p) => p.kind === kind);
    return (
      <View style={{ marginTop: 8 }}>
        <Text style={{ fontWeight: '700', color: C.txt }}>{KIND_LABEL(kind)}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
          {ph.map((p) => (
            <Pressable key={p.id} onLongPress={() => delPhoto(p.id)} style={{ marginRight: 8 }}>
              <Image source={API.photoSource(p.id)} style={{ width: 96, height: 96, borderRadius: 10, backgroundColor: '#e8eef7' }} />
              {p.note ? <Text style={{ width: 96, fontSize: 11, color: C.mut }} numberOfLines={2}>{p.note}</Text> : null}
            </Pressable>
          ))}
          {kind !== 'incident' && svc.status !== 'cancelado' && (
            <Pressable onPress={() => addPhoto(kind)} style={{ width: 96, height: 96, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: C.blue, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 28, color: C.blue }}>📷</Text>
            </Pressable>
          )}
        </ScrollView>
        {ph.length === 0 && kind === 'incident' && <Text style={s.mut}>{t('Sem fotos')}</Text>}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 20, fontWeight: '800', color: C.navy, flex: 1 }}>{svc.client_name}</Text>
            <StatusTag status={svc.status} />
          </View>
          <Text style={[s.mut, { marginTop: 4 }]}>{API.dateLabel(svc.date)} · {svc.start_time}{svc.end_time ? ` – ${svc.end_time}` : ''}</Text>
          <Text style={{ marginTop: 8, color: C.txt }}>{svc.type}</Text>
          {user.role === 'admin' && <Text style={s.mut}>{svc.employee_name} · {API.money(svc.price)}</Text>}
          <Text style={s.h}>{t('Endereço')}</Text>
          <Text style={{ color: C.blue, fontSize: 16 }} onPress={() => Linking.openURL('http://maps.apple.com/?q=' + encodeURIComponent(svc.client_address))}>{svc.client_address}</Text>
          {svc.client_phone ? <Text style={{ color: C.blue, marginTop: 6 }} onPress={() => Linking.openURL('tel:' + svc.client_phone)}>📞 {svc.client_phone}</Text> : null}
          {svc.client_notes ? <><Text style={s.h}>{t('Rotina / pedidos do cliente')}</Text><Text>{svc.client_notes}</Text></> : null}
          {svc.notes ? <><Text style={s.h}>{t('Obs. do serviço')}</Text><Text>{svc.notes}</Text></> : null}
        </Card>

        {(svc.checkin_at || svc.checkout_at) && (
          <Card>
            <Text style={s.title}>{t('Registro')}</Text>
            <Text style={{ marginTop: 6 }}>{t('Check-in')}: {API.hhmm(svc.checkin_at)} · {t('Check-out')}: {API.hhmm(svc.checkout_at)}</Text>
            {svc.duration_min != null && <Text style={{ fontWeight: '700', color: C.navy }}>⏱ {t('Duração')}: {API.dur(svc.duration_min)}</Text>}
            {svc.checkout_notes ? <Text style={[s.mut, { marginTop: 4 }]}>“{svc.checkout_notes}”</Text> : null}
            {svc.consumption.length > 0 && <>
              <Text style={s.h}>{t('Insumos utilizados')}</Text>
              {svc.consumption.map((c) => <Text key={c.supply_id}>• {c.name}: {API.fmtN(c.qty)} {c.unit}</Text>)}
            </>}
          </Card>
        )}

        <Card>
          <Text style={s.title}>{t('Fotos')}</Text>
          {KINDS.map((k) => <Photos key={k} kind={k} />)}
          {uploading && <Text style={[s.mut, { marginTop: 8 }]}>{t('Enviando foto...')}</Text>}
          <Text style={[s.mut, { marginTop: 8, fontSize: 12 }]}>{t('Segure a foto para excluir')}</Text>
        </Card>

        <Card>
          <Text style={s.title}>{t('Anotações')}</Text>
          {svc.notes_log.length === 0 && <Text style={[s.mut, { marginTop: 6 }]}>{t('Nenhuma anotação ainda.')}</Text>}
          {svc.notes_log.map((n) => (
            <View key={n.id} style={{ backgroundColor: '#f7f9fc', borderRadius: 8, padding: 8, marginTop: 8 }}>
              <Text style={{ fontSize: 12, color: C.mut }}>{n.author} · {new Date(n.created_at).toLocaleString()}</Text>
              <Text>{n.text}</Text>
            </View>
          ))}
          <TextInput style={[s.input, { marginTop: 10, minHeight: 60 }]} multiline value={note} onChangeText={setNote} placeholder={t('Pedido do cliente ou mudança na rotina da limpeza')} />
          <Btn title={t('Salvar anotação')} kind="ghost" onPress={addNote} disabled={!note.trim()} loading={busy} />
        </Card>

        <Card>
          <Text style={[s.title, { color: C.red }]}>⚠ {t('Incidente')}</Text>
          <Photos kind="incident" />
          {svc.status !== 'cancelado' && (
            <>
              <TextInput style={[s.input, { marginTop: 10, minHeight: 60 }]} multiline value={incident} onChangeText={setIncident} placeholder={t('Descreva o incidente (ex.: item quebrado, dano, acidente)')} />
              <Btn title={t('Reportar com foto')} kind="red" onPress={() => addPhoto('incident', incident)} loading={uploading} />
            </>
          )}
        </Card>

        {isMine && open && (
          <Card>
            <Text style={s.title}>{t('Insumos utilizados')}</Text>
            {stock.length === 0 && <Text style={[s.mut, { marginTop: 6 }]}>{t('Nenhum insumo cadastrado.')}</Text>}
            {stock.map((m) => (
              <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '600' }}>{m.name}</Text>
                  <Text style={s.mut}>{t('Em mãos')}: {API.fmtN(m.qty)} {m.unit}</Text>
                </View>
                <TextInput style={[s.input, { width: 90, textAlign: 'right' }]} keyboardType="decimal-pad" placeholder="0"
                  value={used[m.id] || ''} onChangeText={(v) => setUsed({ ...used, [m.id]: v })} />
                <Text style={{ width: 30, marginLeft: 6 }}>{m.unit}</Text>
              </View>
            ))}
            <Text style={s.h}>{t('Observações do serviço')}</Text>
            <TextInput style={[s.input, { minHeight: 70 }]} multiline value={notes} onChangeText={setNotes} placeholder={t('Algo a registrar? (opcional)')} />
          </Card>
        )}

        <ErrorText text={err} />
        {isMine && svc.status === 'agendado' && <>
          <Btn title={t('Fazer check-in (opcional)')} onPress={checkin} loading={busy} kind="ghost" />
          <Text style={[s.mut, { textAlign: 'center', fontSize: 12 }]}>{t('O check-in é opcional. Você pode concluir o serviço direto.')}</Text>
        </>}
        {isMine && open && <Btn title={t('Concluir serviço (check-out)')} onPress={checkout} loading={busy} kind="green" />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
