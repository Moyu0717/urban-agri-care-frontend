import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../src/services/api/client';
import { adaptAdvanced, adaptQuick, quickPath } from '../src/services/api/guidance';
import { parseLocalData } from '../src/services/storage/parse';
import { togglePlanTask } from '../src/services/storage/planUpdates';
import { emptyData } from '../src/types/models';

test('raw model label is encoded as one path segment', () => {
  assert.equal(quickPath('Tomato/Early blight #1'), '/treatments/Tomato%2FEarly%20blight%20%231');
});
const tomatoBlight = {
  crop: 'Tomato', disease: 'Early blight', description: 'A fungal disease.',
  quick_fixes: ['Remove infected lower leaves.', 'Water at the base.'],
  prevention: ['Rotate crops.'],
};
test('quick adapter maps the backend treatment record to Markdown and tasks', () => {
  const quick = adaptQuick({ label: 'Tomato___Early_blight', treatment: tomatoBlight });
  assert.equal(quick.markdown, 'A fungal disease.\n\n## Quick fixes\n- Remove infected lower leaves.\n- Water at the base.\n\n## Prevention\n- Rotate crops.');
  assert.deepEqual(quick.tasks, ['Remove infected lower leaves.', 'Water at the base.']);
  assert.throws(() => adaptQuick({ label: 'x' }), (error) => error instanceof ApiError && error.code === 'format');
  assert.throws(() => adaptQuick({ treatment: { quick_fixes: [7] } }), ApiError);
  assert.throws(() => adaptQuick({ treatment: { description: 'only text', quick_fixes: [], prevention: [] } }), ApiError);
});
test('advanced adapter reads ai_solution and sends a readable disease name', async () => {
  assert.equal(adaptAdvanced({ success: true, disease_analyzed: 'Tomato Early blight', ai_solution: '## Step 1\nPrune.' }), '## Step 1\nPrune.');
  assert.equal(adaptAdvanced({ ai_solution: '### 1\uFE0F\u20E3 Prune 🌱 now' }), '### 1 Prune now');
  assert.throws(() => adaptAdvanced({ markdown: 'old shape' }), ApiError);
  assert.throws(() => adaptAdvanced({ ai_solution: '  ' }), ApiError);
  const { diseaseName } = await import('../src/services/api/guidance');
  assert.equal(diseaseName('Tomato___Early_blight'), 'Tomato Early blight');
  assert.equal(diseaseName('Pepper,_bell___Bacterial_spot'), 'Bell pepper Bacterial spot');
});
test('backend error details and statuses map to distinct error codes', async () => {
  const { errorDetail, errorForStatus } = await import('../src/services/api/client');
  assert.equal(errorDetail('{"detail":"Image must be 10 MB or smaller."}'), 'Image must be 10 MB or smaller.');
  assert.equal(errorDetail('<html>'), undefined);
  assert.equal(errorForStatus(404).code, 'missing');
  assert.equal(errorForStatus(422, 'Not enough leaf').message, 'Not enough leaf');
  assert.equal(errorForStatus(415).code, 'image');
  assert.equal(errorForStatus(503).code, 'unavailable');
  assert.equal(errorForStatus(500).code, 'server');
});
test('diagnose response becomes a stored diagnosis with its quick guidance', async () => {
  const { adaptDiagnosis, toDiagnosis, statusFor, mimeFor } = await import('../src/services/api/diagnose');
  const result = adaptDiagnosis({ success: true, label: 'Tomato___Early_blight', confidence: 0.82, model_version: 'v1', treatment: tomatoBlight, treatment_available: true, message: 'Diagnosis completed.' });
  const { diagnosis, guidance } = toDiagnosis(result, 'scan-1', 'file:///leaf.jpg', '2026-11-18T00:00:00Z');
  assert.deepEqual([diagnosis.crop, diagnosis.condition, diagnosis.status, diagnosis.isMock, diagnosis.photoUri], ['Tomato', 'Early blight', 'Unhealthy', false, 'file:///leaf.jpg']);
  assert.equal(guidance?.id, 'scan-1-quick');
  assert.equal(guidance?.mode, 'quick');
  const none = toDiagnosis(adaptDiagnosis({ label: 'Rice___Leaf_smut', confidence: 0.9, treatment: null, treatment_available: false }), 'scan-2', 'file:///b.png');
  assert.equal(none.guidance, undefined);
  assert.equal(statusFor('Tomato___healthy', 0.85), 'Healthy');
  assert.equal(statusFor('Tomato___healthy', 0.4), 'Uncertain');
  assert.throws(() => adaptDiagnosis({ label: 'Tomato___healthy', confidence: 87 }), ApiError);
  assert.throws(() => adaptDiagnosis({ confidence: 0.5 }), ApiError);
  assert.equal(mimeFor('file:///a/b.PNG'), 'image/png');
});
test('correction labels match the backend treatments.json keys', async () => {
  const { backendLabels, cropLabels, parseLabel } = await import('../src/data/labels');
  assert.equal(backendLabels.length, 29);
  const all = Object.values(cropLabels).flat().map((option) => option.label).sort();
  assert.deepEqual(all, [...backendLabels].sort());
  assert.deepEqual(Object.keys(cropLabels).sort(), ['Bell pepper', 'Chilli', 'Potato', 'Rice', 'Tomato']);
  assert.ok(!(all as string[]).includes('Rice___Leaf_smut'));
  assert.deepEqual(parseLabel('Tomato___Spider_mites Two-spotted_spider_mite'), { crop: 'Tomato', condition: 'Spider mites' });
  assert.deepEqual(parseLabel('Pepper,_bell___healthy'), { crop: 'Bell pepper', condition: 'healthy' });
  assert.equal(cropLabels.Rice[0].condition, 'healthy');
});
test('corrupt or incompatible local data is rejected instead of becoming empty history', () => {
  assert.deepEqual(parseLocalData(JSON.stringify(emptyData())), emptyData());
  assert.throws(() => parseLocalData('{broken'));
  assert.throws(() => parseLocalData(JSON.stringify({ schemaVersion: 2, plants: [] })));
  assert.throws(() => parseLocalData(JSON.stringify({ schemaVersion: 1, plants: [] })));
});

test('rapid task toggles use the latest saved state and keep plant events isolated', () => {
  const initial = emptyData();
  initial.plans = [
    { id: 'plan-a', plantId: 'plant-a', diagnosisId: 'diagnosis-a', guidanceId: 'guide-a', source: 'fixture', markdown: 'care', createdAt: '2026-11-02T00:00:00Z', tasks: [{ id: 'task-a', text: 'Inspect leaf', done: false }] },
    { id: 'plan-b', plantId: 'plant-b', diagnosisId: 'diagnosis-b', guidanceId: 'guide-b', source: 'fixture', markdown: 'care', createdAt: '2026-11-02T00:00:00Z', tasks: [{ id: 'task-b', text: 'Water', done: false }] },
  ];
  const once = togglePlanTask(initial, 'plan-a', 'task-a', '2026-11-02T01:00:00Z', 'event-a');
  assert.equal(once.plans[0].tasks[0].done, true);
  assert.deepEqual(once.journal.map((entry) => [entry.plantId, entry.diagnosisId]), [['plant-a', 'diagnosis-a']]);
  const twice = togglePlanTask(once, 'plan-a', 'task-a', '2026-11-02T01:01:00Z', 'event-b');
  assert.equal(twice.plans[0].tasks[0].done, false);
  assert.equal(twice.plans[1].tasks[0].done, false);
  assert.equal(twice.journal.length, 0);
});

test('routine planner places watering before work and heavier steps on a day off', async () => {
  const { generateSchedule, tasksFromMarkdown, classifyTask, formatTime, defaultRoutine } = await import('../src/services/routine/schedule');
  assert.deepEqual(tasksFromMarkdown('## T\n- **Water** at the base\n1. Apply copper fungicide\ntext'), ['Water at the base', 'Apply copper fungicide']);
  assert.equal(classifyTask('Remove affected lower leaves'), 'prune');
  const monday = new Date(2026, 10, 16); // Monday
  const slots = generateSchedule(['Water at the base', 'Apply copper fungicide'], defaultRoutine, monday);
  const water = slots.filter((slot) => slot.kind === 'water');
  assert.equal(water.length, 7);
  assert.equal(formatTime(water[0].time), '06:50'); // wake 06:30 + 20, before leaving at 08:00
  const treat = slots.filter((slot) => slot.kind === 'treat');
  assert.equal(treat.length, 1);
  assert.equal(new Date(`${treat[0].date}T00:00:00`).getDay(), 6); // first day off (Saturday)
  const nightShift = generateSchedule(['Water at the base'], { ...defaultRoutine, wake: 7 * 60, leave: 7 * 60 + 15 }, monday);
  assert.equal(formatTime(nightShift[0].time), '18:30'); // no time before work, so after getting home
});

test('planner skips heading bullets, keeps a short list and does not schedule earlier today', async () => {
  const { generateSchedule, tasksFromMarkdown, defaultRoutine } = await import('../src/services/routine/schedule');
  assert.deepEqual(tasksFromMarkdown('- **Soil Prep**\n- Climate Control:\n- Daily Checks\n- Water at the base in the morning\n- Remove infected leaves'), ['Water at the base in the morning', 'Remove infected leaves']);
  const many = ['Water at the base', 'Avoid wetting the leaves when watering', 'Check new leaves', 'Inspect stems', 'Apply copper fungicide', 'Spray neem oil', 'Apply sulfur'];
  const kinds = new Set(generateSchedule(many, defaultRoutine, new Date(2026, 10, 16)).map((slot) => slot.task));
  assert.deepEqual([...kinds].sort(), ['Apply copper fungicide', 'Check new leaves', 'Spray neem oil', 'Water at the base']);
  const noon = generateSchedule(['Water at the base'], defaultRoutine, new Date(2026, 10, 16, 12, 0));
  assert.ok(noon.every((slot) => slot.date !== '2026-11-16'));
  const week = generateSchedule(many, defaultRoutine, new Date(2026, 10, 16));
  const perDay = new Map<string, number[]>();
  week.forEach((slot) => perDay.set(slot.date, [...(perDay.get(slot.date) ?? []), slot.time]));
  for (const times of perDay.values()) { assert.ok(times.length <= 3); assert.equal(new Set(times).size, times.length); }
});

test('a user correction replaces the shown result and only shared corrections join the retrain queue', async () => {
  const { applyCorrection, effective, pendingFeedback } = await import('../src/services/feedback/corrections');
  const data = emptyData();
  data.diagnoses = [
    { id: 'd1', label: 'Tomato___Early_blight', crop: 'Tomato', condition: 'Early blight', status: 'Unhealthy', confidence: 0.6, createdAt: '2026-11-15T00:00:00Z', isMock: false },
    { id: 'd2', label: 'Tomato___healthy', crop: 'Tomato', condition: 'healthy', status: 'Healthy', createdAt: '2026-11-15T00:00:00Z', isMock: false },
  ];
  data.guidance = [{ id: 'g1', diagnosisId: 'd1', label: 'Tomato___Early_blight', mode: 'quick', markdown: 'x', source: 's', retrievedAt: '2026-11-15T00:00:00Z', isMock: false }];
  let next = applyCorrection(data, 'd1', { label: 'Tomato___Late_blight', condition: 'Late blight', status: 'Unhealthy', share: true, createdAt: '2026-11-15T01:00:00Z' });
  next = applyCorrection(next, 'd2', { label: 'Tomato___Leaf_Mold', condition: 'Leaf Mold', status: 'Unhealthy', share: false, createdAt: '2026-11-15T01:00:00Z' });
  assert.equal(effective(next.diagnoses[0]).condition, 'Late blight');
  assert.equal(next.guidance.length, 0);
  assert.equal(pendingFeedback(next).length, 0, 'no consent, nothing queued');
  const { TERMS_VERSION } = await import('../src/data/terms');
  next = { ...next, consent: { version: TERMS_VERSION, acceptedAt: '2026-11-15T02:00:00Z' } };
  assert.deepEqual(pendingFeedback(next).map((item) => [item.predictedLabel, item.correctLabel]), [['Tomato___Early_blight', 'Tomato___Late_blight']]);
});

test('streak counts finished days in a row and does not break on an unfinished today', async () => {
  const { currentStreak, scheduleDays } = await import('../src/services/routine/streak');
  const slot = (date: string, done: boolean) => ({ id: `${date}-${done}-${Math.random()}`, date, time: 480, task: 't', reason: 'r', kind: 'water' as const, done });
  const slots = [slot('2026-11-13', true), slot('2026-11-14', false), slot('2026-11-15', true), slot('2026-11-15', true), slot('2026-11-16', true), slot('2026-11-17', false), slot('2026-11-18', false)];
  const days = scheduleDays(slots, '2026-11-17');
  assert.deepEqual(days.map((d) => d.state), ['done', 'missed', 'done', 'done', 'today', 'future']);
  assert.equal(currentStreak(days, '2026-11-17'), 2);
});

test('a day keeps the streak at 60% done, or when every key step is done', async () => {
  const { scheduleDays } = await import('../src/services/routine/streak');
  let n = 0;
  const slot = (date: string, done: boolean, kind: 'water' | 'treat' = 'water', important?: boolean) => ({ id: String(n++), date, time: 480, task: 't', reason: 'r', kind, done, important });
  const slots = [
    // 3 of 5 = 60% → counts
    slot('2026-11-10', true), slot('2026-11-10', true), slot('2026-11-10', true), slot('2026-11-10', false), slot('2026-11-10', false),
    // 1 of 3 but it is the only key step (treatment) → counts
    slot('2026-11-11', true, 'treat'), slot('2026-11-11', false), slot('2026-11-11', false),
    // 1 of 3, key step marked by the user is not done → missed
    slot('2026-11-12', true), slot('2026-11-12', false, 'water', true), slot('2026-11-12', false),
    // a treatment the user unmarked is not a key step → 1 of 3 is missed
    slot('2026-11-13', true, 'treat', false), slot('2026-11-13', false), slot('2026-11-13', false),
  ];
  assert.deepEqual(scheduleDays(slots, '2026-11-20').map((d) => d.state), ['done', 'done', 'missed', 'missed']);
});

test('native upload body is a well-formed multipart file part', async () => {
  const { buildMultipartFile } = await import('../src/services/api/multipart');
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x0d, 0x0a, 0xff, 0xd9]);
  const { body, contentType } = buildMultipartFile('file', bytes, 'leaf.jpg', 'image/jpeg', 'B');
  assert.equal(contentType, 'multipart/form-data; boundary=B');
  const head = '--B\r\nContent-Disposition: form-data; name="file"; filename="leaf.jpg"\r\nContent-Type: image/jpeg\r\n\r\n';
  assert.equal(Buffer.from(body.slice(0, head.length)).toString('latin1'), head);
  assert.deepEqual(body.slice(head.length, head.length + bytes.length), bytes);
  assert.equal(Buffer.from(body.slice(head.length + bytes.length)).toString('latin1'), '\r\n--B--\r\n');
});

test('greeting follows the local hour and late night is not "Good morning"', async () => {
  const { greetingFor } = await import('../src/utils/dates');
  assert.equal(greetingFor(2), 'Still up?');
  assert.equal(greetingFor(4), 'Still up?');
  assert.equal(greetingFor(5), 'Good morning');
  assert.equal(greetingFor(11), 'Good morning');
  assert.equal(greetingFor(12), 'Good afternoon');
  assert.equal(greetingFor(18), 'Good evening');
  assert.equal(greetingFor(23), 'Good evening');
});

test('clear all data removes plants, scans, plans, journal and photos but keeps routine and consent', async () => {
  const { clearedData } = await import('../src/services/storage/cleared');
  const old = { ...emptyData(), plants: [{ id: 'p', name: 'A', crop: 'Tomato', createdAt: '' }], journal: [{ id: 'j', plantId: 'p', kind: 'photo' as const, text: '', createdAt: '', photoUri: 'file:///x.jpg' }], routine: { wake: 1, leave: 2, back: 3, sleep: 4, workDays: [1] }, consent: { version: '1', acceptedAt: '' } };
  const next = clearedData(old);
  assert.deepEqual(next.plants, []); assert.deepEqual(next.journal, []); assert.deepEqual(next.diagnoses, []); assert.deepEqual(next.plans, []);
  assert.deepEqual(next.routine, old.routine); assert.deepEqual(next.consent, old.consent);
});

test('deleting a plant removes its scans, plans and schedule, and orphan plans are hidden', async () => {
  const { removePlantData, livePlans, removeSlot, removeSchedule } = await import('../src/services/storage/planUpdates');
  const slot = (id: string) => ({ id, date: '2026-12-12', time: 600, task: 'Water', reason: '', kind: 'water' as const });
  const plan = (id: string, plantId: string) => ({ id, plantId, diagnosisId: 'd', guidanceId: 'g', source: '', markdown: '', tasks: [], createdAt: '', schedule: { createdAt: '', source: '', slots: [slot('a'), slot('b')] } });
  const data = { ...emptyData(), plants: [{ id: 'p1', name: 'A', crop: 'Tomato', createdAt: '' }, { id: 'p2', name: 'B', crop: 'Rice', createdAt: '' }], plans: [plan('x', 'p1'), plan('y', 'p2'), plan('orphan', 'gone')] };
  assert.deepEqual(livePlans(data).map((p) => p.id), ['x', 'y']);
  const after = removePlantData(data, 'p1');
  assert.deepEqual(after.plans.map((p) => p.id), ['y', 'orphan']);
  // Its scans leave History too, with their guidance and journal entries; other plants' scans stay.
  const scan = (id: string, plantId: string) => ({ id, label: 'x', crop: 'Tomato', condition: 'Early blight', status: 'Unhealthy' as const, createdAt: '', isMock: true, plantId });
  const withScans = { ...data, diagnoses: [scan('d1', 'p1'), scan('d2', 'p2')], guidance: [{ id: 'g1', diagnosisId: 'd1' }, { id: 'g2', diagnosisId: 'd2' }] as unknown as typeof data.guidance, journal: [{ id: 'j', plantId: 'p2', kind: 'task' as const, text: '', createdAt: '', diagnosisId: 'd1' }] };
  const gone = removePlantData(withScans, 'p1');
  assert.deepEqual(gone.diagnoses.map((d) => d.id), ['d2']);
  assert.deepEqual(gone.guidance.map((g) => g.id), ['g2']);
  assert.equal(gone.journal.length, 0);
  assert.deepEqual(livePlans(after).map((p) => p.id), ['y']);
  assert.deepEqual(removeSlot(data, 'x', 'a').plans[0].schedule?.slots.map((s) => s.id), ['b']);
  assert.equal(removeSchedule(data, 'x').plans[0].schedule, undefined);
});

test('deleting a scan also deletes the care plan and schedule made from it', async () => {
  const { removeScan } = await import('../src/services/storage/planUpdates');
  const plan = (id: string, diagnosisId: string) => ({ id, plantId: 'p', diagnosisId, guidanceId: 'g', source: '', markdown: '', tasks: [], createdAt: '', schedule: { createdAt: '', source: '', slots: [{ id: 's', date: '2026-12-12', time: 600, task: 'Water', reason: '', kind: 'water' as const }] } });
  const scan = (id: string) => ({ id, label: 'x', crop: 'Tomato', condition: 'Early blight', status: 'Unhealthy' as const, createdAt: '', isMock: true, plantId: 'p' });
  const data = { ...emptyData(), diagnoses: [scan('d1'), scan('d2')], plans: [plan('x', 'd1'), plan('y', 'd2')] };
  const after = removeScan(data, 'd1');
  assert.deepEqual(after.diagnoses.map((d) => d.id), ['d2']);
  assert.deepEqual(after.plans.map((p) => p.id), ['y']);
});

test('demo data is added next to real data and removed without touching it', async () => {
  const { withDemoData, withoutDemoData, hasDemoData } = await import('../src/services/storage/demoData');
  const real = { ...emptyData(), plants: [{ id: 'p1', name: 'Mine', crop: 'Tomato', createdAt: '' }] };
  const withDemo = withDemoData(real, new Date('2026-12-13T08:00:00'));
  assert.equal(hasDemoData(withDemo), true);
  assert.equal(withDemo.plants.length, 4);
  assert.ok(withDemo.plans.every((plan) => (plan.schedule?.slots.length ?? 0) > 0));
  assert.equal(withDemoData(withDemo).plants.length, 4, 'adding twice does not duplicate');
  assert.deepEqual(withoutDemoData(withDemo), { ...real });
});

test('a backup file round-trips and bad files are refused with a clear message', async () => {
  const { backupJson, parseBackup, backupName } = await import('../src/services/storage/backupFormat');
  const data = { ...emptyData(), plants: [{ id: 'p1', name: 'Mine', crop: 'Tomato', createdAt: '' }] };
  assert.deepEqual(parseBackup(backupJson(data)).data, data);
  assert.deepEqual(parseBackup(JSON.stringify(data)).data, data);
  assert.throws(() => parseBackup('hello'), /not an Urban Agri-Care backup/);
  assert.throws(() => parseBackup('{"data":{"schemaVersion":2}}'), /damaged or from another app/);
  assert.match(backupName(new Date('2026-12-13T02:05:00')), /^urban-agri-care-backup-2026-12-13-020500\.json$/);
});

test('care guidance is split into an intro and sections of numbered steps', async () => {
  const { parseGuidance } = await import('../src/components/guidanceSections');
  const parts = parseGuidance('Early blight is a fungus.\n\n## Quick fixes\n- **Remove:** lower leaves.\n- Water at the base.\n\n## Prevention\n1. Mulch the soil.\nKeep checking weekly.');
  assert.equal(parts.intro, 'Early blight is a fungus.');
  assert.deepEqual(parts.sections.map((s) => s.title), ['Quick fixes', 'Prevention']);
  assert.deepEqual(parts.sections[0].steps, [{ label: 'Remove', text: 'lower leaves.' }, { text: 'Water at the base.' }]);
  assert.equal(parts.sections[1].text, 'Keep checking weekly.');
  assert.equal(parseGuidance('Just one paragraph of advice.').sections.length, 0);
});

test('guidance cleans up AI Markdown: title, numbered headings, tables, notes and rules', async () => {
  const { parseGuidance, splitStep } = await import('../src/components/guidanceSections');
  const md = [
    '**Urban Potato Early Blight – 3-Step Advanced Organic Treatment**', '---',
    'Early blight spreads in *wet* weather.',
    '### 1️⃣ Immediate Containment & Sanitation',
    '- **Remove:** infected leaves.', '- *Note:* Use a fine-mist nozzle.', '- **Soil:** – add composted mulch.',
    '### 2. Organic Fungicide & Microbial Boost', '1. Spray neem oil weekly.', '**Tip:** Spray in the evening.',
    '---', '## Quick Reference (Mobile-Friendly)',
    '| Step | What | When |', '|---|---|---|', '| 1 | **Prune** leaves | Day 1 |', '| 2 | Neem spray | Weekly |',
  ].join('\n');
  const parts = parseGuidance(md);
  assert.equal(parts.title, 'Urban Potato Early Blight – 3-Step Advanced Organic Treatment');
  assert.equal(parts.intro, 'Early blight spreads in wet weather.');
  assert.deepEqual(parts.sections.map((s) => s.title), ['Immediate Containment & Sanitation', 'Organic Fungicide & Microbial Boost', 'Quick Reference (Mobile-Friendly)']);
  assert.deepEqual(parts.sections[0].steps, [{ label: 'Remove', text: 'infected leaves.' }, { label: 'Note', text: 'Use a fine-mist nozzle.' }, { label: 'Soil', text: 'add composted mulch.' }]);
  assert.equal(parts.sections[1].text, 'Tip: Spray in the evening.');
  assert.deepEqual(parts.sections[2].tables, [{ headers: ['Step', 'What', 'When'], rows: [['1', 'Prune leaves', 'Day 1'], ['2', 'Neem spray', 'Weekly']] }]);
  assert.ok(!JSON.stringify(parts).includes('**') && !JSON.stringify(parts).includes('|') && !JSON.stringify(parts).includes('---'));
  assert.deepEqual(splitStep('Water at the base'), { text: 'Water at the base' });
});

test('a 422 for another plant carries its name only', async () => {
  const { errorForStatus, errorPlant } = await import('../src/services/api/client');
  const raw = '{"detail":"This looks like a Mango leaf.","supported":false,"plant":{"common_name":"Mango","scientific_name":"Mangifera indica","family":"Anacardiaceae","confidence":"high"}}';
  const plant = errorPlant(raw);
  assert.deepEqual(plant, { commonName: 'Mango', scientificName: 'Mangifera indica', family: 'Anacardiaceae', confidence: 'high', score: undefined, alternatives: [] });
  const unsure = errorPlant('{"plant":{"common_name":"Hicatee fig","confidence":"medium","score":0.34,"alternatives":[{"common_name":"Mango","scientific_name":"Mangifera indica","score":0.21},{"bad":1}]}}');
  assert.equal(unsure?.score, 0.34);
  assert.deepEqual(unsure?.alternatives, [{ commonName: 'Mango', scientificName: 'Mangifera indica', score: 0.21 }]);
  const error = errorForStatus(422, 'This looks like a Mango leaf.', plant);
  assert.equal(error.code, 'image');
  assert.equal(error.plant?.commonName, 'Mango');
  assert.equal(errorPlant('{"detail":"This doesn\'t look like a plant leaf."}'), undefined);
  assert.equal(errorPlant('<html>'), undefined);
  assert.equal(errorForStatus(500, 'x', plant).plant, undefined);
});
test('the Grad-CAM heatmap from /diagnose is kept with the scan', async () => {
  const { adaptDiagnosis, toDiagnosis, heatmapImage } = await import('../src/services/api/diagnose');
  const image = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const result = adaptDiagnosis({ success: true, label: 'Tomato___Early_blight', confidence: 0.9, heatmap: { image, method: 'grad-cam', grid: [[1]] } });
  assert.equal(result.heatmap, image);
  assert.equal(toDiagnosis(result, 'scan-h', 'file:///leaf.jpg').diagnosis.heatmap, image);
  // Older backends send no heatmap, and anything that is not an image data URL is ignored.
  assert.equal(toDiagnosis(adaptDiagnosis({ label: 'Tomato___healthy', confidence: 0.9 }), 'scan-n', 'file:///l.jpg').diagnosis.heatmap, undefined);
  assert.equal(heatmapImage({ image: 'javascript:alert(1)' }), undefined);
  assert.equal(heatmapImage(null), undefined);
});
test('severity from /diagnose is kept and puts its steps first in the care plan', async () => {
  const { adaptDiagnosis, toDiagnosis } = await import('../src/services/api/diagnose');
  const { adaptSeverity, withSeverity } = await import('../src/services/care/severity');
  const record = { crop: 'Tomato', disease: 'Early blight', description: 'A fungal disease.', quick_fixes: ['Spray copper fungicide.'], prevention: [] };
  const result = adaptDiagnosis({ label: 'Tomato___Early_blight', confidence: 0.9, treatment: record, treatment_available: true, severity: { level: 'severe', affected_percent: 31.4, method: 'colour-segmentation' } });
  const { diagnosis, guidance } = toDiagnosis(result, 'scan-s', 'file:///l.jpg');
  assert.deepEqual(diagnosis.severity, { level: 'severe', affectedPercent: 31.4 });
  assert.ok(guidance?.markdown.startsWith('## Severe infection (about 31% of the leaf)\n- Remove badly affected leaves today'));
  assert.equal(guidance?.tasks?.at(-1), 'Spray copper fungicide.');
  assert.equal(guidance?.tasks?.length, 4);
  // Without severity (healthy leaf or older backend) the plan is as before.
  assert.equal(withSeverity('Plan', undefined), 'Plan');
  assert.equal(adaptSeverity({ level: 'extreme', affected_percent: 5 }), undefined);
  assert.equal(adaptSeverity({ level: 'mild', affected_percent: 140 }), undefined);
  assert.equal(adaptSeverity(null), undefined);
});
test('the schedule checks a severe plant every day and a mild one every 3 days', async () => {
  const { generateSchedule, defaultRoutine } = await import('../src/services/routine/schedule');
  const start = new Date(2026, 11, 14, 5, 0); // a Monday, before any step
  const checks = (level?: 'mild' | 'moderate' | 'severe') => generateSchedule(['Check the plant for new spots.'], defaultRoutine, start, 7, level).length;
  assert.equal(checks('severe'), 7);
  assert.equal(checks('moderate'), 4);
  assert.equal(checks('mild'), 3);
  assert.equal(checks(), 4);
});
test('weather: rain skips watering, humid days warn about fungus', async () => {
  const { adaptForecast, adviceFor, reminderPlan, skipForRain, forecastUrl } = await import('../src/services/weather/advice');
  const forecast = adaptForecast({ daily: { time: ['2026-12-17', '2026-12-18', '2026-12-19'], precipitation_sum: [13.9, 0.2, 1], precipitation_probability_max: [93, 10, 40], relative_humidity_2m_mean: [89, 60, 90], temperature_2m_max: [30, 34, 29], weather_code: [95, 0, 3] } }, 'Your area', false);
  assert.equal(forecast.days.length, 3);
  const water = (date: string) => ({ id: date, date, time: 7 * 60, task: 'Water at the base.', reason: '', kind: 'water' as const });
  assert.equal(skipForRain(water('2026-12-17'), forecast), true);
  assert.equal(skipForRain(water('2026-12-18'), forecast), false);
  assert.equal(skipForRain({ ...water('2026-12-17'), kind: 'inspect' }, forecast), false);
  assert.match(adviceFor(forecast.days[0], ['Tomato 1']).text, /skip watering.*fungus.*Tomato 1/);
  assert.match(adviceFor(forecast.days[1], []).text, /Hot day/);
  assert.match(adviceFor(forecast.days[2], ['A', 'B']).text, /fungus risk\. Check A and B/);
  // Reminders: watering on the 17th (rain) only if the soil is dry, fungus warnings on the 17th and 19th.
  const plan = reminderPlan([water('2026-12-17'), water('2026-12-18'), water('2026-12-19')], forecast, 'Tomato 1', new Date(2026, 11, 16).getTime());
  assert.deepEqual(plan.map((item) => item.body.startsWith('Humid') ? `warn ${item.date.getDate()}` : item.body.startsWith('Rain') ? `if dry ${item.date.getDate()}` : `water ${item.date.getDate()}`), ['warn 17', 'if dry 17', 'water 18', 'warn 19', 'water 19']);
  assert.match(plan[1].body, /Water at the base\. Only if the soil is still dry/);
  // Without a forecast the reminders are as before.
  assert.equal(reminderPlan([water('2026-12-17')], null, 'X', 0).length, 1);
  assert.throws(() => adaptForecast({}, '', true));
  assert.ok(forecastUrl(3.13912345, 101.68712).includes('latitude=3.14&longitude=101.69'));
});
test('Bahasa Melayu: every care record is translated step for step, and screens switch language', async () => {
  const { treatmentsMs } = await import('../src/data/treatmentsMs');
  const { backendLabels } = await import('../src/data/labels');
  for (const label of backendLabels) {
    const record = treatmentsMs[label];
    assert.ok(record && record.description && record.quick_fixes.length && record.prevention.length, label);
  }
  const i18n = await import('../src/i18n');
  const { localQuick } = await import('../src/services/api/guidance');
  const { classifyTask } = await import('../src/services/routine/schedule');
  const { adviceFor } = await import('../src/services/weather/advice');
  try {
    i18n.setLangForTest('ms');
    assert.equal(i18n.t('Take Photo'), 'Ambil Gambar');
    assert.equal(i18n.t('{n}-day streak', { n: 3 }), '3 hari berturut');
    assert.equal(i18n.t('Not in the dictionary'), 'Not in the dictionary');
    const quick = localQuick({ label: 'Tomato___Early_blight', severity: { level: 'severe', affectedPercent: 31 } });
    assert.ok(quick?.markdown.startsWith('## Jangkitan teruk (kira-kira 31% daripada daun)'));
    assert.ok(quick?.markdown.includes('## Rawatan pantas'));
    assert.equal(classifyTask('Sembur fungisid berlabel jika bintik terus merebak.'), 'treat');
    assert.equal(classifyTask('Periksa pokok setiap hari.'), 'inspect');
    assert.match(adviceFor({ date: '2026-12-17', rainMm: 12, rainChance: 90, humidity: 70, tempMax: 30, code: 61 }, []).text, /tak perlu siram/);
    i18n.setLangForTest('en');
    assert.equal(i18n.t('Take Photo'), 'Take Photo');
    assert.equal(localQuick({ label: 'Tomato___Early_blight' }), undefined);
  } finally { i18n.setLangForTest('en'); }
});
test('progress report: one self-contained page with scans, before/after, care and journal', async () => {
  const { buildReportHtml, reportPhotoUris } = await import('../src/services/report/html');
  const data = emptyData();
  data.plants.push({ id: 'p1', name: 'Tomato <1>', crop: 'Tomato', createdAt: '2026-12-01T00:00:00Z' });
  data.diagnoses.push(
    { id: 'd1', plantId: 'p1', label: 'Tomato___Early_blight', crop: 'Tomato', condition: 'Early blight', status: 'Unhealthy', confidence: 0.91, createdAt: '2026-12-01T08:00:00Z', isMock: false, photoUri: 'file:///a.jpg', severity: { level: 'severe', affectedPercent: 31 } },
    { id: 'd2', plantId: 'p1', label: 'Tomato___healthy', crop: 'Tomato', condition: 'healthy', status: 'Healthy', confidence: 0.88, createdAt: '2026-12-14T08:00:00Z', isMock: false, photoUri: 'file:///b.jpg', heatmap: 'data:image/jpeg;base64,AAAA' },
  );
  data.plans.push({ id: 'pl', plantId: 'p1', diagnosisId: 'd1', guidanceId: 'g', source: 'Knowledge base', markdown: '', tasks: [{ id: 't', text: 'Remove spotted leaves', done: true }], createdAt: '2026-12-01T09:00:00Z', schedule: { createdAt: '', source: '', slots: [{ id: 's1', date: '2026-12-02', time: 420, task: 'x', reason: '', kind: 'water', done: true }, { id: 's2', date: '2026-12-03', time: 420, task: 'y', reason: '', kind: 'water' }] } });
  data.journal.push({ id: 'j', plantId: 'p1', kind: 'note', text: 'New leaves look clean & green', createdAt: '2026-12-10T00:00:00Z' });
  assert.deepEqual(reportPhotoUris(data, 'p1'), ['file:///a.jpg', 'file:///b.jpg']);
  const html = buildReportHtml(data, 'p1', { 'file:///a.jpg': 'data:image/jpeg;base64,BBBB', 'file:///b.jpg': 'data:image/jpeg;base64,CCCC' }, new Date('2026-12-16T00:00:00Z'));
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('Tomato &lt;1&gt;'), 'names are escaped');
  assert.ok(html.includes('Before and after') && html.includes('BBBB') && html.includes('CCCC'));
  assert.ok(html.includes('Severe · 31%') && html.includes('91%'));
  assert.ok(html.includes('1 of 2 schedule steps done (50%)'));
  assert.ok(html.includes('New leaves look clean &amp; green'));
  assert.ok(html.includes('AAAA'), 'latest heatmap is shown');
  assert.ok(!html.includes('file:///'), 'no phone file paths in the PDF');
  assert.throws(() => buildReportHtml(data, 'missing', {}));
});
test('weather card: the weather right now is kept apart from the day forecast', async () => {
  const { adaptForecast, describeCode, weatherSignature } = await import('../src/services/weather/advice');
  const daily = { time: ['2026-12-16'], precipitation_sum: [13.9], precipitation_probability_max: [93], relative_humidity_2m_mean: [89], temperature_2m_max: [32], weather_code: [95] };
  const evening = adaptForecast({ current: { time: '2026-12-16T20:15', temperature_2m: 26.6, relative_humidity_2m: 96, precipitation: 0, weather_code: 3 }, hourly: { precipitation_probability: [86, 65, 38] }, daily }, 'Your area', false);
  assert.deepEqual(evening.now, { time: '2026-12-16T20:15', temp: 26.6, humidity: 96, rainingMm: 0, code: 3, rainChanceSoon: 86 });
  // A thunderstorm day that is dry right now reads "Cloudy, not raining", not a rain icon.
  assert.deepEqual(describeCode(3, 0), { label: 'Cloudy, not raining', icon: 'cloudy' });
  assert.equal(describeCode(3, 0.4).icon, 'rainy');
  assert.equal(describeCode(95).icon, 'thunder');
  assert.equal(adaptForecast({ daily }, 'x', true).now, undefined);
  // Reminders are re-set only when the rainy or humid days change.
  assert.equal(weatherSignature(evening), weatherSignature(adaptForecast({ daily }, 'x', true)));
});

test('AI sub-headings in a list are titles, not numbered steps, and layout notes are dropped', async () => {
  const { parseGuidance } = await import('../src/components/guidanceSections');
  const md = ['**Late Blight Plan**', '*Short paragraphs, bullet-style for quick reference.*', 'Spreads in wet weather.', '## 1. Immediate Actions',
    '1. **Water & Humidity Control**', '   - Water at the base.', '2. **Sanitation:**', '   - Remove infected leaves.', '3. Potassium Silicate', '   - Spray every 7 days.'].join('\n');
  const parts = parseGuidance(md);
  assert.equal(parts.intro, 'Spreads in wet weather.');
  assert.deepEqual(parts.sections[0].steps, [
    { text: 'Water & Humidity Control', sub: true }, { text: 'Water at the base.' },
    { text: 'Sanitation', sub: true }, { text: 'Remove infected leaves.' },
    { text: 'Potassium Silicate', sub: true }, { text: 'Spray every 7 days.' },
  ]);
});

test('schedule steps made from guidance carry no Markdown marks', async () => {
  const { tasksFromMarkdown } = await import('../src/services/routine/schedule');
  assert.deepEqual(tasksFromMarkdown('- Apply a biofungicide containing *Trichoderma* spp.\n- Use `neem` oil, see [label](https://x.y).'),
    ['Apply a biofungicide containing Trichoderma spp.', 'Use neem oil, see label.']);
});

test("weather advice follows today's care steps", async () => {
  const { todayAdvice } = await import('../src/services/weather/todayAdvice');
  const wet = { date: '2026-12-22', rainMm: 14, rainChance: 85, humidity: 88, tempMax: 29, code: 61 };
  const steps = [
    { task: 'Water at the base', time: 17 * 60, kind: 'water' as const, plant: 'Test Chilli' },
    { task: 'Spray copper', time: 15 * 60, kind: 'treat' as const, plant: 'Test Tomato' },
  ];
  const lines = todayAdvice(wet, [{ time: '2026-12-22T15:00', temp: 27, code: 61, rainChance: 70 }], steps).map((line) => line.text);
  assert.match(lines[0], /Skip watering Test Chilli today: about 14 mm/);
  assert.match(lines[1], /Rain likely at 15:00 \(70%\): treat Test Tomato/);
  assert.ok(lines.some((line) => /Very humid \(88%\)/.test(line)));
  assert.ok(lines.length <= 4);
  const hot = todayAdvice({ ...wet, rainMm: 0, rainChance: 10, humidity: 60, tempMax: 34 }, [], steps.slice(0, 1)).map((line) => line.text);
  assert.match(hot[0], /Water Test Chilli before 10:00, not 17:00: up to 34°C/);
  assert.match(todayAdvice({ ...wet, rainMm: 0, rainChance: 10, humidity: 60 }, [], []).map((line) => line.text)[0], /Normal day/);
});

test('forecast day tags follow that day\'s care steps', async () => {
  const { dayTags } = await import('../src/services/weather/todayAdvice');
  const wet = { date: '2026-12-23', rainMm: 12, rainChance: 90, humidity: 90, tempMax: 29, code: 63 };
  assert.deepEqual(dayTags(wet, [{ kind: 'water' }, { kind: 'treat' }]).map((tag) => tag.text), ['No watering', 'Treat when dry']);
  assert.deepEqual(dayTags(wet, []).map((tag) => tag.text), ['Check spots']);
  assert.deepEqual(dayTags({ ...wet, rainMm: 0, rainChance: 0, humidity: 50 }, [{ kind: 'water', done: true }]), []);
});
