import type { CarePlan, Diagnosis, Guidance, JournalEntry, LocalData, Plant, Routine, ScheduleSlot } from '../../types/models';
import { defaultRoutine, generateSchedule, tasksFromMarkdown } from '../routine/schedule';

/** Every demo record id starts with this, so demo data can be told apart and removed without touching real data. */
export const DEMO = 'demo-';
export const hasDemoData = (data: LocalData) => data.plants.some((plant) => plant.id.startsWith(DEMO));

const tomatoCare = `Early blight is a fungal disease that starts on older, lower leaves as brown spots with rings.

## Quick fixes
- Remove the lower leaves with spots and throw them away, not in compost.
- Water at the base in the morning so the leaves stay dry.
- Spray a copper fungicide following the label, once a week.
- Check the leaves every two days for new spots.

## Prevention
- Mulch around the plant so soil does not splash onto the leaves.
- Leave space between plants for air to move.`;

const chilliCare = `Leaf curl virus is spread by whiteflies. Leaves curl upwards and the plant grows slowly.

## Quick fixes
- Remove the most curled leaves and any yellow, stunted shoots.
- Spray neem oil under the leaves to control whiteflies.
- Inspect the undersides of leaves for whiteflies every two days.

## Prevention
- Hang yellow sticky traps near the plant.
- Water at the base in the morning.`;

/**
 * Sample plants for a demo or presentation: two sick plants with care plans and a week of steps, one healthy scan,
 * and a few journal notes. Built for "now", so the schedule always starts today.
 */
export function buildDemoData(now = new Date(), routine: Routine = defaultRoutine): Pick<LocalData, 'plants' | 'diagnoses' | 'guidance' | 'plans' | 'journal'> {
  const at = (daysAgo: number, hour = 9) => { const d = new Date(now); d.setDate(d.getDate() - daysAgo); d.setHours(hour, 0, 0, 0); return d.toISOString(); };
  const plants: Plant[] = [
    { id: `${DEMO}plant-tomato`, name: 'Balcony Tomato', crop: 'Tomato', createdAt: at(6) },
    { id: `${DEMO}plant-chilli`, name: 'Kitchen Chilli', crop: 'Chilli', createdAt: at(4) },
    { id: `${DEMO}plant-rice`, name: 'Rice Tray', crop: 'Rice', createdAt: at(2) },
  ];
  const diagnoses: Diagnosis[] = [
    { id: `${DEMO}scan-tomato`, label: 'Tomato___Early_blight', crop: 'Tomato', condition: 'Early blight', status: 'Unhealthy', confidence: 0.91, createdAt: at(6), isMock: true, plantId: plants[0].id },
    { id: `${DEMO}scan-chilli`, label: 'Chilli___Leaf_Curl_Virus', crop: 'Chilli', condition: 'Leaf curl virus', status: 'Unhealthy', confidence: 0.84, createdAt: at(4), isMock: true, plantId: plants[1].id },
    { id: `${DEMO}scan-rice`, label: 'Rice___healthy', crop: 'Rice', condition: 'Healthy', status: 'Healthy', confidence: 0.95, createdAt: at(2), isMock: true, plantId: plants[2].id },
  ];
  const guidance: Guidance[] = [
    { id: `${DEMO}guide-tomato`, diagnosisId: diagnoses[0].id, label: diagnoses[0].label, mode: 'quick', markdown: tomatoCare, source: 'Demo data', retrievedAt: at(6), isMock: true },
    { id: `${DEMO}guide-chilli`, diagnosisId: diagnoses[1].id, label: diagnoses[1].label, mode: 'quick', markdown: chilliCare, source: 'Demo data', retrievedAt: at(4), isMock: true },
  ];
  // Two steps today (one already done), so Home shows progress during a demo whatever the time is.
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const todaySteps: ScheduleSlot[][] = [
    [{ id: `${DEMO}today-0`, date: today, time: Math.max(0, minutes - 60), task: 'Check the leaves for new spots', reason: 'Demo step', kind: 'inspect', done: true, doneAt: now.toISOString() }],
    [{ id: `${DEMO}today-1`, date: today, time: Math.min(23 * 60 + 50, minutes + 60), task: 'Look under the leaves for whiteflies', reason: 'Demo step', kind: 'inspect' }],
  ];
  const plans: CarePlan[] = guidance.map((guide, i) => ({
    id: `${DEMO}plan-${i}`, plantId: plants[i].id, diagnosisId: guide.diagnosisId, guidanceId: guide.id, source: guide.source, markdown: guide.markdown, tasks: [], createdAt: guide.retrievedAt,
    schedule: { createdAt: now.toISOString(), source: 'Demo data', slots: [...todaySteps[i], ...generateSchedule(tasksFromMarkdown(guide.markdown), routine, now).map((slot) => ({ ...slot, id: `${DEMO}${i}-${slot.id}` }))], remind: false, notificationIds: [] },
  }));
  const journal: JournalEntry[] = [
    { id: `${DEMO}note-1`, plantId: plants[0].id, kind: 'note', text: 'Removed three spotted leaves at the bottom.', createdAt: at(5, 18) },
    { id: `${DEMO}note-2`, plantId: plants[0].id, kind: 'note', text: 'No new spots today. Top leaves look green.', createdAt: at(1, 18) },
    { id: `${DEMO}note-3`, plantId: plants[1].id, kind: 'note', text: 'Saw a few whiteflies under the leaves. Sprayed neem.', createdAt: at(3, 19) },
  ];
  return { plants, diagnoses, guidance, plans, journal };
}

/** Adds the demo records next to the user's own (replacing older demo records). */
export function withDemoData(data: LocalData, now = new Date()): LocalData {
  const clean = withoutDemoData(data);
  const demo = buildDemoData(now, data.routine ?? defaultRoutine);
  return { ...clean, plants: [...clean.plants, ...demo.plants], diagnoses: [...clean.diagnoses, ...demo.diagnoses], guidance: [...clean.guidance, ...demo.guidance], plans: [...clean.plans, ...demo.plans], journal: [...clean.journal, ...demo.journal] };
}

/** Removes only the demo records; the user's own plants and scans stay. */
export function withoutDemoData(data: LocalData): LocalData {
  const real = (item: { id: string }) => !item.id.startsWith(DEMO);
  return { ...data, plants: data.plants.filter(real), diagnoses: data.diagnoses.filter(real), guidance: data.guidance.filter(real), plans: data.plans.filter(real), journal: data.journal.filter(real) };
}
