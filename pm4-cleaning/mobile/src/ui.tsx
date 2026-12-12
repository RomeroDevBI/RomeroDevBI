import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { C, STATUS_COLOR } from './theme';
import { statusLabel } from './i18n';

export const Card = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => (
  <View style={[s.card, style]}>{children}</View>
);

export const Btn = ({ title, onPress, kind = 'green', disabled, loading }: {
  title: string; onPress: () => void; kind?: 'green' | 'blue' | 'ghost' | 'red'; disabled?: boolean; loading?: boolean;
}) => (
  <Pressable onPress={onPress} disabled={disabled || loading}
    style={({ pressed }) => [s.btn, kind === 'ghost' ? s.ghost : { backgroundColor: C[kind] }, (disabled || loading) && { opacity: 0.5 }, pressed && { opacity: 0.8 }]}>
    {loading ? <ActivityIndicator color={kind === 'ghost' ? C.navy : '#fff'} /> : <Text style={[s.btnTxt, kind === 'ghost' && { color: C.navy }]}>{title}</Text>}
  </Pressable>
);

export const StatusTag = ({ status }: { status: string }) => {
  const c = STATUS_COLOR[status] || STATUS_COLOR.agendado;
  return <Text style={[s.tag, { backgroundColor: c.bg, color: c.fg }]}>{statusLabel(status)}</Text>;
};

export const Empty = ({ text }: { text: string }) => <Text style={s.empty}>{text}</Text>;
export const ErrorText = ({ text }: { text: string }) => (text ? <Text style={s.err}>{text}</Text> : null);
export const Loading = () => <ActivityIndicator style={{ marginTop: 40 }} color={C.blue} />;

export const Chip = ({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) => (
  <Pressable onPress={onPress} style={[s.chip, on && { backgroundColor: C.navy, borderColor: C.navy }]}>
    <Text style={{ color: on ? '#fff' : C.navy, fontWeight: '600' }}>{label}</Text>
  </Pressable>
);

export const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.line, marginBottom: 10 },
  btn: { borderRadius: 10, paddingVertical: 13, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  ghost: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  btnTxt: { color: '#fff', fontWeight: '700', fontSize: 16 },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, fontSize: 12, fontWeight: '700', overflow: 'hidden' },
  empty: { textAlign: 'center', color: C.mut, marginTop: 40, fontSize: 15 },
  err: { color: C.red, marginTop: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 99, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', marginRight: 8 },
  h: { fontSize: 13, fontWeight: '700', color: C.mut, textTransform: 'uppercase', marginTop: 14, marginBottom: 6 },
  title: { fontSize: 16, fontWeight: '700', color: C.txt },
  mut: { color: C.mut },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 11, fontSize: 16 },
});
