// import { useState } from 'react';
// import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
// import { router } from 'expo-router';
// import PersistedPhoto from '../components/PersistedPhoto';
// import { FadeIn, PopIn, PressScale } from '../components/Motion';
// import { Icon, Page, RoundButton, SectionTitle } from '../components/Ui';
// import { useLocalStore } from '../services/storage/LocalStore';
// import { formatTime } from '../services/routine/schedule';
// import { currentStreak, scheduleDays } from '../services/routine/streak';
// import StreakRow, { weekWindow } from '../components/Streak';
// import { useToggleSlot } from '../services/routine/useToggleSlot';
// import { cropIcon } from '../utils/crops';
// import { font, shadow, theme, type, statusColors } from '../theme';
// import { effective } from '../services/feedback/corrections';

// const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

// export default function Home() {
//   const { data, error } = useLocalStore();
//   const [query, setQuery] = useState('');
//   const q = query.trim().toLowerCase();
//   const plants = data.plants.filter((plant) => !q || plant.name.toLowerCase().includes(q) || plant.crop.toLowerCase().includes(q));
//   const today = todayIso();
//   const todayTasks = data.plans.flatMap((plan) => (plan.schedule?.slots ?? []).filter((slot) => slot.date === today).map((slot) => ({ ...slot, planId: plan.id, plant: data.plants.find((p) => p.id === plan.plantId)?.name ?? 'Plant' }))).sort((a, b) => a.time - b.time);

//   const toggleSlot = useToggleSlot();
//   const allDays = scheduleDays(data.plans.flatMap((plan) => plan.schedule?.slots ?? []), today);
//   const streak = currentStreak(allDays, today);
//   const week = weekWindow(allDays, today);

//   return <Page tab="home">
//     <View style={s.header}>
//       <View style={{ flex: 1 }}><Text style={s.hello}>{greeting()}</Text></View>
//       <RoundButton icon="images-outline" label="Gallery" onPress={() => router.push('/gallery')} />
//     </View>

//     {week.length ? <FadeIn><PressScale accessibilityRole="button" accessibilityLabel={`${streak}-day streak`} scaleTo={0.98} onPress={() => router.push('/schedule')} style={s.streakCard}><StreakRow days={week} streak={streak} /></PressScale></FadeIn> : null}
//     <View style={s.search}>
//       <Icon name="search-outline" size={18} color={theme.muted} />
//       <TextInput style={s.searchInput} placeholder="Search your plants" placeholderTextColor={theme.muted} value={query} onChangeText={setQuery} />
//       {query ? <Pressable accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={8}><Icon name="close-circle" size={18} color={theme.muted} /></Pressable> : null}
//     </View>
//     {error ? <Text style={s.error}>{error}</Text> : null}

//     <SectionTitle title="My Plants" action={data.plants.length ? 'View All' : undefined} onAction={() => router.push('/plants')} />
//     {plants.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.plantList}>
//       {plants.map((plant, index) => {
//         const photo = data.journal.filter((entry) => entry.plantId === plant.id && entry.photoUri).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
//         const latest = data.diagnoses.map(effective).filter((item) => item.plantId === plant.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
//         return <FadeIn key={plant.id} delay={80 + index * 70}><PressScale accessibilityRole="button" onPress={() => router.push({ pathname: '/journal', params: { plantId: plant.id } })} style={[s.plantCard, latest && { borderWidth: 2, borderColor: statusColors(latest.status).main }]}>
//           <View style={s.plantImage}>{photo?.photoUri ? <PersistedPhoto uri={photo.photoUri} height={110} cover /> : <Icon name={cropIcon(plant.crop)} size={38} />}</View>
//           <Text style={s.plantName} numberOfLines={1}>{plant.name}</Text>
//           <View style={s.plantMeta}><Text style={s.plantCrop} numberOfLines={1}>{plant.crop}</Text></View>
//         </PressScale></FadeIn>;
//       })}
//     </ScrollView> : <Pressable accessibilityRole="button" onPress={() => router.push('/scan')} style={s.empty}><Icon name="add-circle-outline" size={26} color={theme.sage} /><Text style={s.emptyText}>{q ? 'No match.' : 'Scan a leaf to add a plant.'}</Text></Pressable>}

//     <SectionTitle title="Today" action={todayTasks.length ? 'Schedule' : undefined} onAction={() => router.push('/schedule')} />
//     {todayTasks.length ? todayTasks.slice(0, 4).map((task, index) => <FadeIn key={`${task.planId}-${task.id}`} delay={160 + index * 60}><PressScale accessibilityRole="button" scaleTo={0.98} onPress={() => router.push({ pathname: '/care-plan', params: { id: task.planId } })} style={s.task}>
//       <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: !!task.done }} accessibilityLabel={task.task} hitSlop={8} onPress={() => void toggleSlot(task.planId, task.id)}><PopIn key={task.done ? 'on' : 'off'}><View style={[s.check, task.done && s.checkOn]}>{task.done ? <Icon name="checkmark" size={14} color="#fff" /> : null}</View></PopIn></Pressable>
//       <Text style={s.taskTime}>{formatTime(task.time)}</Text>
//       <View style={{ flex: 1 }}><Text style={[s.taskText, task.done && s.done]} numberOfLines={1}>{task.task}</Text><Text style={s.taskPlant}>{task.plant}</Text></View>
//       <Icon name="chevron-forward" size={16} color={theme.muted} />
//     </PressScale></FadeIn>) : <View style={s.empty}><Icon name="sunny-outline" size={24} color={theme.sage} /><Text style={s.emptyText}>Nothing to do today.</Text></View>}
//   </Page>;
// }

// const s = StyleSheet.create({
//   header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4, marginBottom: 12 },
//   hello: { fontFamily: font.bold, letterSpacing: -0.3, fontSize: type.display, color: theme.text },
//   sub: { color: theme.muted, fontFamily: font.regular, fontSize: type.body, marginTop: 4 },
//   check: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: theme.sage, alignItems: 'center', justifyContent: 'center' },
//   checkOn: { backgroundColor: theme.primary, borderColor: theme.primary },
//   done: { color: theme.muted, textDecorationLine: 'line-through' },
//   streakCard: { backgroundColor: theme.surface, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 12, ...shadow },
//   search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.surface, borderRadius: 16, paddingHorizontal: 12, minHeight: 42, marginBottom: 14, ...shadow },
//   searchInput: { flex: 1, fontFamily: font.regular, fontSize: type.body, color: theme.text, paddingVertical: 10 },
//   error: { color: theme.danger, fontFamily: font.regular, fontSize: type.small, marginBottom: 12 },
//   plantList: { gap: 10, paddingBottom: 10, paddingRight: 8, marginBottom: 8 },
//   plantCard: { width: 132, backgroundColor: theme.surface, borderRadius: 18, padding: 8, ...shadow },
//   plantImage: { height: 110, borderRadius: 14, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 10 },
//   plantName: { fontFamily: font.semibold, color: theme.text, fontSize: type.body },
//   plantMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 4 },
//   plantCrop: { color: theme.muted, fontFamily: font.regular, fontSize: type.small, flexShrink: 1 },
//   task: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.surface, borderRadius: 14, padding: 11, marginBottom: 8, ...shadow },
//   taskTime: { backgroundColor: theme.primarySoft, color: theme.primary, fontFamily: font.bold, fontSize: type.small, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, overflow: 'hidden' },
//   taskText: { color: theme.text, fontSize: type.body, fontFamily: font.medium },
//   taskPlant: { color: theme.muted, fontFamily: font.regular, fontSize: type.small, marginTop: 2 },
//   empty: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 20, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.border, marginBottom: 16 },
//   emptyText: { flex: 1, color: theme.muted, fontFamily: font.regular, fontSize: type.small },
// });

import { useCallback, useEffect, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { listBackups } from '../services/storage/backup';
import PersistedPhoto from '../components/PersistedPhoto';
import { Dialog, FadeIn, PopIn, PressScale, useReducedMotion } from '../components/Motion';
import { Icon, Page, Progress, RoundButton, SectionTitle, type IconName } from '../components/Ui';
import { useWelcomeSeen } from '../services/onboarding/welcome';
import { useLocalStore } from '../services/storage/LocalStore';
import { formatTime } from '../services/routine/schedule';
import { currentStreak, isKeySlot, scheduleDays } from '../services/routine/streak';
import { FLAME, weekWindow } from '../components/Streak';
import { useToggleSlot } from '../services/routine/useToggleSlot';
import { cropIcon } from '../utils/crops';
import { greetingFor } from '../utils/dates';
import { livePlans } from '../services/storage/planUpdates';
import WeatherCard, { useForecast } from '../components/WeatherCard';
import { skipForRain } from '../services/weather/advice';
import { font, isDark, shadow, theme, type, statusColors, themed } from '../theme';
import { effective } from '../services/feedback/corrections';
import { useThemeVersion } from '../useThemeVersion';
import { dateLocale, t } from '../i18n';

const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Feature shortcuts under the main scan action (LeafAid-style flow: one big action, then easy entry points). */
const features: { icon: IconName; label: string; path: '/guide' | '/crops' | '/gallery' }[] = [
  { icon: 'book-outline', label: 'Disease Guide', path: '/guide' },
  { icon: 'leaf-outline', label: 'Supported Plants', path: '/crops' },
  { icon: 'images-outline', label: 'Gallery', path: '/gallery' },
];
const greeting = () => greetingFor(new Date().getHours());

/** First-time hint under the scan button: a bouncing arrow and three words. */
function StartHint() {
  const reduced = useReducedMotion();
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(y, { toValue: -6, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(y, { toValue: 0, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [y, reduced]);
  return <View style={s.hint}>
    <Animated.View style={{ transform: [{ translateY: y }] }}><Icon name="arrow-up" size={20} color={theme.primary} /></Animated.View>
    <Text style={s.hintText}>{t('Start here: tap to scan a leaf')}</Text>
  </View>;
}

export default function Home() {
  // Android drops a Text's strikethrough when only its colour changes, so ticked rows are redrawn on a theme switch.
  const themeKey = useThemeVersion();
  const { data, error } = useLocalStore();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const plants = data.plants.filter((plant) => !q || plant.name.toLowerCase().includes(q) || plant.crop.toLowerCase().includes(q));
  const today = todayIso();
  const todayTasks = livePlans(data).flatMap((plan) => (plan.schedule?.slots ?? []).filter((slot) => slot.date === today).map((slot) => ({ ...slot, planId: plan.id, plant: data.plants.find((p) => p.id === plan.plantId)?.name ?? 'Plant' }))).sort((a, b) => a.time - b.time);

  const toggleSlot = useToggleSlot();
  const forecast = useForecast();
  const carePlants = [...new Set(livePlans(data).filter((plan) => plan.schedule?.slots.length).map((plan) => data.plants.find((p) => p.id === plan.plantId)?.name).filter((name): name is string => !!name))];
  // When today is free, the next upcoming step is shown instead, so the Home page is never a dead end.
  const nextTask = livePlans(data).flatMap((plan) => (plan.schedule?.slots ?? []).filter((slot) => slot.date > today && !slot.done).map((slot) => ({ ...slot, plant: data.plants.find((p) => p.id === plan.plantId)?.name ?? 'Plant' })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.time - b.time)[0];
  const allDays = scheduleDays(livePlans(data).flatMap((plan) => plan.schedule?.slots ?? []), today);
  const streak = currentStreak(allDays, today);
  const week = weekWindow(allDays, today);
  // Fit the page to the phone: short screens show fewer tasks and smaller plant cards.
  const { height } = useWindowDimensions();
  const compact = height < 760;
  const maxTasks = compact ? 2 : 3;
  const imageH = compact ? 64 : 80;
  const shownTasks = todayTasks.filter((task) => !task.done).concat(todayTasks.filter((task) => task.done)).slice(0, maxTasks);
  const doneToday = todayTasks.filter((task) => task.done).length;
  const allDone = todayTasks.length > 0 && doneToday === todayTasks.length;
  // Celebrate the moment the last step of the day is ticked (not when Home opens with everything already done).
  const [celebrate, setCelebrate] = useState(false);
  const [lastDone, setLastDone] = useState(allDone);
  if (allDone !== lastDone) { setLastDone(allDone); if (allDone) setCelebrate(true); }
  // A one-line "No backup yet" hint under the header while the user has saved something but never made a backup.
  const [hasBackup, setHasBackup] = useState<boolean | null>(null);
  useFocusEffect(useCallback(() => { listBackups().then((list) => setHasBackup(list.length > 0)).catch(() => undefined); }, []));
  const noBackup = hasBackup === false && data.plants.length + data.diagnoses.length > 0;

  const welcomeSeen = useWelcomeSeen();
  if (welcomeSeen === false) return <Redirect href="/welcome" />;

  return <Page tab="home">
    <View style={s.header}>
      <View style={{ flex: 1 }}><Text style={s.hello} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{t(greeting())}</Text></View>
      {week.length ? <PopIn key={streak}><PressScale accessibilityRole="button" accessibilityLabel={t('{n}-day streak', { n: streak })} scaleTo={0.94} onPress={() => router.push('/schedule')} style={[s.streakPill, streak > 0 && s.streakPillOn]}>
        <Icon name={streak ? 'flame' : 'flame-outline'} size={18} color={FLAME} />
        <Text style={s.streakText}>{t('{n}-day streak', { n: streak })}</Text>
      </PressScale></PopIn> : null}
      <RoundButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
    </View>
    {noBackup ? <FadeIn><Pressable accessibilityRole="button" accessibilityLabel="No backup yet. Open Settings to back up." onPress={() => router.push('/settings')} style={({ pressed }) => [s.backupHint, pressed && { opacity: 0.7 }]}>
      <Icon name="alert-circle" size={16} color={theme.warning} /><Text style={s.backupHintText}>No backup yet</Text><Icon name="chevron-forward" size={14} color={theme.warning} />
    </Pressable></FadeIn> : null}

    <FadeIn><PressScale accessibilityRole="button" accessibilityLabel={t('Check Plant Health')} scaleTo={0.97} onPress={() => router.push('/scan')} style={s.scanCard}>
      <View style={s.checkIcon}><Icon name="scan" size={26} color={theme.primary} /></View>
      <Text style={s.checkText}>{t('Check Plant Health')}</Text>
      <Icon name="arrow-forward" size={20} color="#fff" />
    </PressScale></FadeIn>
    {data.diagnoses.length === 0 ? <StartHint /> : null}
    <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/welcome', params: { replay: '1' } })} hitSlop={6} style={s.guide}>
      <Icon name="help-circle-outline" size={14} color={theme.muted} /><Text style={s.guideText}>{t('How it works')}</Text>
    </Pressable>
    <View style={s.features}>
      {features.map((item, index) => <FadeIn key={item.path} delay={60 + index * 50} style={{ flex: 1 }}><PressScale accessibilityRole="button" accessibilityLabel={t(item.label)} scaleTo={0.95} onPress={() => router.push(item.path)} style={s.feature}>
        <View style={s.featureIcon}><Icon name={item.icon} size={22} /></View>
        <Text style={s.featureText} numberOfLines={2}>{t(item.label)}</Text>
      </PressScale></FadeIn>)}
    </View>

    {error ? <Text style={s.error}>{error}</Text> : null}
    <WeatherCard forecast={forecast} today={today} plantNames={carePlants} />

    <SectionTitle title={todayTasks.length ? `Today · ${todayTasks.filter((task) => task.done).length}/${todayTasks.length}` : 'Today'} action={todayTasks.length ? 'Schedule' : undefined} onAction={() => router.push('/schedule')} />
    {todayTasks.length ? <View style={s.progressRow}>
      <View style={{ flex: 1 }}><Progress value={doneToday / todayTasks.length} /></View>
      <Text style={[s.progressText, allDone && { color: theme.primary }]}>{allDone ? t('All done today') : t('{done} of {total} done', { done: doneToday, total: todayTasks.length })}</Text>
    </View> : null}
    {todayTasks.length ? <View style={s.taskCard}>{shownTasks.map((task, index) => <FadeIn key={`${task.planId}-${task.id}`} delay={160 + index * 60}><PressScale accessibilityRole="button" scaleTo={0.98} onPress={() => router.push({ pathname: '/care-plan', params: { id: task.planId } })} style={[s.task, index > 0 && s.taskDivider]}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: !!task.done }} accessibilityLabel={task.task} hitSlop={8} onPress={() => void toggleSlot(task.planId, task.id)}><PopIn key={task.done ? 'on' : 'off'}><View style={[s.check, task.done && s.checkOn]}>{task.done ? <Icon name="checkmark" size={14} color="#fff" /> : null}</View></PopIn></Pressable>
      <Text style={s.taskTime}>{formatTime(task.time)}</Text>
      <View style={{ flex: 1 }}><Text key={`t${themeKey}`} style={[s.taskText, task.done && s.done]} numberOfLines={1}>{task.task}</Text><Text style={[s.taskPlant, skipForRain(task, forecast) && !task.done && { color: theme.primary }]}>{skipForRain(task, forecast) && !task.done ? `${task.plant} · ${t('Rain forecast today: you can skip this')}` : task.plant}</Text></View>
      {skipForRain(task, forecast) && !task.done ? <Icon name="rainy-outline" size={15} color={theme.primary} /> : null}
      {isKeySlot(task) ? <Icon name="star" size={14} color={FLAME} /> : null}
    </PressScale></FadeIn>)}
      {todayTasks.length > shownTasks.length ? <Pressable accessibilityRole="button" onPress={() => router.push('/schedule')} style={[s.task, s.taskDivider, { justifyContent: 'center' }]}><Text style={s.more}>{t('+{n} more', { n: todayTasks.length - shownTasks.length })}</Text></Pressable> : null}
    </View> : <Pressable accessibilityRole="button" onPress={() => router.push(nextTask ? '/schedule' : '/scan')} style={s.empty}><Icon name="sunny-outline" size={24} color={theme.sage} /><Text style={s.emptyText}>{nextTask
      ? t('Nothing to do today. Next: {when}, {task} ({plant})', { when: `${new Date(`${nextTask.date}T00:00:00`).toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' })} ${formatTime(nextTask.time)}`, task: nextTask.task, plant: nextTask.plant })
      : t(data.plants.length ? 'Nothing to do today.' : 'Nothing to do today. Scan a leaf to start a care plan.')}</Text></Pressable>}

    <SectionTitle title="My Plants" action={data.plants.length ? 'View All' : undefined} onAction={() => router.navigate('/plants')} />
    {data.plants.length > 3 ? <View style={s.search}>
      <Icon name="search-outline" size={18} color={theme.muted} />
      <TextInput style={s.searchInput} placeholder={t('Search your plants')} placeholderTextColor={theme.muted} value={query} onChangeText={setQuery} />
      {query ? <Pressable accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={8}><Icon name="close-circle" size={18} color={theme.muted} /></Pressable> : null}
    </View> : null}
    {plants.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.plantList}>
      {plants.map((plant, index) => {
        const journalPhoto = data.journal.filter((entry) => entry.plantId === plant.id && entry.photoUri).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.photoUri;
        const plantDiagnoses = data.diagnoses.map(effective).filter((item) => item.plantId === plant.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const latest = plantDiagnoses[0];
        const scanPhoto = plantDiagnoses.find((item) => item.photoUri)?.photoUri;
        const photoUri = journalPhoto ?? scanPhoto;
        return <FadeIn key={plant.id} delay={80 + index * 70}><PressScale accessibilityRole="button" onPress={() => router.push({ pathname: '/journal', params: { plantId: plant.id } })} style={[s.plantCard, { width: compact ? 104 : 116 }, latest && { borderWidth: 2, borderColor: statusColors(latest.status).main }]}>
          <View style={[s.plantImage, { height: imageH }]}>{photoUri ? <PersistedPhoto uri={photoUri} height={imageH} cover /> : <Icon name={cropIcon(plant.crop)} size={compact ? 28 : 32} />}</View>
          <Text style={s.plantName} numberOfLines={1}>{plant.name}</Text>
          <View style={s.plantMeta}><Text style={s.plantCrop} numberOfLines={1}>{t(plant.crop)}</Text></View>
        </PressScale></FadeIn>;
      })}
    </ScrollView> : <Pressable accessibilityRole="button" onPress={() => router.push('/scan')} style={s.empty}><Icon name="add-circle-outline" size={26} color={theme.sage} /><Text style={s.emptyText}>{t(q ? 'No match.' : 'Scan a leaf to add a plant.')}</Text></Pressable>}

    <Dialog visible={celebrate} onClose={() => setCelebrate(false)} icon="trophy" title="All done for today!" message={`You finished all ${todayTasks.length} care ${todayTasks.length === 1 ? 'step' : 'steps'}. Your plants thank you.${streak > 1 ? ` That is a ${streak}-day streak.` : ''}`}
      actions={[{ label: 'Nice!', onPress: () => setCelebrate(false) }, { label: 'See schedule', kind: 'plain', onPress: () => { setCelebrate(false); router.push('/schedule'); } }]} />
  </Page>;
}

const s = themed(() => StyleSheet.create({
  hint: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: -2, marginBottom: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: theme.primarySoft },
  hintText: { fontFamily: font.semibold, fontSize: type.body, color: theme.primary },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 2, marginBottom: 10 },
  hello: { fontFamily: font.bold, letterSpacing: -0.3, fontSize: type.display, color: theme.text },
  scanCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.primary, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10, ...shadow },
  checkIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: theme.surface, alignItems: 'center', justifyContent: 'center' },
  checkText: { flex: 1, color: '#fff', fontFamily: font.bold, fontSize: type.title },
  features: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  feature: { height: 88, alignItems: 'center', gap: 4, backgroundColor: theme.surface, borderRadius: 16, paddingTop: 10, paddingBottom: 6, paddingHorizontal: 4, ...shadow },
  featureIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center' },
  featureText: { fontFamily: font.medium, fontSize: type.small, color: theme.text, textAlign: 'center' },
  sub: { color: theme.muted, fontFamily: font.regular, fontSize: type.body, marginTop: 4 },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: theme.sage, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: theme.primary, borderColor: theme.primary },
  done: { color: theme.muted, textDecorationLine: 'line-through' },
  streakPill: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: theme.surface, ...shadow },
  streakPillOn: { backgroundColor: isDark ? '#3A2A1A' : '#FBEBD9' },
  streakText: { fontFamily: font.semibold, fontSize: type.small, color: theme.text },
  streakCard: { backgroundColor: theme.surface, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 12, ...shadow },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.surface, borderRadius: 16, paddingHorizontal: 12, minHeight: 42, marginBottom: 14, ...shadow },
  searchInput: { flex: 1, fontFamily: font.regular, fontSize: type.body, color: theme.text, paddingVertical: 10 },
  error: { color: theme.danger, fontFamily: font.regular, fontSize: type.small, marginBottom: 12 },
  plantList: { gap: 8, paddingBottom: 8, paddingRight: 8 },
  plantCard: { backgroundColor: theme.surface, borderRadius: 16, padding: 6, ...shadow },
  plantImage: { height: 110, borderRadius: 14, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 6 },
  plantName: { fontFamily: font.semibold, color: theme.text, fontSize: type.body },
  plantMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 4 },
  plantCrop: { color: theme.muted, fontFamily: font.regular, fontSize: type.small, flexShrink: 1 },
  backupHint: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, marginTop: -4, marginBottom: 10, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: theme.warningSoft },
  backupHintText: { fontFamily: font.semibold, fontSize: type.small, color: theme.warning },
  guide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', gap: 4, marginTop: -4, marginBottom: 10, paddingVertical: 2 },
  guideText: { color: theme.muted, fontFamily: font.medium, fontSize: type.small },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  progressText: { fontFamily: font.semibold, fontSize: type.small, color: theme.muted },
  taskCard: { backgroundColor: theme.surface, borderRadius: 16, paddingHorizontal: 12, marginBottom: 8, ...shadow },
  task: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  taskDivider: { borderTopWidth: 1, borderTopColor: theme.border },
  more: { fontFamily: font.medium, fontSize: type.small, color: theme.primary },
  taskTime: { backgroundColor: theme.primarySoft, color: theme.primary, fontFamily: font.bold, fontSize: type.small, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, overflow: 'hidden' },
  taskText: { color: theme.text, fontSize: type.body, fontFamily: font.medium },
  taskPlant: { color: theme.muted, fontFamily: font.regular, fontSize: type.small, marginTop: 2 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 20, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.border, marginBottom: 16 },
  emptyText: { flex: 1, color: theme.muted, fontFamily: font.regular, fontSize: type.small },
}));