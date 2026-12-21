// import { useCallback, useEffect, useRef, useState } from 'react';
// import { Animated, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
// import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
// import GuidanceMarkdown from '../components/GuidanceMarkdown';
// import PlantGrowthLoader from '../components/PlantGrowthLoader';
// import { Banner, Button, Card, Choice, Icon, Info, LeafArt, Page, Pill, RoundButton, ui, type IconName } from '../components/Ui';
// import { displayCondition, labelsFor, type LabelOption } from '../data/labels';
// import { hasConsent } from '../data/terms';
// import { applyCorrection, effective } from '../services/feedback/corrections';
// import { PopIn, Sheet, useToast } from '../components/Motion';
// import { ApiError } from '../services/api/client';
// import { loadGuidance } from '../services/api/guidance';
// import { useLocalStore } from '../services/storage/LocalStore';
// import PlantPicker from '../components/PlantPicker';
// import { resolvePlant, uid } from '../services/plants/resolve';
// import type { CarePlan, GuidanceMode } from '../types/models';
// import { font, shadow, statusColors, statusTone, theme, type, lineHeight } from '../theme';
// import PersistedPhoto from '../components/PersistedPhoto';

// export default function Result() {
//   const { id, view } = useLocalSearchParams<{ id: string; view?: string }>();
//   return <ResultBody key={id} id={id} viewOnly={view === '1'} />;
// }

// /** viewOnly: opened from History, so it is a record. No new guidance; a linked plan opens directly. */
// function ResultBody({ id, viewOnly }: { id: string; viewOnly: boolean }) {
//   const { data, update } = useLocalStore();
//   const stored = data.diagnoses.find((item) => item.id === id);
//   const diagnosis = stored ? effective(stored) : undefined;
//   const [fixing, setFixing] = useState(false);
//   const [pick, setPick] = useState<LabelOption | null>(null);
//   const [share, setShare] = useState(false);
//   // Turning sharing on first needs the Terms; the switch turns on by itself once the user agrees.
//   const [wantShare, setWantShare] = useState(false);
//   const consented = hasConsent(data.consent);
//   const shareOn = consented && (share || wantShare);
//   // A popup sits above every screen, so hide it while Terms is open and bring it back on return.
//   const reopenFix = useRef(false);
//   const openTerms = () => { reopenFix.current = true; setFixing(false); router.push('/terms'); };
//   useFocusEffect(useCallback(() => { if (reopenFix.current) { reopenFix.current = false; setFixing(true); } }, []));
//   const toggleShare = (on: boolean) => {
//     if (!on) { setShare(false); setWantShare(false); return; }
//     if (consented) setShare(true); else { setWantShare(true); openTerms(); }
//   };
//   const [fixError, setFixError] = useState('');
//   const [guideOpen, setGuideOpen] = useState(false);
//   const [saveOpen, setSaveOpen] = useState(false);
//   const linked = data.plants.find((item) => item.id === stored?.plantId);
//   const [plantName, setPlantName] = useState(linked?.name ?? '');
//   const [plantSel, setPlantSel] = useState(linked?.id ?? '');
//   const [plantErr, setPlantErr] = useState('');
//   const pickPlant = (value: string, pid: string) => { setPlantName(value); setPlantSel(pid); setPlantErr(''); };
//   const toast = useToast();
//   const [mode, setMode] = useState<GuidanceMode | null>(null);
//   const [pending, setPending] = useState<Record<GuidanceMode, boolean>>({ quick: false, advanced: false });
//   const [errors, setErrors] = useState<Partial<Record<GuidanceMode, string>>>({});
//   const controllers = useRef<Partial<Record<GuidanceMode, AbortController>>>({});
//   const inFlight = useRef<Partial<Record<GuidanceMode, boolean>>>({});
//   const fade = useRef(new Animated.Value(1)).current;
//   const guidance = data.guidance.find((item) => item.diagnosisId === id && item.mode === mode);
//   useEffect(() => () => { Object.values(controllers.current).forEach((controller) => controller?.abort()); }, [id]);
//   const choose = async (next: GuidanceMode, retry = false) => {
//     setMode(next); setGuideOpen(true); fade.setValue(0);
//     Animated.timing(fade, { toValue: 1, duration: 210, useNativeDriver: true }).start();
//     if (!diagnosis || inFlight.current[next] || (!retry && data.guidance.some((item) => item.diagnosisId === id && item.mode === next))) return;
//     const controller = new AbortController(); controllers.current[next]?.abort(); controllers.current[next] = controller;
//     inFlight.current[next] = true;
//     setPending((old) => ({ ...old, [next]: true })); setErrors((old) => ({ ...old, [next]: undefined }));
//     try {
//       const value = await loadGuidance(diagnosis, next, controller.signal);
//       if (controller.signal.aborted) return;
//       await update((current) => ({ ...current, guidance: [...current.guidance.filter((item) => item.id !== value.id), value] }));
//     } catch (cause) {
//       if (!controller.signal.aborted) setErrors((old) => ({ ...old, [next]: cause instanceof ApiError ? `${cause.code}: ${cause.message}` : `Could not save guidance: ${String(cause)}` }));
//     } finally { inFlight.current[next] = false; if (!controller.signal.aborted) setPending((old) => ({ ...old, [next]: false })); }
//   };
//   if (!diagnosis) return <Page title="Model Result" back><Banner tone="error" text="Diagnosis not found. Return to Home." /><Button label="Home" icon="home" onPress={() => router.replace('/')} /></Page>;
//   const facts: { icon: IconName; label: string; value: string }[] = [
//     { icon: 'nutrition-outline', label: 'Crop', value: diagnosis.crop },
//     ...(diagnosis.correction ? [{ icon: 'hardware-chip-outline' as IconName, label: 'Model said', value: displayCondition(stored?.condition ?? '') }] : diagnosis.confidence !== undefined ? [{ icon: 'analytics-outline' as IconName, label: diagnosis.isMock ? 'Confidence (mock)' : 'Confidence', value: `${Math.round(diagnosis.confidence * 100)}%` }] : []),
//   ];
//   const tone = statusColors(diagnosis.status);
//   const plans = data.plans.filter((item) => item.diagnosisId === id);
//   const startPlan = async () => {
//     if (!guidance) return;
//     const existing = data.plans.find((item) => item.diagnosisId === id && item.guidanceId === guidance.id);
//     if (existing) { setGuideOpen(false); return router.push({ pathname: '/care-plan', params: { id: existing.id } }); }
//     const chosen = resolvePlant(data, plantName, plantSel, diagnosis.crop);
//     if (!chosen) return setPlantErr('Choose a plant or type a new name.');
//     const plan: CarePlan = { id: uid('plan'), plantId: chosen.plant.id, diagnosisId: id, guidanceId: guidance.id, source: guidance.source, markdown: guidance.markdown, tasks: [], createdAt: new Date().toISOString() };
//     try {
//       await update((old) => ({ ...old, plants: chosen.isNew ? [...old.plants, chosen.plant] : old.plants, diagnoses: old.diagnoses.map((item) => item.id === id ? { ...item, plantId: chosen.plant.id } : item), plans: [...old.plans, plan] }));
//       setGuideOpen(false); router.push({ pathname: '/routine', params: { planId: plan.id, fresh: '1' } });
//     } catch { setPlantErr('Could not save. Try again.'); }
//   };
//   const saveToPlant = async () => {
//     const chosen = resolvePlant(data, plantName, plantSel, diagnosis.crop);
//     if (!chosen) return setPlantErr('Choose a plant or type a new name.');
//     try {
//       await update((old) => ({ ...old, plants: chosen.isNew ? [...old.plants, chosen.plant] : old.plants, diagnoses: old.diagnoses.map((item) => item.id === id ? { ...item, plantId: chosen.plant.id } : item) }));
//       setSaveOpen(false); toast(`Saved to ${chosen.plant.name}`, 'leaf');
//     } catch { setPlantErr('Could not save. Try again.'); }
//   };
//   const openFix = () => { setFixing(true); setPick(null); setFixError(''); setShare(diagnosis.correction?.share ?? false); setWantShare(false); };
//   const saveFix = async () => {
//     if (!pick) return;
//     const condition = displayCondition(pick.condition);
//     try {
//       await update((old) => applyCorrection(old, id, { label: pick.label, condition, status: condition === 'Healthy' ? 'Healthy' : 'Unhealthy', share: shareOn, createdAt: new Date().toISOString() }));
//       setFixing(false); setMode(null); toast('Result corrected');
//     } catch (cause) { setFixError(`Could not save: ${String(cause)}`); }
//   };
//   return <Page back tint={tone.tint} right={viewOnly ? undefined : <RoundButton icon="time-outline" label="History" onPress={() => router.push('/history')} />} hero={<View style={[s.hero, { backgroundColor: tone.soft }]}>
//     <PopIn delay={120}><LeafArt size={140} icon={diagnosis.status === 'Healthy' ? 'leaf' : diagnosis.status === 'Unhealthy' ? 'bug-outline' : 'help-circle-outline'} colors={tone} /></PopIn>
//     <View style={s.heroPill}><Pill label={diagnosis.status} tone={statusTone(diagnosis.status)} icon={diagnosis.status === 'Healthy' ? 'checkmark-circle-outline' : diagnosis.status === 'Unhealthy' ? 'alert-circle-outline' : 'help-circle-outline'} /></View>
//   </View>}>
//     <View style={s.sheet}>
//       <Text style={ui.serifTitle}>{displayCondition(diagnosis.condition)}</Text>
//       <View style={{ height: 14 }} />
//       <View style={s.facts}>{facts.map((fact) => <View key={fact.label} style={s.fact}><View style={[s.factIcon, { backgroundColor: tone.soft }]}><Icon name={fact.icon} size={17} color={tone.main} /></View><Text style={[s.factValue, fact.label === 'Status' && { color: tone.main }]} numberOfLines={1}>{fact.value}</Text><Text style={s.factLabel} numberOfLines={2}>{fact.label}</Text></View>)}</View>
//       <View style={s.fixRow}>
//         {diagnosis.correction ? <Pill label="Corrected by you" tone="neutral" icon="person-outline" /> : <View />}
//         <Pressable accessibilityRole="button" onPress={openFix} hitSlop={8} style={s.fixBtn}><Icon name='create-outline' size={15} color={theme.muted} /><Text style={s.fixText}>{diagnosis.correction ? 'Change' : 'Not right?'}</Text></Pressable>
//       </View>
//     </View>
//     <Sheet visible={guideOpen} onClose={() => setGuideOpen(false)} title={mode === 'advanced' ? 'Advanced care' : 'Quick care'}>
//       {mode && pending[mode] ? <PlantGrowthLoader compact stepMs={380} label={mode === 'advanced' ? 'Preparing advanced guidance…' : 'Loading quick guidance…'} /> : null}
//       {mode && errors[mode] ? <><Banner tone="error" text={errors[mode] ?? ''} /><Button label="Try Again" icon="refresh" onPress={() => void choose(mode, true)} /></> : null}
//       {mode && guidance && !pending[mode] && !errors[mode] ? <><GuidanceMarkdown markdown={guidance.markdown} /><View style={{ height: 12 }} /><PlantPicker plants={data.plants} name={plantName} selectedId={plantSel} error={plantErr} onChange={pickPlant} /><Button label="Start Care Plan" icon="clipboard-outline" color={tone.main} onPress={() => void startPlan()} /></> : null}
//     </Sheet>
//     <Sheet visible={fixing} onClose={() => setFixing(false)} title="What is it?">
//       <View style={[ui.rowWrap, { marginTop: 4 }]}>{labelsFor(diagnosis.crop).map((option) => <Choice key={option.label} label={displayCondition(option.condition)} active={pick?.label === option.label} onPress={() => setPick(option)} />)}</View>
//       <View style={s.shareRow}><View style={{ flex: 1 }}><Text style={s.shareText}>Share photo to improve the model</Text><Pressable accessibilityRole="link" onPress={openTerms} hitSlop={6}><Text style={s.termsLink}>Terms</Text></Pressable></View><Switch value={shareOn} onValueChange={toggleShare} trackColor={{ true: theme.primary, false: theme.border }} thumbColor={theme.surface} /></View>
//       {fixError ? <Banner tone="error" text={fixError} /> : null}
//       <Button label="Save" icon="checkmark" disabled={!pick} onPress={() => void saveFix()} />
//     </Sheet>
//     {viewOnly ? <>
//       {plans.length ? plans.map((plan, i) => <Button key={plan.id} label={plans.length > 1 ? `Open plan ${i + 1}` : "Open plan"} icon="clipboard-outline" color={tone.main} onPress={() => router.push({ pathname: '/care-plan', params: { id: plan.id } })} />)
//         : linked ? <Button label={linked.name} icon="leaf" outline onPress={() => router.push({ pathname: '/journal', params: { plantId: linked.id } })} /> : null}
//     </> : diagnosis.status === 'Unhealthy' ? <>
//       {(['quick', 'advanced'] as const).map((option) => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: mode === option }} onPress={() => void choose(option)} style={[s.option, mode === option && { borderColor: tone.main }]}>
//         <View style={[s.optionIcon, { backgroundColor: mode === option ? tone.main : tone.soft }]}><Icon name={option === 'quick' ? 'flash-outline' : 'sparkles-outline'} size={18} color={mode === option ? '#fff' : tone.main} /></View>
//         <Text style={[s.optionTitle, { flex: 1 }]}>{option === 'quick' ? 'Quick care' : 'Advanced care'}</Text>
//         <Icon name={mode === option ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={mode === option ? tone.main : theme.border} />
//       </Pressable>)}

//     </> : <>
//       <Card style={{ backgroundColor: tone.soft }}><Info>{diagnosis.status === 'Healthy' ? 'Looks healthy. Keep it up!' : 'Not sure. Try a clearer photo.'}</Info></Card>
//       {linked ? <Button label={linked.name} icon="leaf" color={tone.main} onPress={() => router.push({ pathname: '/journal', params: { plantId: linked.id } })} /> : <Button label="Save to plant" icon="leaf-outline" color={tone.main} onPress={() => { setPlantErr(''); setSaveOpen(true); }} />}
//     </>}
//     {viewOnly ? null : <Button label="Scan again" icon="scan-outline" onPress={() => router.replace('/scan')} outline />}
//     <Sheet visible={saveOpen} onClose={() => setSaveOpen(false)} title="Save to plant">
//       <PlantPicker plants={data.plants} name={plantName} selectedId={plantSel} error={plantErr} onChange={pickPlant} />
//       <Button label="Save" icon="checkmark" color={tone.main} onPress={() => void saveToPlant()} />
//     </Sheet>
//   </Page>;
// }
// const s = StyleSheet.create({
//   hero: { height: 190, borderRadius: 24, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
//   heroPill: { position: 'absolute', top: 14, left: 14, right: 14, alignItems: 'center' },
//   sheet: { backgroundColor: theme.surface, borderRadius: 22, padding: 16, marginBottom: 14, ...shadow },
//   metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
//   divider: { width: 1, height: 16, backgroundColor: theme.border, marginHorizontal: 4 },
//   meta: { color: theme.muted, fontFamily: font.regular, fontSize: type.body },
//   facts: { flexDirection: 'row', justifyContent: 'space-between' },
//   fact: { flex: 1, alignItems: 'center', gap: 4 },
//   factIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
//   factValue: { fontFamily: font.semibold, color: theme.text, fontSize: type.small },
//   factLabel: { color: theme.muted, fontFamily: font.regular, fontSize: type.caption, textAlign: 'center' },
//   small: { color: theme.muted, fontFamily: font.regular, fontSize: type.small, lineHeight: lineHeight(type.small) },
//   option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, backgroundColor: theme.surface, borderColor: theme.surface, borderWidth: 1.5, borderRadius: theme.radius, marginBottom: 9, ...shadow },
//   optionIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center' },
//   fixRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
//   fixBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
//   fixText: { color: theme.muted, fontFamily: font.medium, fontSize: type.small },
//   shareRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 10, marginBottom: 6, borderTopWidth: 1, borderColor: theme.border },
//   termsLink: { color: theme.primary, fontFamily: font.semibold, fontSize: type.small, marginTop: 2, textDecorationLine: 'underline' },
//   shareText: { color: theme.text, fontFamily: font.regular, fontSize: type.body },
//   optionTitle: { color: theme.text, fontSize: type.body, fontFamily: font.semibold },
// });

import { useCallback, useEffect, useRef, useState } from 'react';
import { cropIcon } from '../utils/crops';
import { Animated, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import GuidanceMarkdown from '../components/GuidanceMarkdown';
import PlantGrowthLoader from '../components/PlantGrowthLoader';
import { Banner, Button, Card, Choice, Icon, Info, LeafArt, Page, Pill, RoundButton, ui, goBack, goHome, type IconName } from '../components/Ui';
import { cropLabels, displayCondition, labelsFor, type LabelOption } from '../data/labels';
import { hasConsent } from '../data/terms';
import { applyCorrection, effective } from '../services/feedback/corrections';
import { Dialog, PopIn, PressScale, Sheet, useToast } from '../components/Motion';
import { useDeleteScan } from '../services/storage/useUndoableDelete';
import { ApiError } from '../services/api/client';
import { loadGuidance, localQuick } from '../services/api/guidance';
import { severityLabel } from '../services/care/severity';
import { useLocalStore } from '../services/storage/LocalStore';
import PlantPicker from '../components/PlantPicker';
import { resolvePlant, uid } from '../services/plants/resolve';
import type { CarePlan, GuidanceMode } from '../types/models';
import { font, shadow, statusColors, statusTone, theme, type, lineHeight, themed } from '../theme';
import PersistedPhoto from '../components/PersistedPhoto';
import { useThemeVersion } from '../useThemeVersion';
import { t } from '../i18n';
import { apiMessage } from '../services/api/messages';
import { ExplainCard, SecondOpinionCard } from '../components/InsightCards';
import { explainDiagnosis } from '../services/insight/explain';
import { secondOpinionFor } from '../services/insight/secondOpinion';
import { parseLabel } from '../data/labels';
import { L } from '../services/insight/text';

export default function Result() {
  useThemeVersion();
  const { id, view } = useLocalSearchParams<{ id: string; view?: string }>();
  return <ResultBody key={id} id={id} viewOnly={view === '1'} />;
}

/** viewOnly: opened from History, so it is a record. No new guidance; a linked plan opens directly. */
function ResultBody({ id, viewOnly }: { id: string; viewOnly: boolean }) {
  const { data, update } = useLocalStore();
  const stored = data.diagnoses.find((item) => item.id === id);
  const diagnosis = stored ? effective(stored) : undefined;
  const [fixing, setFixing] = useState(false);
  const [pick, setPick] = useState<LabelOption | null>(null);
  const [fixCrop, setFixCrop] = useState('');
  const [condHeight, setCondHeight] = useState(0);
  const [share, setShare] = useState(false);
  // Turning sharing on first needs the Terms; the switch turns on by itself once the user agrees.
  const [wantShare, setWantShare] = useState(false);
  const consented = hasConsent(data.consent);
  const shareOn = consented && (share || wantShare);
  // A popup sits above every screen, so hide it while Terms is open and bring it back on return.
  const reopenFix = useRef(false);
  const openTerms = () => { reopenFix.current = true; setFixing(false); router.push('/terms'); };
  useFocusEffect(useCallback(() => { if (reopenFix.current) { reopenFix.current = false; setFixing(true); } }, []));
  const toggleShare = (on: boolean) => {
    if (!on) { setShare(false); setWantShare(false); return; }
    if (consented) setShare(true); else { setWantShare(true); openTerms(); }
  };
  const [fixError, setFixError] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const linked = data.plants.find((item) => item.id === stored?.plantId);
  const [plantName, setPlantName] = useState(linked?.name ?? '');
  const [plantSel, setPlantSel] = useState(linked?.id ?? '');
  const [plantErr, setPlantErr] = useState('');
  const pickPlant = (value: string, pid: string) => { setPlantName(value); setPlantSel(pid); setPlantErr(''); };
  const toast = useToast();
  const deleteScan = useDeleteScan();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [showHeat, setShowHeat] = useState(false);
  const [mode, setMode] = useState<GuidanceMode | null>(null);
  const [pending, setPending] = useState<Record<GuidanceMode, boolean>>({ quick: false, advanced: false });
  const [errors, setErrors] = useState<Partial<Record<GuidanceMode, string>>>({});
  const controllers = useRef<Partial<Record<GuidanceMode, AbortController>>>({});
  const inFlight = useRef<Partial<Record<GuidanceMode, boolean>>>({});
  const fade = useRef(new Animated.Value(1)).current;
  const guidance = data.guidance.find((item) => item.diagnosisId === id && item.mode === mode);
  // Bahasa Melayu: quick care from the app's own translation of the same record (with the severity steps).
  const shownMarkdown = mode === 'quick' && diagnosis ? localQuick({ label: diagnosis.label, severity: diagnosis.correction ? undefined : stored?.severity })?.markdown : undefined;
  useEffect(() => () => { Object.values(controllers.current).forEach((controller) => controller?.abort()); }, [id]);
  const choose = async (next: GuidanceMode, retry = false) => {
    setMode(next); setGuideOpen(true); fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 210, useNativeDriver: true }).start();
    if (!diagnosis || inFlight.current[next] || (!retry && data.guidance.some((item) => item.diagnosisId === id && item.mode === next))) return;
    const controller = new AbortController(); controllers.current[next]?.abort(); controllers.current[next] = controller;
    inFlight.current[next] = true;
    setPending((old) => ({ ...old, [next]: true })); setErrors((old) => ({ ...old, [next]: undefined }));
    try {
      const value = await loadGuidance(diagnosis, next, controller.signal);
      if (controller.signal.aborted) return;
      await update((current) => ({ ...current, guidance: [...current.guidance.filter((item) => item.id !== value.id), value] }));
    } catch (cause) {
      if (!controller.signal.aborted) setErrors((old) => ({ ...old, [next]: cause instanceof ApiError ? apiMessage(cause.message) : 'Could not save. Try again.' }));
    } finally { inFlight.current[next] = false; if (!controller.signal.aborted) setPending((old) => ({ ...old, [next]: false })); }
  };
  if (!diagnosis) return <Page title="Model Result" back><Banner tone="error" text="Diagnosis not found. Return to Home." /><Button label="Home" icon="home" onPress={goHome} /></Page>;
  const facts: { icon: IconName; label: string; value: string }[] = [
    { icon: cropIcon(diagnosis.crop), label: 'Crop', value: diagnosis.crop },
    ...(stored?.severity && !diagnosis.correction && diagnosis.status !== 'Healthy' ? [{ icon: 'pulse-outline' as IconName, label: 'Severity', value: `${t(severityLabel[stored.severity.level])} · ${Math.round(stored.severity.affectedPercent)}%` }] : []),
    ...(diagnosis.correction ? [{ icon: 'hardware-chip-outline' as IconName, label: 'Model said', value: stored && stored.crop !== diagnosis.crop ? `${stored.crop} · ${displayCondition(stored.condition)}` : displayCondition(stored?.condition ?? '') }] : diagnosis.confidence !== undefined ? [{ icon: 'analytics-outline' as IconName, label: diagnosis.isMock ? 'Confidence (mock)' : stored?.userChoice ? 'AI confidence' : 'Confidence', value: `${Math.round(diagnosis.confidence * 100)}%` }] : []),
  ];
  const tone = statusColors(diagnosis.status);
  const plans = data.plans.filter((item) => item.diagnosisId === id);
  const startPlan = async () => {
    if (!guidance) return;
    const existing = data.plans.find((item) => item.diagnosisId === id && item.guidanceId === guidance.id);
    if (existing) { setGuideOpen(false); return router.push({ pathname: '/care-plan', params: { id: existing.id } }); }
    const chosen = resolvePlant(data, plantName, plantSel, diagnosis.crop);
    if (!chosen) return setPlantErr('Choose a plant or type a new name.');
    const plan: CarePlan = { id: uid('plan'), plantId: chosen.plant.id, diagnosisId: id, guidanceId: guidance.id, source: guidance.source, markdown: shownMarkdown ?? guidance.markdown, tasks: [], createdAt: new Date().toISOString() };
    try {
      await update((old) => ({ ...old, plants: chosen.isNew ? [...old.plants, chosen.plant] : old.plants, diagnoses: old.diagnoses.map((item) => item.id === id ? { ...item, plantId: chosen.plant.id } : item), plans: [...old.plans, plan] }));
      setGuideOpen(false); router.push({ pathname: '/routine', params: { planId: plan.id, fresh: '1' } });
    } catch { setPlantErr('Could not save. Try again.'); }
  };
  const saveToPlant = async () => {
    const chosen = resolvePlant(data, plantName, plantSel, diagnosis.crop);
    if (!chosen) return setPlantErr('Choose a plant or type a new name.');
    try {
      await update((old) => ({ ...old, plants: chosen.isNew ? [...old.plants, chosen.plant] : old.plants, diagnoses: old.diagnoses.map((item) => item.id === id ? { ...item, plantId: chosen.plant.id } : item) }));
      setSaveOpen(false); toast(`Saved to ${chosen.plant.name}`, 'leaf');
    } catch { setPlantErr('Could not save. Try again.'); }
  };
  const openFix = () => { setFixing(true); setPick(null); setFixCrop(diagnosis.crop); setFixError(''); setShare(diagnosis.correction?.share ?? false); setWantShare(false); };
  const saveFix = async () => {
    if (!pick) return;
    const condition = displayCondition(pick.condition);
    try {
      await update((old) => applyCorrection(old, id, { label: pick.label, condition, status: condition === 'Healthy' ? 'Healthy' : 'Unhealthy', share: shareOn, createdAt: new Date().toISOString() }));
      setFixing(false); setMode(null); toast('Result corrected');
    } catch { setFixError('Could not save. Try again.'); }
  };
  return <Page back tint={tone.tint} right={viewOnly ? undefined : <RoundButton showLabel icon="time-outline" label="History" onPress={() => router.push('/history')} />} hero={<View style={[s.hero, { backgroundColor: tone.soft }]}>
    {diagnosis.photoUri
      ? <PersistedPhoto uri={showHeat && stored?.heatmap ? stored.heatmap : diagnosis.photoUri} height={190} cover />
      : <PopIn delay={120}><LeafArt size={140} icon={diagnosis.status === 'Healthy' ? 'leaf' : diagnosis.status === 'Unhealthy' ? 'bug-outline' : 'help-circle-outline'} colors={tone} /></PopIn>}
    {stored?.heatmap && diagnosis.photoUri ? <Pressable accessibilityRole="switch" accessibilityState={{ checked: showHeat }} accessibilityLabel={t('Show where the AI looked')} onPress={() => setShowHeat((on) => !on)} hitSlop={6} style={[s.heatBtn, showHeat && { backgroundColor: tone.main }]}>
      <Icon name={showHeat ? 'eye' : 'eye-outline'} size={15} color={showHeat ? '#fff' : theme.text} /><Text style={[s.heatBtnText, showHeat && { color: '#fff' }]}>{t(showHeat ? 'Photo' : 'AI focus')}</Text>
    </Pressable> : null}
    <View style={s.heroPill}><Pill label={diagnosis.status} tone={statusTone(diagnosis.status)} icon={diagnosis.status === 'Healthy' ? 'checkmark-circle-outline' : diagnosis.status === 'Unhealthy' ? 'alert-circle-outline' : 'help-circle-outline'} /></View>
  </View>}>
    <View style={s.sheet}>
      <View style={s.titleRow}>
        <Text style={[ui.serifTitle, { flex: 1 }]}>{t(displayCondition(diagnosis.condition))}</Text>
        <Pressable accessibilityRole="button" onPress={openFix} hitSlop={8} style={s.fixBtn}><Icon name='create-outline' size={15} color={theme.muted} /><Text style={s.fixText}>{t(diagnosis.correction ? 'Change' : 'Not right?')}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Delete diagnosis')} onPress={() => setConfirmRemove(true)} hitSlop={8} style={s.fixBtn}><Icon name="trash-outline" size={15} color={theme.danger} /></Pressable>
      </View>
      <View style={{ height: 14 }} />
      <View style={s.facts}>{facts.map((fact) => <View key={fact.label} style={s.fact}><View style={[s.factIcon, { backgroundColor: tone.soft }]}><Icon name={fact.icon} size={17} color={tone.main} /></View><Text style={[s.factValue, fact.label === 'Status' && { color: tone.main }]} numberOfLines={1}>{t(fact.value)}</Text><Text style={s.factLabel} numberOfLines={2}>{t(fact.label)}</Text></View>)}</View>
      {showHeat && stored?.heatmap ? <View style={s.heatNote}>
        <View style={s.heatScale}>{['#2b4bff', '#22c55e', '#facc15', '#ef4444'].map((c) => <View key={c} style={[s.heatSwatch, { backgroundColor: c }]} />)}</View>
        <Text style={s.heatText}>{t(diagnosis.correction ? 'Red areas are where the AI looked hardest to decide on its own answer (Grad-CAM).' : 'Red areas are where the AI looked hardest to decide (Grad-CAM).')}</Text>
      </View> : null}
      {diagnosis.correction ? <View style={s.fixRow}><Pill label="Corrected by you" tone="neutral" icon="person-outline" /></View> : null}
      {!diagnosis.correction && stored?.userChoice ? <View style={s.fixRow}><Pill label={L('Picked by you', 'Dipilih oleh anda')} tone="neutral" icon="hand-left-outline" /></View> : null}
      {!diagnosis.correction && stored?.userChoice ? <Text style={[s.heatText, { flex: 0, marginTop: 8 }]}>{L('The AI was not sure enough to answer this photo, so this is the guess you chose. Tap "Not right?" to change it.', 'AI tidak cukup pasti untuk menjawab gambar ini, jadi ini tekaan yang anda pilih. Ketik "Not right?" untuk mengubahnya.')}</Text> : null}
    </View>
    {stored && !diagnosis.correction && !stored.userChoice && secondOpinionFor(stored) ? <SecondOpinionCard saved guesses={secondOpinionFor(stored)!} onRetake={() => router.replace('/scan')}
      onPick={viewOnly ? undefined : (label) => { const { condition } = parseLabel(label); const shown = displayCondition(condition); void update((old) => applyCorrection(old, id, { label, condition: shown, status: shown === 'Healthy' ? 'Healthy' : 'Unhealthy', share: false, createdAt: new Date().toISOString() })).then(() => { setMode(null); toast('Result corrected'); }); }} /> : null}
    {stored && !diagnosis.correction && !stored.userChoice ? <ExplainCard reasons={explainDiagnosis(stored)} colour={tone.main} /> : null}
    <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/chat', params: { id } })} style={[s.chatBtn, { borderColor: tone.main }]}>
      <View style={[s.optionIcon, { backgroundColor: tone.soft, width: 38, height: 38 }]}><Icon name="chatbubbles-outline" size={19} color={tone.main} /></View>
      <View style={{ flex: 1 }}><Text style={s.chatTitle}>{L('Ask about this leaf', 'Tanya tentang daun ini')}</Text><Text style={s.optionHint}>{L('Leaf chat in English or BM, based on this scan', 'Sembang daun dalam BM atau Inggeris, berdasarkan imbasan ini')}</Text></View>
      <Icon name="arrow-forward" size={16} color={tone.main} />
    </Pressable>
    <Sheet visible={guideOpen} onClose={() => setGuideOpen(false)} title={mode === 'advanced' ? 'Advanced care' : 'Quick care'}>
      {mode && pending[mode] ? <PlantGrowthLoader compact stepMs={380} label={mode === 'advanced' ? 'Preparing advanced guidance…' : 'Loading quick guidance…'} /> : null}
      {mode && errors[mode] ? <><Banner tone="error" text={errors[mode] ?? ''} /><Button label="Try Again" icon="refresh" onPress={() => void choose(mode, true)} /></> : null}
      {mode && guidance && !pending[mode] && !errors[mode] ? <><View style={[s.guideHead, { backgroundColor: tone.soft }]}>
        <View style={[s.guideHeadIcon, { backgroundColor: tone.main }]}><Icon name={mode === 'advanced' ? 'sparkles' : 'flash'} size={18} color="#fff" /></View>
        <View style={{ flex: 1 }}><Text style={s.guideHeadTitle}>{t(displayCondition(diagnosis.condition))} · {t(diagnosis.crop)}</Text><Text style={s.guideHeadSub} numberOfLines={1}>{t(mode === 'advanced' ? 'AI care plan' : 'Treatment steps')}{guidance.source ? ` · ${t(guidance.source)}` : ''}</Text></View>
      </View><GuidanceMarkdown markdown={shownMarkdown ?? guidance.markdown} /><View style={{ height: 12 }} /><PlantPicker plants={data.plants} name={plantName} selectedId={plantSel} error={plantErr} onChange={pickPlant} /><Button label="Start Care Plan" icon="clipboard-outline" color={tone.main} onPress={() => void startPlan()} /></> : null}
    </Sheet>
    <Sheet visible={fixing} onClose={() => setFixing(false)} title="What is it?">
      <Text style={[ui.label, s.fixHeading]}>{t('Plant')}</Text>
      <View style={ui.rowWrap}>{Object.keys(cropLabels).map((crop) => <Choice key={crop} label={crop} icon={cropIcon(crop)} active={fixCrop === crop} onPress={() => { setFixCrop(crop); setPick(null); }} />)}</View>
      <Text style={[ui.label, s.fixHeading]}>{t('Condition')}</Text>
      {/* Fixed height: as tall as the longest crop's list (measured off-screen), so the sheet does not jump when the crop changes. */}
      <View>
        <View style={[ui.rowWrap, { minHeight: condHeight }]}>{labelsFor(fixCrop || diagnosis.crop).map((option) => <Choice key={option.label} label={displayCondition(option.condition)} active={pick?.label === option.label} onPress={() => setPick(option)} />)}</View>
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.measure}>
          {Object.keys(cropLabels).map((crop) => <View key={crop} style={[ui.rowWrap, s.measureRow]} onLayout={(e) => { const h = Math.ceil(e.nativeEvent.layout.height); setCondHeight((old) => Math.max(old, h)); }}>{labelsFor(crop).map((option) => <Choice key={option.label} label={displayCondition(option.condition)} active={false} onPress={() => {}} />)}</View>)}
        </View>
      </View>
      <View style={s.shareRow}><View style={{ flex: 1 }}><Text style={s.shareText}>{t('Share photo to improve the model')}</Text><Pressable accessibilityRole="link" onPress={openTerms} hitSlop={6}><Text style={s.termsLink}>{t('Terms')}</Text></Pressable></View><Switch value={shareOn} onValueChange={toggleShare} trackColor={{ true: theme.primary, false: theme.border }} thumbColor={theme.surface} /></View>
      {fixError ? <Banner tone="error" text={fixError} /> : null}
      <Button label="Save" icon="checkmark" disabled={!pick} onPress={() => void saveFix()} />
    </Sheet>
    {viewOnly ? <>
      {plans.length ? plans.map((plan, i) => <Button key={plan.id} label={plans.length > 1 ? `Open plan ${i + 1}` : "Open plan"} icon="clipboard-outline" color={tone.main} onPress={() => router.push({ pathname: '/care-plan', params: { id: plan.id } })} />)
        : linked ? <Button label={linked.name} icon="leaf" outline onPress={() => router.push({ pathname: '/journal', params: { plantId: linked.id } })} /> : null}
    </> : diagnosis.status !== 'Healthy' ? <>
      {diagnosis.status === 'Uncertain' ? <Card style={{ backgroundColor: tone.soft }}><Info>{t('Confidence is below 60%, so you can still check care guidance or scan a clearer leaf photo.')}</Info></Card> : null}
      <Text style={[ui.label, s.careLabel]}>{t('Get care guidance')}</Text>
      <View style={s.optionRow}>{(['quick', 'advanced'] as const).map((option) => {
        const on = mode === option;
        const info = option === 'quick'
          ? { icon: 'flash' as IconName, title: 'Quick care', hint: 'Short, proven treatment steps for this disease.', tags: ['Fast', 'Key steps'] }
          : { icon: 'sparkles' as IconName, title: 'Advanced care', hint: 'A fuller plan written by AI for this leaf.', tags: ['AI', 'Detailed'] };
        return <View key={option} style={{ flex: 1 }}><PressScale accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${t(info.title)}. ${t(info.hint)}`} scaleTo={0.97} onPress={() => void choose(option)} style={[s.option, on && { borderColor: tone.main, backgroundColor: tone.soft }]}>
          <View style={s.optionTop}>
            <View style={[s.optionIcon, { backgroundColor: on ? tone.main : tone.soft }]}><Icon name={info.icon} size={22} color={on ? '#fff' : tone.main} /></View>
            <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={on ? tone.main : theme.border} />
          </View>
          <Text style={s.optionTitle}>{t(info.title)}</Text>
          <Text style={s.optionHint}>{t(info.hint)}</Text>
          <View style={s.tagRow}>{info.tags.map((tag) => <Text key={tag} style={[s.tag, { color: tone.main, borderColor: tone.main }]}>{t(tag)}</Text>)}</View>
          <View style={s.optionGo}><Text style={[s.optionGoText, { color: tone.main }]}>{t(on ? 'Open steps' : 'Get steps')}</Text><Icon name="arrow-forward" size={14} color={tone.main} /></View>
        </PressScale></View>;
      })}</View>
    </> : <>
      <Card style={{ backgroundColor: tone.soft }}><Info>{t('Looks healthy. Keep it up!')}</Info></Card>
      {linked ? <Button label={linked.name} icon="leaf" color={tone.main} onPress={() => router.push({ pathname: '/journal', params: { plantId: linked.id } })} /> : <Button label="Save to plant" icon="leaf-outline" color={tone.main} onPress={() => { setPlantErr(''); setSaveOpen(true); }} />}
    </>}
    {viewOnly ? null : <Button label="Scan again" icon="scan-outline" onPress={() => router.replace('/scan')} outline />}
    <Dialog visible={confirmRemove} onClose={() => setConfirmRemove(false)} icon="trash-outline" color={theme.danger} title="Delete this diagnosis?"
      message={`${diagnosis.crop} · ${displayCondition(diagnosis.condition)}. It is removed from History, the plant and the Gallery, together with the care plan and schedule steps made from it.`}
      actions={[
        { label: 'Delete', kind: 'danger', onPress: () => { const target = diagnosis; setConfirmRemove(false); goBack(); void deleteScan(target.id, target.photoUri).catch(() => toast('Could not delete', 'alert-circle')); } },
        { label: 'Cancel', kind: 'plain', onPress: () => setConfirmRemove(false) },
      ]} />
    <Sheet visible={saveOpen} onClose={() => setSaveOpen(false)} title="Save to plant">
      <PlantPicker plants={data.plants} name={plantName} selectedId={plantSel} error={plantErr} onChange={pickPlant} />
      <Button label="Save" icon="checkmark" color={tone.main} onPress={() => void saveToPlant()} />
    </Sheet>
  </Page>;
}
const s = themed(() => StyleSheet.create({
  hero: { height: 190, borderRadius: 24, overflow: 'hidden', backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  heroPill: { position: 'absolute', top: 14, left: 14, right: 14, alignItems: 'center' },
  heatBtn: { position: 'absolute', bottom: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.surface, ...shadow },
  heatBtnText: { fontFamily: font.semibold, fontSize: type.small, color: theme.text },
  heatNote: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  heatScale: { flexDirection: 'row', borderRadius: 4, overflow: 'hidden' },
  heatSwatch: { width: 12, height: 10 },
  heatText: { flex: 1, color: theme.muted, fontFamily: font.regular, fontSize: type.small, lineHeight: lineHeight(type.small) },
  sheet: { backgroundColor: theme.surface, borderRadius: 22, padding: 16, marginBottom: 14, ...shadow },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  divider: { width: 1, height: 16, backgroundColor: theme.border, marginHorizontal: 4 },
  meta: { color: theme.muted, fontFamily: font.regular, fontSize: type.body },
  facts: { flexDirection: 'row', justifyContent: 'space-between' },
  fact: { flex: 1, alignItems: 'center', gap: 4 },
  factIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  factValue: { fontFamily: font.semibold, color: theme.text, fontSize: type.small },
  factLabel: { color: theme.muted, fontFamily: font.regular, fontSize: type.caption, textAlign: 'center' },
  small: { color: theme.muted, fontFamily: font.regular, fontSize: type.small, lineHeight: lineHeight(type.small) },
  careLabel: { marginBottom: 8, marginTop: 2 },
  optionRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  option: { flex: 1, minHeight: 210, padding: 12, backgroundColor: theme.surface, borderColor: theme.surface, borderWidth: 1.5, borderRadius: theme.radius, ...shadow },
  optionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  optionIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center' },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 8 },
  tag: { fontFamily: font.medium, fontSize: type.caption, borderWidth: 1, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, overflow: 'hidden' },
  optionGo: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 },
  optionGoText: { fontFamily: font.semibold, fontSize: type.small },
  guideHead: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 12, marginBottom: 10 },
  guideHeadIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  guideHeadTitle: { fontFamily: font.bold, fontSize: type.body, color: theme.text },
  guideHeadSub: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted, marginTop: 1 },
  fixRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  fixBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingTop: 6 },
  fixText: { color: theme.muted, fontFamily: font.medium, fontSize: type.small },
  fixHeading: { marginTop: 4, marginBottom: 8 },
  measure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  measureRow: { position: 'absolute', left: 0, right: 0, top: 0 },
  shareRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 10, marginBottom: 6, borderTopWidth: 1, borderColor: theme.border },
  termsLink: { color: theme.primary, fontFamily: font.semibold, fontSize: type.small, marginTop: 2, textDecorationLine: 'underline' },
  shareText: { color: theme.text, fontFamily: font.regular, fontSize: type.body },
  optionTitle: { color: theme.text, fontSize: type.title, fontFamily: font.bold },
  chatBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: theme.radius, borderWidth: 1.5, backgroundColor: theme.surface, marginBottom: 14, ...shadow },
  chatTitle: { color: theme.text, fontSize: type.body, fontFamily: font.bold },
  optionHint: { color: theme.muted, fontSize: type.small, fontFamily: font.regular, lineHeight: lineHeight(type.small), marginTop: 2 },
}));
