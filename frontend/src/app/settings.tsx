import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button, Choice, Icon, Info, Page, Pill, SectionTitle } from '../components/Ui';
import { Dialog, useToast } from '../components/Motion';
import { clearRemindersAndPhotos, clearedData } from '../services/storage/clearAll';
import { deleteBackup, exportBackup, shareBackupFile, listBackups, pickBackupFileOnWeb, readBackup, restorePhotos, type SavedBackup } from '../services/storage/backup';
import { syncSlotReminders } from '../services/reminders/local';
import { formatDateTime, formatWhen } from '../utils/dates';
import type { LocalData } from '../types/models';
import { useLocalStore } from '../services/storage/LocalStore';
import { font, setThemePref, shadow, theme, themePref, type, type ThemePref, themed } from '../theme';
import { useThemeVersion } from '../useThemeVersion';
import { lang, setLang, t, type Lang } from '../i18n';

const themeChoices: [ThemePref, string, 'phone-portrait-outline' | 'sunny-outline' | 'moon-outline'][] = [
  ['system', 'Phone', 'phone-portrait-outline'], ['light', 'Light', 'sunny-outline'], ['dark', 'Dark', 'moon-outline'],
];
const langChoices: [Lang, string][] = [['en', 'English'], ['ms', 'Bahasa Melayu']];

/** Settings: appearance, backup and restore, and clearing all data. Opened from the gear on Home. */
export default function Settings() {
  useThemeVersion();
  const { data, update } = useLocalStore();
  const toast = useToast();
  const hasData = data.plants.length + data.diagnoses.length + data.journal.length + data.plans.length > 0;
  const [backups, setBackups] = useState<SavedBackup[]>([]);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<SavedBackup | null>(null);
  const [restoring, setRestoring] = useState<{ label: string; data: LocalData } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  // After Back up: a small card says it is saved and offers to share a copy elsewhere (Drive, Files...).
  const [saved, setSaved] = useState<{ name: string; json: string } | null>(null);

  const refreshBackups = useCallback(() => listBackups().then(setBackups).catch(() => undefined), []);
  useFocusEffect(useCallback(() => { void refreshBackups(); }, [refreshBackups]));

  const backup = async () => {
    if (saving) return;
    setSaving(true);
    try { setSaved(await exportBackup(data, false)); await refreshBackups(); }
    catch (cause) { console.log('[backup] failed:', cause instanceof Error ? cause.message : cause); toast(t('Backup failed. Try again.'), 'alert-circle'); }
    finally { setSaving(false); }
  };
  const openRestore = async () => {
    if (restoreOpen) return setRestoreOpen(false);
    await refreshBackups(); setRestoreOpen(true);
  };
  const choose = async (item: SavedBackup) => {
    try { const restored = await readBackup(item.id); setRestoreOpen(false); setRestoring({ label: item.createdAt ? formatDateTime(item.createdAt) : item.name, data: restored }); }
    catch (cause) { toast(cause instanceof Error ? cause.message : t('Could not read the backup'), 'alert-circle'); }
  };
  const chooseFile = async () => {
    try { const restored = await pickBackupFileOnWeb(); if (restored) { setRestoreOpen(false); setRestoring({ label: t('the chosen file'), data: restored }); } }
    catch (cause) { toast(cause instanceof Error ? cause.message : t('Could not read the file'), 'alert-circle'); }
  };
  const restore = async () => {
    const target = restoring; setRestoring(null);
    if (!target) return;
    try {
      // Stop today's reminders, put the backup in place, then set reminders again for the restored schedules.
      await Promise.all(data.plans.map((plan) => plan.schedule?.notificationIds?.length ? syncSlotReminders('', [], false, plan.schedule.notificationIds).catch(() => []) : Promise.resolve([])));
      const name = (plantId: string) => target.data.plants.find((p) => p.id === plantId)?.name ?? 'Your plant';
      const plans = await Promise.all(target.data.plans.map(async (plan) => plan.schedule?.remind
        ? { ...plan, schedule: { ...plan.schedule, notificationIds: await syncSlotReminders(name(plan.plantId), plan.schedule.slots, true, []).catch(() => [] as string[]) } }
        : plan));
      const withPhotos = restorePhotos({ ...target.data, plans });
      await update((old) => ({ ...withPhotos, routine: target.data.routine ?? old.routine, consent: old.consent ?? target.data.consent }));
      toast(t('Backup restored'), 'cloud-done');
    } catch { toast(t('Restore failed. Nothing was changed.'), 'alert-circle'); }
  };
  const removeBackup = async () => {
    const target = removing; setRemoving(null);
    if (!target) return;
    try { await deleteBackup(target.id); await refreshBackups(); toast(t('Backup deleted'), 'trash'); }
    catch { toast(t('Could not delete the backup'), 'alert-circle'); }
  };
  const clearAll = async () => {
    // A safety copy first, so Restore can bring everything back if this was a mistake.
    await exportBackup(data, false).catch(() => undefined);
    await clearRemindersAndPhotos(data);
    try { await update(clearedData); setConfirmClear(false); void refreshBackups(); toast(t('All data cleared'), 'trash'); }
    catch { setConfirmClear(false); toast(t('Data was not cleared. Try again.'), 'alert-circle'); }
  };

  const latest = backups[0];
  return <Page title={t('Settings')} back>
    <SectionTitle title={t('Appearance')} />
    <View style={s.row}>{themeChoices.map(([pref, label, icon]) =>
      <Choice key={pref} fill label={t(label)} icon={icon} active={themePref === pref} onPress={() => setThemePref(pref)} />)}</View>

    <SectionTitle title={t('Language')} />
    <View style={s.row}>{langChoices.map(([value, label]) =>
      <Choice key={value} fill label={label} icon="language-outline" active={lang === value} onPress={() => setLang(value)} />)}</View>

    <SectionTitle title={t('Backup')} />
    <View style={s.card}>
      {latest
        ? <View style={s.status}><Icon name="shield-checkmark" size={18} color={theme.primary} /><Text style={s.statusText}>{t('Last backup {when}', { when: formatWhen(latest.createdAt) })}</Text></View>
        : <View style={s.status}><Icon name="alert-circle" size={18} color={theme.warning} /><Text style={[s.statusText, { color: theme.warning }]}>{t('No backup yet')}</Text></View>}
      <View style={s.row}>
        <View style={{ flex: 1 }}><Button small label={saving ? t('Saving…') : t('Back up')} icon="cloud-upload-outline" disabled={!hasData || saving} onPress={() => void backup()} /></View>
        <View style={{ flex: 1 }}><Button small outline label={t('Restore')} icon={restoreOpen ? 'chevron-up' : 'refresh'} disabled={!backups.length && typeof document === 'undefined'} onPress={() => void openRestore()} /></View>
      </View>
      {restoreOpen ? <View style={s.list}>
        {backups.length ? backups.map((item, index) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Restore backup from ${item.createdAt ? formatDateTime(item.createdAt) : item.name}`} onPress={() => void choose(item)} style={({ pressed }) => [s.backupRow, pressed && { opacity: 0.7 }]}>
          <Icon name="time-outline" size={18} color={theme.primary} />
          <View style={{ flex: 1 }}>
            <View style={s.rowTop}><Text style={s.name}>{item.createdAt ? formatWhen(item.createdAt) : item.name}</Text>{index === 0 ? <Pill label={t('Latest')} /> : null}</View>
            <Text style={s.meta}>{item.summary}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Delete this backup" hitSlop={8} onPress={() => setRemoving(item)} style={({ pressed }) => [s.trash, pressed && { opacity: 0.6 }]}><Icon name="trash-outline" size={17} color={theme.danger} /></Pressable>
        </Pressable>) : <Info>{t('No backups yet.')}</Info>}
        {typeof document !== 'undefined' ? <Button small outline label={t('Choose a file')} icon="folder-open-outline" onPress={() => void chooseFile()} /> : null}
      </View> : null}
    </View>

    <SectionTitle title={t('Help')} />
    <Button small outline label={t('How it works')} icon="help-circle-outline" onPress={() => router.push({ pathname: '/welcome', params: { replay: '1' } })} />

    <SectionTitle title={t('Data')} />
    <Button small outline color={theme.danger} label={t('Clear all data')} icon="trash-outline" disabled={!hasData} onPress={() => setConfirmClear(true)} />

    <Dialog visible={!!saved} onClose={() => setSaved(null)} icon="cloud-done" title={t('Backup saved')} message={t('Also save a copy somewhere else?')}
      actions={[
        { label: t('Share'), onPress: () => { const file = saved; setSaved(null); if (file) void shareBackupFile(file.name, file.json).catch(() => toast(t('Could not share the file'), 'alert-circle')); } },
        { label: t('Back'), kind: 'plain', onPress: () => setSaved(null) },
      ]} />
    <Dialog visible={!!restoring} onClose={() => setRestoring(null)} icon="cloud-download-outline" title={t('Restore this backup?')}
      message={restoring ? t('{when} · {n} plants. Replaces what is in the app now.', { when: restoring.label, n: restoring.data.plants.length }) : undefined}
      actions={[{ label: t('Restore'), onPress: () => void restore() }, { label: t('Cancel'), kind: 'plain', onPress: () => setRestoring(null) }]} />
    <Dialog visible={!!removing} onClose={() => setRemoving(null)} icon="trash-outline" color={theme.danger} title={t('Delete this backup?')}
      message={removing ? `${formatWhen(removing.createdAt)} · ${removing.summary}` : undefined}
      actions={[{ label: t('Delete'), kind: 'danger', onPress: () => void removeBackup() }, { label: t('Cancel'), kind: 'plain', onPress: () => setRemoving(null) }]} />
    <Dialog visible={confirmClear} onClose={() => setConfirmClear(false)} icon="trash-outline" color={theme.danger} title={t('Clear all data?')}
      message={t('A backup is saved first.')}
      actions={[{ label: t('Clear all'), kind: 'danger', onPress: () => void clearAll() }, { label: t('Cancel'), kind: 'plain', onPress: () => setConfirmClear(false) }]} />
  </Page>;
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  card: { backgroundColor: theme.surface, borderRadius: 20, padding: 14, paddingBottom: 2, marginBottom: 14, ...shadow },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  statusText: { fontFamily: font.semibold, fontSize: type.body, color: theme.text },
  list: { paddingTop: 10, marginBottom: 12, borderTopWidth: 1, borderTopColor: theme.border, gap: 8 },
  backupRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.surfaceAlt, borderRadius: 14, padding: 12 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { fontFamily: font.semibold, color: theme.text, fontSize: type.body },
  meta: { color: theme.muted, fontFamily: font.regular, fontSize: type.small, marginTop: 2 },
  trash: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.dangerSoft },
}));
