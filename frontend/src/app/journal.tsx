// import { useState } from 'react';
// import { Pressable, StyleSheet, Text, View } from 'react-native';
// import { router, useLocalSearchParams } from 'expo-router';
// import { Banner, Button, Card, Chip, Icon, Info, InputAction, LeafArt, Page, Pill, RoundButton, Row, SectionTitle, ui, type IconName, Notice } from '../components/Ui';
// import PersistedPhoto from '../components/PersistedPhoto';
// import { useLocalStore } from '../services/storage/LocalStore';
// import { choosePhoto } from '../services/storage/photos';
// import type { JournalEntry } from '../types/models';
// import { font, shadow, theme, type, lineHeight } from '../theme';
// import { formatWhen, plural } from '../utils/dates';
// import { effective } from '../services/feedback/corrections';

// export default function Journal() {
//   const { plantId: routePlantId } = useLocalSearchParams<{ plantId?: string }>();
//   const { data, update, error: storeError } = useLocalStore();
//   const [chosenId, setChosenId] = useState('');
//   const [note, setNote] = useState('');
//   const [message, setMessage] = useState('');
//   const [renaming, setRenaming] = useState(false);
//   const [newName, setNewName] = useState('');
//   const plantId = routePlantId ?? chosenId;
//   const plant = data.plants.find((item) => item.id === plantId);
//   const entries = data.journal.filter((item) => item.plantId === plantId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
//   const diagnoses = data.diagnoses.map(effective).filter((item) => item.plantId === plantId);
//   const rename = async () => {
//     const name = newName.trim();
//     if (!plant || !name) return;
//     try { await update((old) => ({ ...old, plants: old.plants.map((item) => item.id === plant.id ? { ...item, name } : item) })); setRenaming(false); setMessage('Plant name saved.'); }
//     catch { setMessage('Plant name was not saved.'); }
//   };
//   const saveNote = async () => {
//     if (!plant || !note.trim()) return;
//     const entry: JournalEntry = { id: `note-${Date.now()}`, plantId, kind: 'note', text: note.trim(), createdAt: new Date().toISOString() };
//     try { await update((old) => ({ ...old, journal: [...old.journal, entry] })); setNote(''); setMessage('Note saved.'); }
//     catch { setMessage('Note was not saved.'); }
//   };
//   const addPhoto = async (source: 'camera' | 'library') => {
//     if (!plant) return;
//     try {
//       const uri = await choosePhoto(source);
//       if (!uri) return;
//       const entry: JournalEntry = { id: `photo-${Date.now()}`, plantId, kind: 'photo', text: 'Photo added', photoUri: uri, createdAt: new Date().toISOString() };
//       await update((old) => ({ ...old, journal: [...old.journal, entry] })); setMessage('Photo copied and saved to this plant.');
//     } catch (cause) { setMessage(`Photo was not saved: ${String(cause)}`); }
//   };
//   const timeline = [...diagnoses.map((item) => ({ id: item.id, kind: 'diagnosis' as const, createdAt: item.createdAt, text: `Scan: ${item.condition}`, photoUri: undefined as string | undefined })), ...entries.filter((entry) => entry.kind !== 'task' || data.plans.some((plan) => plan.plantId === plantId && plan.tasks.some((task) => task.id === entry.taskId && task.done)))].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
//   const latestPhoto = entries.find((entry) => entry.photoUri)?.photoUri;
//   const kindIcon = (kind: string): IconName => ({ diagnosis: 'bug-outline', photo: 'camera-outline', task: 'checkmark-done-outline', observation: 'eye-outline', note: 'create-outline' } as Record<string, IconName>)[kind] ?? 'ellipse-outline';
//   if (!plant) return <Page title="Plant Journal" tab="journal">
//     {storeError ? <Banner tone="error" text={storeError} /> : null}<Notice message={message} onClear={() => setMessage('')} />
//     {data.plants.length ? data.plants.map((item) => {
//       const photo = data.journal.filter((entry) => entry.plantId === item.id && entry.photoUri).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.photoUri;
//       const count = data.journal.filter((entry) => entry.plantId === item.id).length;
//       return <Row key={item.id} title={item.name} subtitle={item.crop} thumb={photo ? <PersistedPhoto uri={photo} height={68} cover /> : undefined} meta={<Pill label={`${count} ${count === 1 ? 'entry' : 'entries'}`} tone="neutral" />} onPress={() => setChosenId(item.id)} />;
//     }) : <Card tone="soft"><Info>No plants yet.</Info></Card>}
//     <Button label="Photo Gallery" icon="images-outline" onPress={() => router.push('/gallery')} outline />
//   </Page>;
//   return <Page back={!!routePlantId} tab={routePlantId ? undefined : 'journal'} right={!routePlantId ? <RoundButton icon="swap-horizontal" label="Switch plant" onPress={() => setChosenId('')} /> : undefined} hero={<View style={s.hero}>{latestPhoto ? <PersistedPhoto uri={latestPhoto} height={190} cover /> : <LeafArt size={130} />}</View>}>
//     {storeError ? <Banner tone="error" text={storeError} /> : null}
//     <View style={s.sheet}>
//       {renaming ? <InputAction icon="pricetag-outline" placeholder="Plant nickname" value={newName} onChangeText={setNewName} action="Save" onAction={() => void rename()} /> : <View style={s.nameRow}>
//         <Text style={[ui.serifTitle, { flex: 1 }]}>{plant.name}</Text>
//         <Pressable accessibilityRole="button" accessibilityLabel="Rename plant" onPress={() => { setNewName(plant.name); setRenaming(true); }} hitSlop={8} style={s.editBtn}><Icon name="create-outline" size={18} color={theme.muted} /></Pressable>
//       </View>}
//       <Text style={ui.italic}>{plant.crop}</Text>
//       <View style={s.metaRow}><View style={s.metaItem}><Icon name="pulse-outline" size={15} color={theme.muted} /><Text style={s.meta}>{plural(diagnoses.length, 'diagnosis', 'diagnoses')}</Text></View><View style={s.metaItem}><Icon name="book-outline" size={15} color={theme.muted} /><Text style={s.meta}>{plural(entries.length, 'journal entry', 'journal entries')}</Text></View></View>
//       <View style={{ height: 14 }} />
//       <View style={s.chips}>
//         <Chip icon="images-outline" label="Album" onPress={() => void addPhoto('library')} />
//         <Chip icon="camera-outline" label="Camera" onPress={() => void addPhoto('camera')} />
//         <Chip icon="git-compare-outline" label="Compare" onPress={() => router.push({ pathname: '/compare', params: { plantId } })} />
//         <Chip icon="share-social-outline" label="Share" onPress={() => router.push({ pathname: '/share', params: { plantId } })} />
//       </View>
//     </View>
//     <Notice message={message} onClear={() => setMessage('')} />
//     <InputAction placeholder="Write a note" value={note} onChangeText={setNote} action="Save" onAction={() => void saveNote()} multiline />
//     <SectionTitle title="Timeline" />
//     {timeline.length ? timeline.map((entry, index) => <View key={entry.id} style={s.tlRow}>
//       <View style={s.tlRail}><View style={s.tlDot}><Icon name={kindIcon(entry.kind)} size={14} color="#fff" /></View>{index < timeline.length - 1 ? <View style={s.tlLine} /> : null}</View>
//       <View style={s.tlCard}><Text style={s.tlDate}>{formatWhen(entry.createdAt)}</Text><Text style={s.text}>{entry.text}</Text>{entry.photoUri ? <View style={{ marginTop: 10 }}><PersistedPhoto uri={entry.photoUri} /></View> : null}</View>
//     </View>) : <Info>No entries yet.</Info>}
//     <Button small label="All photos" icon="images-outline" onPress={() => router.push('/gallery')} outline />
//   </Page>;
// }
// const s = StyleSheet.create({
//   hero: { height: 190, borderRadius: 24, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 14 },
//   sheet: { backgroundColor: theme.surface, borderRadius: 22, padding: 16, marginBottom: 14, ...shadow },
//   metaRow: { flexDirection: 'row', alignItems: 'center', columnGap: 16, rowGap: 6, flexWrap: 'wrap', marginTop: 10 },
//   nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
//   editBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
//   metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
//   meta: { color: theme.muted, fontFamily: font.regular, fontSize: type.small },
//   chips: { flexDirection: 'row', justifyContent: 'space-between' },
//   text: { fontFamily: font.regular, fontSize: type.body, color: theme.text, lineHeight: lineHeight(type.body) },
//   tlRow: { flexDirection: 'row', gap: 12 },
//   tlRail: { width: 28, alignItems: 'center' },
//   tlDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
//   tlLine: { flex: 1, width: 2, backgroundColor: theme.border, marginTop: 4 },
//   tlCard: { flex: 1, minWidth: 0, backgroundColor: theme.surface, borderRadius: 18, padding: 14, marginBottom: 12, ...shadow },
//   tlDate: { color: theme.muted, fontFamily: font.regular, fontSize: type.small, marginBottom: 4 },
// });

import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Banner, Button, Chip, Choice, Icon, Info, InputAction, LeafArt, Page, SectionTitle, ui, type IconName, Notice } from '../components/Ui';
import PersistedPhoto from '../components/PersistedPhoto';
import { useLocalStore } from '../services/storage/LocalStore';
import { choosePhoto } from '../services/storage/photos';
import type { JournalEntry, LocalData } from '../types/models';
import { font, shadow, theme, type, lineHeight, themed } from '../theme';
import { formatWhen } from '../utils/dates';
import { effective } from '../services/feedback/corrections';
import { displayCondition } from '../data/labels';
import { Dialog, Sheet, useToast } from '../components/Motion';
import { cancelCheckIn, syncSlotReminders } from '../services/reminders/local';
import { goHome } from '../components/Ui';
import { plantScanIds, removeJournalEntry, removePlantData } from '../services/storage/planUpdates';
import { deleteFileIfUnused } from '../services/storage/photoLibrary';
import { useDeleteScan, useUndoableDelete } from '../services/storage/useUndoableDelete';
import { useThemeVersion } from '../useThemeVersion';
import { t } from '../i18n';
import { exportPlantReport } from '../services/report/export';
import HealthRing, { bandColour } from '../components/HealthRing';
import { RecoveryCard } from '../components/InsightCards';
import { plantHealthScore, recoveryTimeline } from '../services/insight/health';
import { L } from '../services/insight/text';

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type TimelineFilter = 'all' | 'diagnosis' | 'photo' | 'observation' | 'note';
const FILTERS: { key: TimelineFilter; label: string; icon: IconName }[] = [
  { key: 'all', label: 'All', icon: 'list-outline' },
  { key: 'diagnosis', label: 'Scans', icon: 'bug-outline' },
  { key: 'photo', label: 'Photos', icon: 'camera-outline' },
  { key: 'observation', label: 'Compare', icon: 'git-compare-outline' },
  { key: 'note', label: 'Notes', icon: 'create-outline' },
];
type TimelineItem = { id: string; kind: JournalEntry['kind'] | 'diagnosis'; createdAt: string; text: string; photoUri?: string; photos?: string[]; otherPlantId?: string };
/** The timeline shows the short version; the full text opens on tap. */
const summary = (text: string) => text.replace(' (user observation, not a model conclusion)', '');

export default function Journal() {
  useThemeVersion();
  const { plantId: routePlantId } = useLocalSearchParams<{ plantId?: string }>();
  const { data, update, error: storeError } = useLocalStore();
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [exporting, setExporting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [openEntry, setOpenEntry] = useState<TimelineItem | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<TimelineItem | null>(null);
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const toast = useToast();
  const undoableDelete = useUndoableDelete();
  const deleteScan = useDeleteScan();
  const plantId = routePlantId ?? '';
  const plant = data.plants.find((item) => item.id === plantId);
  const entries = data.journal.filter((item) => item.plantId === plantId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const diagnoses = data.diagnoses.map(effective).filter((item) => item.plantId === plantId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const rename = async () => {
    const name = newName.trim();
    if (!plant || !name) return;
    try { await update((old) => ({ ...old, plants: old.plants.map((item) => item.id === plant.id ? { ...item, name } : item) })); setRenaming(false); setMessage('Plant name saved.'); }
    catch { setMessage('Plant name was not saved.'); }
  };
  const saveNote = async () => {
    if (!plant || !note.trim()) return;
    const entry: JournalEntry = { id: `note-${Date.now()}`, plantId, kind: 'note', text: note.trim(), createdAt: new Date().toISOString() };
    try { await update((old) => ({ ...old, journal: [...old.journal, entry] })); setNote(''); setMessage('Note saved.'); }
    catch { setMessage('Note was not saved.'); }
  };
  const addPhoto = async (source: 'camera' | 'library') => {
    if (!plant) return;
    try {
      const uri = await choosePhoto(source);
      if (!uri) return;
      const entry: JournalEntry = { id: `photo-${Date.now()}`, plantId, kind: 'photo', text: 'Photo added', photoUri: uri, createdAt: new Date().toISOString() };
      await update((old) => ({ ...old, journal: [...old.journal, entry] })); setMessage('Photo copied and saved to this plant.');
    } catch { setMessage('Photo not saved. Try again.'); }
  };
  // Deleting a plant removes its scans (History and Gallery), plans (and their reminders) and journal.
  const removePlant = async () => {
    if (!plant) return;
    const scans = plantScanIds(data, plant.id);
    const plans = data.plans.filter((item) => item.plantId === plant.id || scans.has(item.diagnosisId));
    const photos = [...data.diagnoses.filter((item) => scans.has(item.id)).map((item) => item.photoUri), ...data.journal.filter((item) => item.plantId === plant.id).flatMap((item) => [item.photoUri, ...(item.photos ?? [])])];
    // Every schedule step and check-in of this plant goes with it, so its reminders stop too.
    await Promise.all(plans.map((item) => item.schedule?.notificationIds?.length ? syncSlotReminders(plant.name, [], false, item.schedule.notificationIds).catch(() => []) : Promise.resolve([])));
    await Promise.all(plans.map((item) => cancelCheckIn(item.reminderId).catch(() => undefined)));
    try {
      const kept: { data?: LocalData } = {};
      await update((old) => (kept.data = removePlantData(old, plant.id)));
      // Photo files nothing shows any more are freed from the phone.
      const after = kept.data;
      if (after) photos.forEach((uri) => deleteFileIfUnused(after, uri));
      setConfirmDelete(false); toast(`${plant.name} deleted`, 'trash'); goHome(); router.push('/plants');
    } catch { setConfirmDelete(false); setMessage('Plant was not deleted.'); }
  };
  /** Deletes one scan (with its guidance) or one journal entry; the plant and everything else stay. */
  const removeEntry = async () => {
    const target = deletingEntry;
    if (!target) return;
    setDeletingEntry(null);
    try {
      if (target.kind === 'diagnosis') await deleteScan(target.id, target.photoUri);
      else await undoableDelete('Entry deleted', (old) => removeJournalEntry(old, target.id), { photos: [target.photoUri, ...(target.kind === 'observation' ? [] : target.photos ?? [])] });
    } catch { setMessage('It was not deleted. Try again.'); }
  };
  /** Progress report PDF: scans, before/after photos, care plans and journal, then the share sheet. */
  const exportReport = async () => {
    if (!plant || exporting) return;
    setExporting(true);
    try { await exportPlantReport(data, plant.id, plant.name); }
    catch (cause) { console.log('[report] PDF failed:', cause instanceof Error ? cause.message : cause); toast(t('PDF failed. Try again.'), 'alert-circle'); }
    finally { setExporting(false); }
  };
  /** Completed-task entries follow the care plan's checkboxes, so they are undone there instead. */
  const canDelete = (item: TimelineItem) => item.kind !== 'task';
  const timeline: TimelineItem[] = [
    ...diagnoses.map((item) => ({ id: item.id, kind: 'diagnosis' as const, createdAt: item.createdAt, text: `Scan: ${displayCondition(item.condition)}`, photoUri: item.photoUri })),
    ...entries.filter((entry) => entry.kind !== 'task' || data.plans.some((plan) => plan.plantId === plantId && plan.tasks.some((task) => task.id === entry.taskId && task.done))),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const shown = timeline.filter((item) => filter === 'all' || item.kind === filter || (filter === 'note' && item.kind === 'task'));
  // A comparison can use another plant's photo: name that plant so it does not read as this plant's progress.
  const ownerOf = (uri: string) => data.journal.find((e) => e.photoUri === uri)?.plantId ?? data.diagnoses.find((d) => d.photoUri === uri)?.plantId;
  const otherPlant = (item: TimelineItem) => { const id = item.otherPlantId ?? item.photos?.map(ownerOf).find((owner) => owner && owner !== plantId); return id ? data.plants.find((p) => p.id === id)?.name ?? 'another plant' : undefined; };
  const kinds = new Set<string>(timeline.map((item) => item.kind === 'task' ? 'note' : item.kind));
  const filters = FILTERS.filter((f) => f.key === 'all' || kinds.has(f.key));
  const latestPhoto = entries.find((entry) => entry.photoUri)?.photoUri ?? diagnoses.find((item) => item.photoUri)?.photoUri;
  const kindIcon = (kind: string): IconName => ({ diagnosis: 'bug-outline', photo: 'camera-outline', task: 'checkmark-done-outline', observation: 'eye-outline', note: 'create-outline' } as Record<string, IconName>)[kind] ?? 'ellipse-outline';
  // The plant list now lives in the My Plants tab; this screen is always one plant's journal.
  // Right after a delete the plant is gone while the screen goes back: show nothing instead of redirecting.
  if (!plant) return leaving ? null : <Redirect href="/plants" />;
  return <Page back hero={<View style={s.hero}>{latestPhoto ? <PersistedPhoto uri={latestPhoto} height={190} cover /> : <LeafArt size={130} />}</View>}>
    {storeError ? <Banner tone="error" text={storeError} /> : null}
    <View style={s.sheet}>
      {renaming ? <InputAction icon="pricetag-outline" placeholder="Plant nickname" value={newName} onChangeText={setNewName} action="Save" onAction={() => void rename()} /> : <View style={s.nameRow}>
        <Text style={[ui.serifTitle, { flex: 1 }]}>{plant.name}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Rename plant" onPress={() => { setNewName(plant.name); setRenaming(true); }} hitSlop={8} style={s.editBtn}><Icon name="create-outline" size={18} color={theme.muted} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Delete plant" onPress={() => setConfirmDelete(true)} hitSlop={8} style={s.editBtn}><Icon name="trash-outline" size={18} color={theme.danger} /></Pressable>
      </View>}
      <Text style={ui.italic}>{t(plant.crop)}</Text>
      <View style={s.metaRow}><View style={s.metaItem}><Icon name="pulse-outline" size={15} color={theme.muted} /><Text style={s.meta}>{t(diagnoses.length === 1 ? '{n} diagnosis' : '{n} diagnoses', { n: diagnoses.length })}</Text></View><View style={s.metaItem}><Icon name="book-outline" size={15} color={theme.muted} /><Text style={s.meta}>{t(entries.length === 1 ? '{n} journal entry' : '{n} journal entries', { n: entries.length })}</Text></View></View>
      <View style={{ height: 14 }} />
      <View style={s.chips}>
        <Chip icon="add-circle-outline" label="Add photo" onPress={() => void addPhoto('library')} />
        <Chip icon="camera-outline" label="Camera" onPress={() => void addPhoto('camera')} />
        <Chip icon="git-compare-outline" label="Compare" onPress={() => router.push({ pathname: '/compare', params: { plantId } })} />
        <Chip icon="share-social-outline" label="Share" onPress={() => router.push({ pathname: '/share', params: { plantId } })} />
        <Chip icon="document-text-outline" label={exporting ? 'Making PDF…' : 'PDF report'} active={exporting} onPress={() => void exportReport()} />
      </View>
    </View>
    <HealthCard data={data} plantId={plantId} />
    {diagnoses.length ? <RecoveryCard recovery={recoveryTimeline(data.diagnoses, plantId)} /> : null}
    <Notice message={message} onClear={() => setMessage('')} />
    <InputAction placeholder="Write a note" value={note} onChangeText={setNote} action="Save" onAction={() => void saveNote()} multiline />
    <SectionTitle title="Timeline" />
    {filters.length > 2 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
      {filters.map((f) => <Choice key={f.key} label={f.label} icon={f.icon} active={filter === f.key} onPress={() => setFilter(f.key)} />)}
    </ScrollView> : null}
    {shown.length ? shown.map((entry, index) => <View key={entry.id} style={s.tlRow}>
      <View style={s.tlRail}><View style={s.tlDot}><Icon name={kindIcon(entry.kind)} size={14} color="#fff" /></View>{index < shown.length - 1 ? <View style={s.tlLine} /> : null}</View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${formatWhen(entry.createdAt)}, ${summary(entry.text)}`} onPress={() => setOpenEntry(entry)} style={({ pressed }) => [s.tlCard, pressed && { opacity: 0.75 }]}>
        <View style={s.tlBody}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.tlDate}>{formatWhen(entry.createdAt)}</Text>
            <Text style={s.text} numberOfLines={2}>{summary(entry.text)}</Text>
            {otherPlant(entry) ? <Text style={s.vs} numberOfLines={1}>vs {otherPlant(entry)}</Text> : null}
          </View>
          {(entry.photos?.length ? entry.photos.slice(0, 2) : entry.photoUri ? [entry.photoUri] : []).map((uri, i) => <View key={`${uri}-${i}`} style={s.tlThumb}><PersistedPhoto uri={uri} height={52} cover /></View>)}
          {canDelete(entry) ? <Pressable accessibilityRole="button" accessibilityLabel={entry.kind === 'diagnosis' ? 'Delete diagnosis' : 'Delete entry'} onPress={() => setDeletingEntry(entry)} hitSlop={8} style={s.tlDelete}><Icon name="trash-outline" size={16} color={theme.danger} /></Pressable>
            : <Icon name="chevron-forward" size={15} color={theme.muted} />}
        </View>
      </Pressable>
    </View>) : <Info>No entries yet.</Info>}
    <Sheet visible={!!openEntry} onClose={() => setOpenEntry(null)} title={openEntry ? formatWhen(openEntry.createdAt) : ''}>
      {openEntry ? <>
        <Text style={s.detailText}>{openEntry.text}</Text>
        {openEntry.photos?.length ? <View style={s.pairRow}>{openEntry.photos.slice(0, 2).map((uri, i) => <View key={`${uri}-${i}`} style={{ flex: 1 }}><PersistedPhoto uri={uri} height={200} cover /><Text style={s.pairLabel}>{i ? 'After' : 'Before'}</Text></View>)}</View>
          : openEntry.photoUri ? <View style={{ marginTop: 12 }}><PersistedPhoto uri={openEntry.photoUri} height={280} /></View> : null}
        {openEntry.kind === 'observation' && openEntry.photos?.length ? <Button label="Share" icon="share-social-outline" outline onPress={() => { const id = openEntry.id; setOpenEntry(null); router.push({ pathname: '/share', params: { plantId, observationId: id } }); }} /> : null}
        {openEntry.kind === 'diagnosis' ? <Button label="Open Result" icon="document-text-outline" outline onPress={() => { const id = openEntry.id; setOpenEntry(null); router.push({ pathname: '/result', params: { id, view: '1' } }); }} /> : null}
        {canDelete(openEntry) ? <Button label={openEntry.kind === 'diagnosis' ? 'Delete diagnosis' : 'Delete entry'} icon="trash-outline" outline color={theme.danger} onPress={() => { const item = openEntry; setOpenEntry(null); setDeletingEntry(item); }} /> : null}
      </> : null}
    </Sheet>
    <Dialog visible={!!deletingEntry} onClose={() => setDeletingEntry(null)} icon="trash-outline" color={theme.danger}
      title={deletingEntry?.kind === 'diagnosis' ? 'Delete this diagnosis?' : 'Delete this entry?'}
      message={deletingEntry?.kind === 'diagnosis' ? `${summary(deletingEntry.text)}. It is removed from this plant, History and the Gallery, with the care plan and schedule steps made from it. ${plant.name} stays.` : `${plant.name} and its other entries stay.`}
      actions={[{ label: 'Delete', kind: 'danger', onPress: () => void removeEntry() }, { label: 'Cancel', kind: 'plain', onPress: () => setDeletingEntry(null) }]} />
    <Dialog visible={confirmDelete} onClose={() => setConfirmDelete(false)} icon="trash-outline" color={theme.danger} title={`Delete ${plant.name}?`} message="Its scans in History, care plans, schedule steps, reminders, journal and photos are removed." actions={[
      { label: 'Delete', kind: 'danger', onPress: () => { setLeaving(true); void removePlant(); } },
      { label: 'Cancel', kind: 'plain', onPress: () => setConfirmDelete(false) },
    ]} />
    <Button small label="All photos" icon="images-outline" onPress={() => router.push('/gallery')} outline />
  </Page>;
}
const s = themed(() => StyleSheet.create({
  hero: { height: 190, borderRadius: 24, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 14 },
  sheet: { backgroundColor: theme.surface, borderRadius: 22, padding: 16, marginBottom: 14, ...shadow },
  metaRow: { flexDirection: 'row', alignItems: 'center', columnGap: 16, rowGap: 6, flexWrap: 'wrap', marginTop: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  editBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  meta: { color: theme.muted, fontFamily: font.regular, fontSize: type.small },
  // Five chips: on narrow phones the last one wraps to a second row instead of overflowing.
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  text: { fontFamily: font.regular, fontSize: type.body, color: theme.text, lineHeight: lineHeight(type.body) },
  tlRow: { flexDirection: 'row', gap: 12 },
  tlRail: { width: 28, alignItems: 'center' },
  tlDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  tlLine: { flex: 1, width: 2, backgroundColor: theme.border, marginTop: 4 },
  tlCard: { flex: 1, minWidth: 0, backgroundColor: theme.surface, borderRadius: 18, padding: 14, marginBottom: 12, ...shadow },
  tlDate: { color: theme.muted, fontFamily: font.regular, fontSize: type.small, marginBottom: 4 },
  filters: { gap: 8, paddingBottom: 12 },
  vs: { color: theme.muted, fontFamily: font.medium, fontSize: type.small, marginTop: 2 },
  tlBody: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tlDelete: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surfaceAlt },
  tlThumb: { width: 52, borderRadius: 10, overflow: 'hidden' },
  tlHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pairRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  pairLabel: { color: theme.muted, fontFamily: font.medium, fontSize: type.caption, textAlign: 'center', marginTop: 4 },
  detailText: { fontFamily: font.regular, fontSize: type.body, color: theme.text, lineHeight: lineHeight(type.body), marginBottom: 4 },
}));

/** Leaf health score: one 0-100 ring for the plant, from its scans, severity and care streak. */
function HealthCard({ data, plantId }: { data: Parameters<typeof plantHealthScore>[0]; plantId: string }) {
  const health = plantHealthScore(data, plantId, localDay());
  const row = (label: string, value: number, max: number) => <View key={label} style={hs.row}><Text style={hs.rowLabel}>{label}</Text><View style={hs.track}><View style={[hs.fill, { width: `${Math.round((value / max) * 100)}%`, backgroundColor: health ? bandColour(health.band) : theme.border }]} /></View><Text style={hs.rowValue}>{value}/{max}</Text></View>;
  if (!health) return <View style={hs.card}><Icon name="pulse-outline" size={22} /><Text style={[hs.rowLabel, { flex: 1 }]}>{L('Scan this plant to get its leaf health score.', 'Imbas pokok ini untuk mendapat skor kesihatan daunnya.')}</Text></View>;
  return <View style={hs.card}>
    <HealthRing score={health.score} band={health.band} label={health.label} size={112} />
    <View style={{ flex: 1, gap: 6 }}>
      <Text style={hs.title}>{L('Leaf health score', 'Skor kesihatan daun')}</Text>
      {row(L('Leaf', 'Daun'), health.leaf, 50)}
      {row(L('Trend', 'Arah'), health.trend, 20)}
      {row(L('Care', 'Rawatan'), health.care, 30)}
      {health.stale ? <Text style={hs.note}>{L(`-${health.stale}: last scan is old, rescan soon`, `-${health.stale}: imbasan terakhir sudah lama, imbas semula`)}</Text> : null}
    </View>
  </View>;
}
const hs = themed(() => StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: theme.surface, borderRadius: 20, padding: 14, marginBottom: 14, ...shadow },
  title: { fontFamily: font.bold, fontSize: type.body, color: theme.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowLabel: { width: 58, fontFamily: font.regular, fontSize: type.caption, color: theme.muted },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: theme.surfaceAlt, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  rowValue: { width: 40, textAlign: 'right', fontFamily: font.semibold, fontSize: type.caption, color: theme.text },
  note: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted },
}));
