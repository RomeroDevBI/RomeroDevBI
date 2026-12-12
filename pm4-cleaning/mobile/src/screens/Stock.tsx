import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as API from '../api';
import { useAuth } from '../App';
import type { MySupply, StockOverview } from '../types';
import { C } from '../theme';
import { t } from '../i18n';
import { Card, Chip, Empty, ErrorText, Loading, s } from '../ui';
import { SyncBanner } from '../ui_sync';
import { getMySupplies, useSync } from '../offline/store';

export default function Stock() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const [mine, setMine] = useState<MySupply[] | null>(null);
  const [ov, setOv] = useState<StockOverview | null>(null);
  const [view, setView] = useState<'geral' | 'func'>('geral');
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const sync = useSync();

  const load = useCallback(async () => {
    setErr('');
    try {
      if (admin) setOv(await API.api<StockOverview>('GET', '/stock/overview'));
      else { const r = await getMySupplies(); setMine(r.supplies); setOffline(r.offline); }
    } catch (e) { setErr((e as Error).message); }
  }, [admin, sync.dataVersion]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const refresh = <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />;

  if (!admin) {
    return (
      <View style={{ flex: 1 }}><SyncBanner /><ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 12 }} refreshControl={refresh}>
        {offline && <Text style={[s.mut, { fontSize: 12 }]}>{t('Dados salvos no aparelho (sem conexão)')}</Text>}
        <Text style={s.mut}>{t('Insumos que estão com você. A baixa é feita no check-out de cada serviço.')}</Text>
        <ErrorText text={err} />
        {!mine ? <Loading /> : mine.length === 0 ? <Empty text={t('Nenhum insumo cadastrado.')} /> : mine.map((m) => (
          <Card key={m.id} style={{ marginTop: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.title}>{m.name}</Text>
              <Text style={{ fontSize: 16, fontWeight: '800', color: m.qty <= 0 ? C.red : C.navy }}>{API.fmtN(m.qty)} {m.unit}</Text>
            </View>
          </Card>
        ))}
      </ScrollView></View>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 12 }} refreshControl={refresh}>
      <View style={{ flexDirection: 'row', marginBottom: 8 }}>
        <Chip label={t('Visão geral')} on={view === 'geral'} onPress={() => setView('geral')} />
        <Chip label={t('Por funcionário')} on={view === 'func'} onPress={() => setView('func')} />
      </View>
      <ErrorText text={err} />
      {ov && ov.supplies.some((x) => x.low) && <Card style={{ borderColor: C.red }}><Text style={{ color: C.red, fontWeight: '700' }}>⚠ {t('Insumos abaixo do mínimo')}: {ov.supplies.filter((x) => x.low).map((x) => x.name).join(', ')}</Text></Card>}
      {!ov ? <Loading /> : view === 'geral' ? (
        ov.supplies.length === 0 ? <Empty text={t('Nenhum insumo cadastrado.')} /> : ov.supplies.map((x) => {
          const held = ov.employees.reduce((a, e) => a + (e.items.find((i) => i.supply_id === x.id)?.qty || 0), 0);
          return (
            <Card key={x.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={s.title}>{x.name}</Text>
                <Text style={{ fontWeight: '800', color: x.low ? C.red : C.navy }}>{API.fmtN(x.central_qty)} {x.unit}{x.low ? ' ⚠️' : ''}</Text>
              </View>
              <Text style={s.mut}>{t('Estoque central')} · {t('mínimo')} {API.fmtN(x.min_qty)} · {t('com funcionários')} {API.fmtN(held)} {x.unit}</Text>
              {x.last_price != null && <Text style={s.mut}>{t('último preço')} {API.money(x.last_price)} · {t('valor em estoque')} {API.money(x.last_price * x.central_qty)}</Text>}
            </Card>
          );
        })
      ) : (
        ov.employees.length === 0 ? <Empty text={t('Nenhum funcionário ativo.')} /> : ov.employees.map((e) => (
          <Card key={e.id}>
            <Text style={s.title}>{e.name}</Text>
            {e.items.length === 0 ? <Text style={s.mut}>{t('Sem movimentações')}</Text> : e.items.map((i) => {
              const sp = ov.supplies.find((x) => x.id === i.supply_id);
              return sp ? (
                <View key={i.supply_id} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <Text>{sp.name}</Text>
                  <Text>{API.fmtN(i.qty)} {sp.unit} <Text style={s.mut}>({t('consumiu')} {API.fmtN(i.consumed)})</Text></Text>
                </View>
              ) : null;
            })}
          </Card>
        ))
      )}
      <Text style={[s.mut, { marginTop: 12, textAlign: 'center' }]}>{t('Entradas, compras (com preço) e entregas de insumos são registradas no painel desktop.')}</Text>
    </ScrollView>
  );
}
