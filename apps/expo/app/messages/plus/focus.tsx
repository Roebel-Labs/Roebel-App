import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Feather } from '@expo/vector-icons';
import { PlusScreen, Group, Row, SectionTitle, plusStyles } from '@/components/messages/plus/PlusScreen';
import { chatFont, useChatTokens } from '@/components/chat/tokens';
import {
  isScheduleActive,
  newId,
  updateChatPrefs,
  useChatPrefs,
  type FocusSchedule,
} from '@/lib/chat-plus/prefs';

const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const PRESETS: Omit<FocusSchedule, 'id' | 'enabled'>[] = [
  { name: 'Nachtruhe', days: [0, 1, 2, 3, 4, 5, 6], start: '22:00', end: '07:00', mode: 'mute', listId: null },
  { name: 'Arbeitszeit', days: [1, 2, 3, 4, 5], start: '08:00', end: '17:00', mode: 'mute', listId: null },
  { name: 'Familienzeit', days: [0, 6], start: '10:00', end: '18:00', mode: 'hide', listId: null },
];

function daysLabel(days: number[]) {
  if (days.length === 7) return 'Täglich';
  if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return 'Mo–Fr';
  if (days.length === 2 && days.includes(0) && days.includes(6)) return 'Wochenende';
  return WEEK_ORDER.filter((d) => days.includes(d)).map((d) => DAYS[d]).join(', ');
}

export default function FocusScreen() {
  const t = useChatTokens();
  const p = useChatPrefs();
  const [editing, setEditing] = useState<string | null>(null);

  const add = (preset: Omit<FocusSchedule, 'id' | 'enabled'>) => {
    const id = newId();
    updateChatPrefs((s) => ({ focus: [...s.focus, { ...preset, id, enabled: true }] }));
    setEditing(id);
  };
  const patch = (id: string, change: Partial<FocusSchedule>) =>
    updateChatPrefs((s) => ({ focus: s.focus.map((f) => (f.id === id ? { ...f, ...change } : f)) }));
  const remove = (id: string) => {
    updateChatPrefs((s) => ({ focus: s.focus.filter((f) => f.id !== id) }));
    setEditing(null);
  };

  return (
    <PlusScreen
      title="Fokuszeiten"
      subtitle="Schütze deine Ruhe: Chats nach Zeitplan stummschalten oder ganz aus der Übersicht ausblenden."
    >
      {p.focus.map((f) => {
        const open = editing === f.id;
        const active = isScheduleActive(f);
        return (
          <View key={f.id} style={[styles.card, { backgroundColor: t.groupedBackground }]}>
            <Pressable style={styles.cardHead} onPress={() => setEditing(open ? null : f.id)} accessibilityRole="button">
              <Feather name={f.mode === 'hide' ? 'eye-off' : 'bell-off'} size={20} color={t.icon} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: t.textPrimary }]}>
                  {f.name}
                  {active ? <Text style={{ color: t.link }}>  · aktiv</Text> : null}
                </Text>
                <Text style={[styles.cardSub, { color: t.textSecondary }]}>
                  {daysLabel(f.days)} · {f.start}–{f.end} · {f.mode === 'hide' ? 'ausblenden' : 'stumm'}
                </Text>
              </View>
              <Switch value={f.enabled} onValueChange={(v) => patch(f.id, { enabled: v })} />
            </Pressable>
            {open ? <Editor schedule={f} onChange={(c) => patch(f.id, c)} onDelete={() => remove(f.id)} /> : null}
          </View>
        );
      })}

      <SectionTitle>{p.focus.length ? 'Weitere Fokuszeit' : 'Vorlage wählen'}</SectionTitle>
      <Group>
        {PRESETS.map((pr, i) => (
          <Row
            key={pr.name}
            first={i === 0}
            icon={pr.mode === 'hide' ? 'eye-off' : 'moon'}
            label={pr.name}
            value={`${pr.start}–${pr.end}`}
            onPress={() => add(pr)}
          />
        ))}
      </Group>
      <Text style={[plusStyles.hint, { color: t.textSecondary }]}>
        „Stumm“ unterdrückt Töne und Hinweise, solange die App offen ist. „Ausblenden“ versteckt die Chats zusätzlich aus
        deiner Übersicht – ein Tipp auf den Fokus-Hinweis zeigt sie trotzdem.
      </Text>
    </PlusScreen>
  );
}

function Editor({
  schedule,
  onChange,
  onDelete,
}: {
  schedule: FocusSchedule;
  onChange: (c: Partial<FocusSchedule>) => void;
  onDelete: () => void;
}) {
  const t = useChatTokens();
  const p = useChatPrefs();
  const toggleDay = (d: number) =>
    onChange({ days: schedule.days.includes(d) ? schedule.days.filter((x) => x !== d) : [...schedule.days, d] });

  return (
    <View style={styles.editor}>
      <TextInput
        value={schedule.name}
        onChangeText={(name) => onChange({ name })}
        style={[styles.nameInput, { backgroundColor: t.surface, color: t.textPrimary }]}
        placeholder="Name"
        placeholderTextColor={t.textTertiary}
      />
      <View style={styles.days}>
        {WEEK_ORDER.map((d) => {
          const on = schedule.days.includes(d);
          return (
            <Pressable
              key={d}
              onPress={() => toggleDay(d)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={[styles.day, { backgroundColor: on ? t.textPrimary : t.surface }]}
            >
              <Text style={[styles.dayText, { color: on ? t.background : t.textSecondary }]}>{DAYS[d]}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.times}>
        <TimeField label="Von" value={schedule.start} onChange={(start) => onChange({ start })} />
        <TimeField label="Bis" value={schedule.end} onChange={(end) => onChange({ end })} />
      </View>
      <Segmented
        options={[
          { id: 'mute', label: 'Stumm' },
          { id: 'hide', label: 'Ausblenden' },
        ]}
        value={schedule.mode}
        onChange={(mode) => onChange({ mode: mode as FocusSchedule['mode'] })}
      />
      <Segmented
        options={[{ id: '', label: 'Alle Chats' }, ...p.lists.map((l) => ({ id: l.id, label: l.name }))]}
        value={schedule.listId ?? ''}
        onChange={(id) => onChange({ listId: id || null })}
      />
      <Pressable onPress={onDelete} style={styles.delete}>
        <Text style={[styles.deleteText, { color: t.recordingRed }]}>Fokuszeit löschen</Text>
      </Pressable>
    </View>
  );
}

function Segmented({
  options,
  value,
  onChange,
}: {
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const t = useChatTokens();
  return (
    <View style={[styles.segment, { backgroundColor: t.surface }]}>
      {options.map((o) => (
        <Pressable
          key={o.id || 'all'}
          onPress={() => onChange(o.id)}
          style={[styles.segmentItem, value === o.id && { backgroundColor: t.textPrimary }]}
        >
          <Text style={[styles.segmentText, { color: value === o.id ? t.background : t.textSecondary }]} numberOfLines={1}>
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const t = useChatTokens();
  const [open, setOpen] = useState(false);
  const [h, m] = value.split(':').map(Number);
  const date = new Date();
  date.setHours(h || 0, m || 0, 0, 0);
  const handle = (_: unknown, d?: Date) => {
    if (Platform.OS === 'android') setOpen(false);
    if (d) onChange(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  };
  return (
    <View style={[styles.timeField, { backgroundColor: t.surface }]}>
      <Text style={[styles.timeLabel, { color: t.textSecondary }]}>{label}</Text>
      {Platform.OS === 'ios' ? (
        <DateTimePicker value={date} mode="time" is24Hour display="compact" onChange={handle} />
      ) : (
        <>
          <Pressable onPress={() => setOpen(true)}>
            <Text style={[styles.timeValue, { color: t.textPrimary }]}>{value}</Text>
          </Pressable>
          {open ? <DateTimePicker value={date} mode="time" is24Hour onChange={handle} /> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 18, marginTop: 12, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  cardTitle: { fontSize: 17, fontFamily: chatFont.medium },
  cardSub: { fontSize: 14, fontFamily: chatFont.regular, marginTop: 2 },
  editor: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  nameInput: { height: 46, borderRadius: 14, paddingHorizontal: 14, fontSize: 16, fontFamily: chatFont.regular },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 14, fontFamily: chatFont.semiBold },
  times: { flexDirection: 'row', gap: 10 },
  timeField: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 14, paddingHorizontal: 14, height: 50 },
  timeLabel: { fontSize: 15, fontFamily: chatFont.regular },
  timeValue: { fontSize: 18, fontFamily: chatFont.semiBold },
  segment: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4, flexWrap: 'wrap' },
  segmentItem: { flexGrow: 1, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 10, borderRadius: 10 },
  segmentText: { fontSize: 14, fontFamily: chatFont.medium },
  delete: { alignItems: 'center', paddingTop: 4 },
  deleteText: { fontSize: 15, fontFamily: chatFont.medium },
});
