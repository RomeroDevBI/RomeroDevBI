import React, { useEffect, useState } from 'react';
import { Alert, Image, ScrollView, Text, View } from 'react-native';
import { t } from '../i18n';
import { C } from '../theme';
import { hhmm } from '../api';
import { Btn, Card, Empty, s } from '../ui';
import { discard, loadPhoto, pendingOps, retry, syncNow, useSync } from '../offline/store';
import type { Op } from '../offline/overlay';

const KIND = (k: string) => ({ before: t('Antes'), after: t('Depois'), incident: t('Incidente') }[k] || k);
const describe = (o: Op) => {
  switch (o.type) {
    case 'checkin': return `✅ ${t('Check-in')}`;
    case 'checkout': return `🏁 ${t('Check-out')}${o.supplies.length ? ` · ${o.supplies.length} ${t('Insumos').toLowerCase()}` : ''}`;
    case 'lunch_start': return `🍽 ${t('Iniciar almoço')}`;
    case 'lunch_end': return `🍽 ${t('Finalizar almoço')}`;
    case 'photo': return `📷 ${t('Fotos')} (${KIND(o.kind)})${o.note ? ` — ${o.note}` : ''}`;
    case 'note': return `📝 ${t('Anotações')}: ${o.text}`;
  }
};

function Thumb({ k }: { k: string }) {
  const [b64, setB64] = useState<string | null>(null);
  useEffect(() => { loadPhoto(k).then(setB64).catch(() => {}); }, [k]);
  return b64 ? <Image source={{ uri: `data:image/jpeg;base64,${b64}` }} style={{ width: 56, height: 56, borderRadius: 8, marginRight: 10 }} /> : null;
}

export default function Pending() {
  const sync = useSync();
  const [, force] = useState(0);
  useEffect(() => force((n) => n + 1), [sync.dataVersion]);
  const ops = pendingOps();

  const confirmDiscard = (o: Op) => Alert.alert(t('Descartar'), t('Esta ação ainda não foi enviada. Descartar apaga o registro do aparelho.'), [
    { text: t('Cancelar'), style: 'cancel' }, { text: t('Descartar'), style: 'destructive', onPress: () => discard(o.id) },
  ]);

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 12, paddingBottom: 40 }}>
      <Card>
        <Text style={s.title}>{sync.up ? `🟢 ${t('Conectado ao servidor')}` : `🔴 ${t('Sem conexão com o servidor')}`}</Text>
        <Text style={[s.mut, { marginTop: 4 }]}>{t('Tudo que você registra fica salvo no aparelho e é enviado automaticamente quando houver conexão.')}</Text>
        <Btn title={sync.syncing ? t('Sincronizando…') : t('Sincronizar agora')} onPress={() => { void syncNow(); }} loading={sync.syncing} kind="blue" />
      </Card>

      {ops.length === 0 && <Empty text={t('Nada pendente. Tudo sincronizado!')} />}
      {ops.map((o) => (
        <Card key={o.id} style={o.failed ? { borderColor: C.red } : undefined}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {o.type === 'photo' && <Thumb k={o.photoKey} />}
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: C.txt }}>{describe(o)}</Text>
              {o.label ? <Text style={s.mut}>{o.label}</Text> : null}
              <Text style={s.mut}>{t('Registrado às')} {hhmm(o.at)} · {new Date(o.at).toLocaleDateString()}</Text>
            </View>
          </View>
          {o.failed ? (
            <>
              <Text style={{ color: C.red, marginTop: 6 }}>{t('O servidor recusou')}: {o.failed}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Btn title={t('Tentar de novo')} kind="ghost" onPress={() => retry(o.id)} /></View>
                <View style={{ flex: 1 }}><Btn title={t('Descartar')} kind="red" onPress={() => confirmDiscard(o)} /></View>
              </View>
            </>
          ) : (
            <Text style={{ color: '#8a6500', marginTop: 6, fontWeight: '600' }}>⏳ {t('Aguardando envio')}</Text>
          )}
        </Card>
      ))}
    </ScrollView>
  );
}
