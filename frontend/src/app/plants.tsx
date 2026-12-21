import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import PersistedPhoto from '../components/PersistedPhoto';
import { Button, Chip, Choice, Icon, Info, Page, Pill, SectionTitle } from '../components/Ui';
import { Dialog, useToast } from '../components/Motion';
import { clearRemindersAndPhotos, clearedData } from '../services/storage/clearAll';
import { deleteBackup, exportBackup, listBackups, pickBackupFileOnWeb, readBackup, restorePhotos, type SavedBackup } from '../services/storage/backup';
import { syncSlotReminders } from '../services/reminders/local';
import { formatDateTime, formatWhen } from '../utils/dates';
import type { LocalData } from '../types/models';
import { cropIcon } from '../utils/crops';
import { useLocalStore } from '../services/storage/LocalStore';
import { font, setThemePref, shadow, theme, themePref, type, statusTone, type ThemePref, themed } from '../theme';
import { lang, setLang, t } from '../i18n';
import { displayCondition } from '../data/labels';
import { effective } from '../services/feedback/corrections';
import { useThemeVersion } from '../useThemeVersion';
import HealthRing from '../components/HealthRing';
import { plantHealthScore } from '../services/insight/health';

export default function SavedPlants() {
  useThemeVersion();
  const { data, update } = useLocalStore();
  const toast = useToast();
  const [confirmClear, setConfirmClear] = useState(false);
  const hasData = data.plants.length + data.diagnoses.length + data.journal.length + data.plans.length > 0;
  const setTheme = (pref: ThemePref) => setThemePref(pref);
  // Restore: pick a backup kept in the app (or a file on the web), confirm, then it replaces what is saved now.
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [backups, setBackups] = useState<SavedBackup[]>([]);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<SavedBackup | null>(null);
  const removeBackup = async () => {
    const target = removing; setRemoving(null);
    if (!target) return;
    try { await deleteBackup(target.id); await refreshBackups(); toast('Backup deleted', 'trash'); }
    catch { toast('Could not delete the backup', 'alert-circle'); }
  };
  const refreshBackups = () => listBackups().then(setBackups).catch(() => undefined);
  // Load the list once, so the card can say when the last backup was made.
  useEffect(() => { void refreshBackups(); }, []);
  const backup = async () => {
    if (saving) return;
    setSaving(true);
    try { await exportBackup(data); await refreshBackups(); toast('Backup saved on this phone', 'cloud-done'); }
    catch (cause) { toast(`Backup failed: ${cause instanceof Error ? cause.message : String(cause)}`, 'alert-circle'); }
    finally { setSaving(false); }
  };
  const [restoring, setRestoring] = useState<{ label: string; data: LocalData } | null>(null);
  // The list opens right here on the page (no popup), so it shows the same way on every phone.
  const openRestore = async () => {
    if (restoreOpen) return setRestoreOpen(false);
    await refreshBackups(); setRestoreOpen(true);
  };
  const choose = async (item: SavedBackup) => {
    try { const restored = await readBackup(item.id); setRestoreOpen(false); setRestoring({ label: item.createdAt ? formatDateTime(item.createdAt) : item.name, data: restored }); }
    catch (cause) { toast(cause instanceof Error ? cause.message : 'Could not read the backup', 'alert-circle'); }
  };
  const chooseFile = async () => {
    try { const restored = await pickBackupFileOnWeb(); if (restored) { setRestoreOpen(false); setRestoring({ label: 'the chosen file', data: restored }); } }
    catch (cause) { toast(cause instanceof Error ? cause.message : 'Could not read the file', 'alert-circle'); }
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
      toast('Backup restored', 'cloud-done');
    } catch { toast('Restore failed. Your data was not changed.', 'alert-circle'); }
  };
  const clearAll = async () => {
    // A safety copy first, so Restore can bring everything back if this was a mistake.
    await exportBackup(data, false).catch(() => undefined);
    await clearRemindersAndPhotos(data);
    try { await update(clearedData); setConfirmClear(false); void refreshBackups(); toast('All data cleared. A backup was saved first.', 'trash'); }
    catch { setConfirmClear(false); toast('Data was not cleared. Try again.', 'alert-circle'); }
  };
  const crops = [...new Set(data.plants.map((plant) => plant.crop))].sort();
  const [crop, setCrop] = useState('All');
  const list = data.plants.filter((plant) => crop === 'All' || plant.crop === crop);
  return <Page title="My Plants" tab="journal">
    {data.plants.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
      <Chip icon="apps-outline" label={`All (${data.plants.length})`} active={crop === 'All'} onPress={() => setCrop('All')} />
      {crops.map((item) => <Chip key={item} icon={cropIcon(item)} label={`${item} (${data.plants.filter((plant) => plant.crop === item).length})`} active={crop === item} onPress={() => setCrop(item)} />)}
    </ScrollView> : null}
    {list.length ? <View style={s.grid}>{list.map((plant) => {
      const photo = data.journal.filter((entry) => entry.plantId === plant.id && entry.photoUri).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.photoUri
        ?? data.diagnoses.filter((item) => item.plantId === plant.id && item.photoUri).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.photoUri;
      const plan = data.plans.find((item) => item.plantId === plant.id);
      const steps = plan?.schedule?.slots ?? []; const done = steps.filter((slot) => slot.done).length;
      const d = new Date(); const health = plantHealthScore(data, plant.id, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
      const latest = data.diagnoses.map(effective).filter((item) => item.plantId === plant.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      return <Pressable key={plant.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/journal', params: { plantId: plant.id } })} style={({ pressed }) => [s.card, pressed && { opacity: 0.7 }]}>
        <View style={s.image}>{photo ? <PersistedPhoto uri={photo} height={120} cover /> : <Icon name={cropIcon(plant.crop)} size={44} />}{health ? <View style={s.ring}><HealthRing score={health.score} band={health.band} size={46} label={health.label} /></View> : null}</View>
        <Text style={s.name} numberOfLines={1}>{plant.name}</Text>
        <Text style={s.crop} numberOfLines={1}>{t(plant.crop)}</Text>
        <View style={s.meta}>
          {latest ? <Pill label={displayCondition(latest.condition)} tone={statusTone(latest.status)} /> : null}
          {steps.length ? <Pill label={`${done}/${steps.length}`} tone="neutral" icon="checkmark-done-outline" /> : null}
        </View>
      </Pressable>;
    })}</View> : <View style={s.empty}><Icon name="bookmark-outline" size={28} color={theme.sage} /><Info>{t('No saved plants yet.')}</Info></View>}
    <Button label="Photo Gallery" icon="images-outline" onPress={() => router.push('/gallery')} outline />
    <SectionTitle title="Appearance" />
    <View style={s.themeRow}>{([['system', 'Phone setting', 'phone-portrait-outline'], ['light', 'Light', 'sunny-outline'], ['dark', 'Dark', 'moon-outline']] as const).map(([pref, label, icon]) =>
      <Choice key={pref} fill label={label} icon={icon} active={themePref === pref} onPress={() => setTheme(pref)} />)}</View>
    <SectionTitle title="Language" />
    <View style={s.themeRow}>{([['en', 'English'], ['ms', 'Bahasa Melayu']] as const).map(([value, label]) =>
      <Choice key={value} fill label={label} icon="language-outline" active={lang === value} onPress={() => setLang(value)} />)}</View>
    <SectionTitle title="Backup & restore" />
    <View style={s.dataCard}>
      <View style={s.dataHead}>
        <View style={[s.dataIcon, { backgroundColor: backups.length ? theme.primary : theme.surfaceAlt }]}><Icon name={backups.length ? 'shield-checkmark' : 'cloud-offline-outline'} size={22} color={backups.length ? '#fff' : theme.muted} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.dataTitle}>{backups.length ? 'Your data has a backup' : 'No backup yet'}</Text>
          <Text style={s.crop}>{backups[0] ? `Last backup: ${formatWhen(backups[0].createdAt)}` : 'Tap Back up now to keep a safe copy.'}</Text>
        </View>
      </View>
      <View style={s.dataGrid}>
        <View style={s.dataCell}><Button label={saving ? 'Saving…' : 'Back up now'} icon="cloud-upload-outline" disabled={!hasData || saving} onPress={() => void backup()} /></View>
        <View style={s.dataCell}><Button outline label={restoreOpen ? 'Close list' : 'Restore'} icon={restoreOpen ? 'chevron-up' : 'refresh'} onPress={() => void openRestore()} /></View>
      </View>
      {restoreOpen ? <View style={s.backupList}>
        <Text style={s.listTitle}>Tap a backup to bring it back</Text>
        {backups.length ? backups.map((item, index) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Restore backup from ${item.createdAt ? formatDateTime(item.createdAt) : item.name}`} onPress={() => void choose(item)} style={({ pressed }) => [s.backupRow, pressed && { opacity: 0.7 }]}>
          <View style={s.rowIcon}><Icon name="time-outline" size={18} color={theme.primary} /></View>
          <View style={{ flex: 1 }}>
            <View style={s.rowTop}><Text style={s.name}>{item.createdAt ? formatWhen(item.createdAt) : item.name}</Text>{index === 0 ? <Pill label="Latest" /> : null}</View>
            <Text style={s.crop}>{item.summary}</Text>
          </View>
          <View style={s.restorePill}><Text style={s.restoreText}>Restore</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Delete this backup" hitSlop={8} onPress={() => setRemoving(item)} style={({ pressed }) => [s.trash, pressed && { opacity: 0.6 }]}><Icon name="trash-outline" size={18} color={theme.danger} /></Pressable>
        </Pressable>) : <Info>No backups yet. Tap Back up now first.</Info>}
        {typeof document !== 'undefined' ? <Button small outline label="Choose a backup file" icon="folder-open-outline" onPress={() => void chooseFile()} /> : null}
      </View> : null}
      <View style={s.howTo}>
        <Text style={s.howLine}><Text style={s.howBold}>Back up now</Text> saves a copy of your plants, photos, scans, schedules and notes in the app. The phone also lets you save the file to Files or Drive.</Text>
        <Text style={s.howLine}><Text style={s.howBold}>Restore</Text> shows your last 5 backups. Pick one to bring it back, or tap the bin to delete an old one.</Text>
      </View>
    </View>
    <View style={s.dangerCard}>
      <View style={{ flex: 1 }}>
        <Text style={[s.dataTitle, { color: theme.danger }]}>Start fresh</Text>
        <Text style={s.crop}>Deletes everything in the app. A backup is saved first, just in case.</Text>
      </View>
      <Button small outline color={theme.danger} label="Clear all" icon="trash-outline" disabled={!hasData} onPress={() => setConfirmClear(true)} />
    </View>
    <Dialog visible={!!restoring} onClose={() => setRestoring(null)} icon="cloud-upload-outline" title="Restore this backup?"
      message={restoring ? `Your current plants, scans, plans and notes are replaced by the backup from ${restoring.label} (${restoring.data.plants.length} plants). Tip: tap Back up first if you want to keep what is here now.` : undefined}
      actions={[{ label: 'Restore', onPress: () => void restore() }, { label: 'Cancel', kind: 'plain', onPress: () => setRestoring(null) }]} />
    <Dialog visible={!!removing} onClose={() => setRemoving(null)} icon="trash-outline" color={theme.danger} title="Delete this backup?"
      message={removing ? `The backup from ${formatWhen(removing.createdAt)} (${removing.summary}) is removed from the app. Your current plants are not changed.` : undefined}
      actions={[{ label: 'Delete backup', kind: 'danger', onPress: () => void removeBackup() }, { label: 'Cancel', kind: 'plain', onPress: () => setRemoving(null) }]} />
    <Dialog visible={confirmClear} onClose={() => setConfirmClear(false)} icon="trash-outline" color={theme.danger} title="Clear all data?"
      message="Every plant, scan, care plan, schedule, journal note and photo saved in this app is deleted, and reminders stop. A backup is saved first, so you can bring it back with Restore. Your routine times stay."
      actions={[{ label: 'Clear everything', kind: 'danger', onPress: () => void clearAll() }, { label: 'Cancel', kind: 'plain', onPress: () => setConfirmClear(false) }]} />
  </Page>;
}
const s = themed(() => StyleSheet.create({
  ring: { position: 'absolute', top: 6, right: 6, backgroundColor: theme.surface, borderRadius: 23 },
  count: { color: theme.muted, fontFamily: font.regular, fontSize: type.body, marginTop: -4, marginBottom: 14 },
  filters: { gap: 6, paddingBottom: 14 },
  dataCard: { backgroundColor: theme.surface, borderRadius: 20, padding: 14, marginBottom: 14, ...shadow },
  dataHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  dataIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dataTitle: { fontFamily: font.bold, color: theme.text, fontSize: type.title },
  dataGrid: { flexDirection: 'row', justifyContent: 'space-between' },
  dataCell: { width: '48.5%' },
  backupList: { marginTop: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border },
  listTitle: { fontFamily: font.semibold, color: theme.muted, fontSize: type.small, marginBottom: 8 },
  rowIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center' },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  restorePill: { backgroundColor: theme.primary, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  restoreText: { fontFamily: font.semibold, fontSize: type.small, color: '#fff' },
  trash: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.dangerSoft },
  backupRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.surfaceAlt, borderRadius: 14, padding: 12, marginBottom: 8 },
  howTo: { gap: 6, marginTop: 10, backgroundColor: theme.primarySoft, borderRadius: 14, padding: 12 },
  howLine: { color: theme.text, fontFamily: font.regular, fontSize: type.small, lineHeight: 19 },
  howBold: { fontFamily: font.semibold },
  dangerCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: theme.danger, borderStyle: 'dashed', borderRadius: 18, padding: 14, marginBottom: 10 },
  themeRow: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14, marginBottom: 10 },
  card: { width: '48%', backgroundColor: theme.surface, borderRadius: 20, padding: 10, ...shadow },
  image: { height: 120, borderRadius: 16, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 8 },
  name: { fontFamily: font.semibold, color: theme.text, fontSize: type.body },
  crop: { color: theme.muted, fontFamily: font.regular, fontSize: type.small, marginTop: 2 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 8 },
  empty: { alignItems: 'center', gap: 8, padding: 20, borderRadius: 20, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.border, marginBottom: 14 },
}));
