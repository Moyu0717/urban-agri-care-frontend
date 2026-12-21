import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Diagnosis, LocalData } from '../src/types/models';
import { emptyData } from '../src/types/models';
import { setLangForTest } from '../src/i18n';

const scan = (id: string, day: string, extra: Partial<Diagnosis> = {}): Diagnosis => ({ id, label: 'Tomato___Early_blight', crop: 'Tomato', condition: 'Early blight', status: 'Unhealthy', confidence: 0.9, createdAt: `${day}T08:00:00Z`, isMock: false, plantId: 'p1', ...extra });

test('diagnose answer keeps the top guesses and the explanation facts', async () => {
  const { adaptDiagnosis, toDiagnosis, adaptLive } = await import('../src/services/api/diagnose');
  const r = adaptDiagnosis({ label: 'Tomato___Early_blight', confidence: 0.62, top_predictions: [{ label: 'Tomato___Early_blight', confidence: 0.62 }, { label: 'Tomato___Target_Spot', confidence: 0.3 }, { label: 'x', confidence: 7 }],
    explanation: { focus_area: 'top-left', focus_spread: 'focused', on_leaf_percent: 91, on_symptoms_percent: 70, symptom_colour: 'brown' } });
  assert.deepEqual(r.alternatives, [{ label: 'Tomato___Target_Spot', confidence: 0.3 }]);
  assert.deepEqual(r.explanation, { focusArea: 'top-left', focusSpread: 'focused', onLeafPercent: 91, onSymptomsPercent: 70, symptomColour: 'brown' });
  assert.equal(adaptDiagnosis({ label: 'Tomato___healthy', confidence: 0.9, explanation: { focus_area: 'nowhere' } }).explanation, undefined);
  const { diagnosis } = toDiagnosis(r, 's1', 'file:///a.jpg');
  assert.equal(diagnosis.alternatives?.[0].label, 'Tomato___Target_Spot');
  assert.equal(adaptLive({ status: 'ok', label: 'Rice___Brown_Spot', confidence: 0.8, top_predictions: [] }).label, 'Rice___Brown_Spot');
  assert.deepEqual(adaptLive({ status: 'retake', retake_tips: ['blurry', 'x', 'too_dark'] }).tips, ['blurry', 'too_dark']);
  assert.equal(adaptLive({ status: 'not_sure', top_predictions: [{ label: 'a___b', confidence: 0.4 }, { label: 'a___c', confidence: 0.3 }] }).candidates.length, 2);
  assert.throws(() => adaptLive({ status: 'weird' }));
});

test('a not-sure 422 carries the two guesses for the second opinion', async () => {
  const { errorCandidates, errorForStatus } = await import('../src/services/api/client');
  const raw = JSON.stringify({ detail: 'not sure', second_opinion: [{ label: 'Tomato___Early_blight', confidence: 0.41 }, { label: 'Tomato___Target_Spot', confidence: 0.33 }] });
  const c = errorCandidates(raw);
  assert.equal(c?.length, 2);
  assert.equal(errorForStatus(422, 'not sure', undefined, c).candidates?.[1].label, 'Tomato___Target_Spot');
  assert.equal(errorCandidates('{"detail":"x"}'), undefined);
});

test('the AI explains itself in plain words, in English and BM', async () => {
  const { explainDiagnosis } = await import('../src/services/insight/explain');
  setLangForTest('en');
  const reasons = explainDiagnosis({ label: 'Tomato___Early_blight', confidence: 0.88, severity: { level: 'moderate', affectedPercent: 14 },
    alternatives: [{ label: 'Tomato___Target_Spot', confidence: 0.07 }], explanation: { focusArea: 'top-left', focusSpread: 'focused', onLeafPercent: 95, onSymptomsPercent: 72, symptomColour: 'brown' } });
  assert.match(reasons[0], /rings like a target/);
  assert.match(reasons.join(' '), /top left/);
  assert.match(reasons.join(' '), /brown, damaged tissue/);
  assert.match(reasons.join(' '), /88% sure.*Target spot at 7%/);
  setLangForTest('ms');
  assert.match(explainDiagnosis({ label: 'Tomato___healthy', confidence: 0.95 })[0], /hijau sekata/);
  setLangForTest('en');
  assert.match(explainDiagnosis({ label: 'Rice___Leaf_Blast', explanation: { focusArea: 'center', focusSpread: 'wide', onLeafPercent: 30 } }).join(' '), /background/);
});

test('second opinion shows when the model is unsure and says which photo to take next', async () => {
  const { secondOpinionFor, nextPhotoTip } = await import('../src/services/insight/secondOpinion');
  assert.equal(secondOpinionFor({ label: 'Tomato___Early_blight', confidence: 0.92, alternatives: [{ label: 'Tomato___Target_Spot', confidence: 0.05 }] }), undefined);
  assert.equal(secondOpinionFor({ label: 'Tomato___Early_blight', confidence: 0.6, alternatives: [{ label: 'Tomato___Target_Spot', confidence: 0.3 }] })?.[1].label, 'Tomato___Target_Spot');
  assert.match(nextPhotoTip('Tomato___Early_blight', 'Potato___Early_blight'), /whole leaf/);
  assert.match(nextPhotoTip('Tomato___Spider_mites Two-spotted_spider_mite', 'Tomato___Leaf_Mold'), /underside/);
  assert.match(nextPhotoTip('Tomato___Early_blight', 'Tomato___healthy'), /most spots/);
});

test('recovery timeline sees healing and worsening between rescans', async () => {
  const { recoveryTimeline, scanScore } = await import('../src/services/insight/health');
  assert.equal(scanScore({ status: 'Healthy' }), 100);
  assert.equal(scanScore({ status: 'Unhealthy', severity: { level: 'moderate', affectedPercent: 15 } }), 55);
  const healing = recoveryTimeline([scan('a', '2026-12-01', { severity: { level: 'moderate', affectedPercent: 18 } }), scan('b', '2026-12-13', { severity: { level: 'mild', affectedPercent: 6 } })], 'p1');
  assert.equal(healing.trend, 'healing');
  assert.match(healing.summary, /down from 18% to 6% in 12 days/);
  const worse = recoveryTimeline([scan('a', '2026-12-01', { severity: { level: 'mild', affectedPercent: 5 } }), scan('b', '2026-12-04', { severity: { level: 'severe', affectedPercent: 30 } })], 'p1');
  assert.equal(worse.trend, 'worsening');
  assert.equal(recoveryTimeline([scan('a', '2026-12-01')], 'p1').trend, 'new');
  assert.equal(recoveryTimeline([scan('a', '2026-12-01'), scan('b', '2026-12-05', { status: 'Healthy', label: 'Tomato___healthy', condition: 'healthy' })], 'p1').summary.startsWith('Healed'), true);
});

test('leaf health score combines the scan, trend and care streak', async () => {
  const { plantHealthScore } = await import('../src/services/insight/health');
  const now = Date.parse('2026-12-14T08:00:00Z');
  const base: LocalData = { ...emptyData(), diagnoses: [scan('a', '2026-12-01', { severity: { level: 'moderate', affectedPercent: 18 } }), scan('b', '2026-12-13', { severity: { level: 'mild', affectedPercent: 6 } })] };
  assert.equal(plantHealthScore(emptyData(), 'p1', '2026-12-14', now), undefined);
  const noPlan = plantHealthScore(base, 'p1', '2026-12-14', now)!;
  assert.deepEqual([noPlan.leaf, noPlan.trend, noPlan.care], [37, 20, 10]);
  const slots = ['2026-12-12', '2026-12-13', '2026-12-14'].map((date, i) => ({ id: `s${i}`, date, time: 480, task: 'Water', reason: '', kind: 'water' as const, done: true }));
  const withPlan = plantHealthScore({ ...base, plans: [{ id: 'pl', plantId: 'p1', diagnosisId: 'b', guidanceId: 'g', source: '', markdown: '', tasks: [], createdAt: '2026-12-12T00:00:00Z', schedule: { createdAt: '', source: '', slots } }] }, 'p1', '2026-12-14', now)!;
  assert.equal(withPlan.care, 26);
  assert.equal(withPlan.score, 37 + 20 + 26);
  assert.equal(withPlan.band, 'thriving');
  const old = plantHealthScore(base, 'p1', '2027-01-10', Date.parse('2027-01-10T08:00:00Z'))!;
  assert.equal(old.stale, 14);
});

test('leaf chat only takes questions about the leaf', async () => {
  const { classifyQuestion } = await import('../src/services/chat/topic');
  for (const q of ['Can I still eat the tomatoes?', 'Is the fruit safe?', 'When can I harvest?', 'Boleh saya makan buah cili ini?', 'How do I cook these leaves?', 'Is it safe to eat the leaves?']) assert.equal(classifyQuestion(q), 'fruit', q);
  for (const q of ['Who is the president?', 'Solve this math homework']) assert.equal(classifyQuestion(q), 'off_topic', q);
  for (const q of ['How fast does it spread?', 'What is eating my leaves?', 'Kenapa daun jadi kuning?', 'Ulat makan daun saya', 'Should I use neem oil?']) assert.equal(classifyQuestion(q), 'on_topic', q);
  assert.equal(classifyQuestion('hello'), 'unclear');
});

test('leaf chat refuses fruit questions politely and answers offline from the care guidance', async () => {
  const { askLeafChat, offlineAnswer } = await import('../src/services/chat/leafChat');
  setLangForTest('en');
  const diagnosis = { label: 'Tomato___Early_blight', confidence: 0.9 };
  const fruit = await askLeafChat({ diagnosis, guidance: '', question: 'Can I eat the tomatoes?', history: [] });
  assert.equal(fruit.offTopic, true);
  assert.match(fruit.content, /leaves, not fruit/);
  setLangForTest('ms');
  assert.match((await askLeafChat({ diagnosis, guidance: '', question: 'Siapa presiden Amerika? Who is the president', history: [] })).content, /^Saya hanya boleh menjawab/);
  setLangForTest('en');
  const guidance = '## Quick fixes\n- Remove infected lower leaves and bin them.\n- Water at the base in the morning.';
  assert.match(offlineAnswer('How should I water it?', guidance), /Water at the base/);
});

test('a retake answer carries tips on what to change', async () => {
  const { errorTips, errorForStatus } = await import('../src/services/api/client');
  const raw = JSON.stringify({ detail: 'not sure', retake_tips: ['too_dark', 'nonsense', 'show_whole_leaf'] });
  assert.deepEqual(errorTips(raw), ['too_dark', 'show_whole_leaf']);
  assert.deepEqual(errorForStatus(422, 'x', undefined, undefined, errorTips(raw)).tips, ['too_dark', 'show_whole_leaf']);
  assert.equal(errorTips('{"detail":"x"}'), undefined);
});

test('second opinion: honest wording and the user can save either guess as their choice', async () => {
  const { secondOpinionIntro, chosenDiagnosis } = await import('../src/services/insight/secondOpinion');
  const far: [{ label: string; confidence: number }, { label: string; confidence: number }] = [{ label: 'Potato___Late_blight', confidence: 0.74 }, { label: 'Potato___healthy', confidence: 0.03 }];
  const close: typeof far = [{ label: 'Tomato___Early_blight', confidence: 0.45 }, { label: 'Tomato___Target_Spot', confidence: 0.4 }];
  assert.match(secondOpinionIntro(far, false), /Best guess 74%, below the 75%/);
  assert.doesNotMatch(secondOpinionIntro(far, false), /torn|decide between/);
  assert.match(secondOpinionIntro(close, false), /Torn between two/);
  const best = chosenDiagnosis(far, 0, 'scan-1', 'file://leaf.jpg', '2026-12-21T00:00:00.000Z');
  assert.equal(best.label, 'Potato___Late_blight');
  assert.equal(best.status, 'Unhealthy');
  assert.equal(best.userChoice, true);
  assert.equal(best.alternatives?.[0].label, 'Potato___healthy');
  const runnerUp = chosenDiagnosis(far, 1, 'scan-2', 'file://leaf.jpg');
  assert.equal(runnerUp.label, 'Potato___healthy');
  assert.equal(runnerUp.status, 'Healthy');
  assert.equal(runnerUp.crop, 'Potato');
});

test('live scan: never blank, names a disease only when steady, and never names a frame that needs the full check', async () => {
  const { liveView, STEADY_FRAMES } = await import('../src/services/insight/live');
  const base = { steady: 1, offFrames: 0, waitingMs: 0, cameraReady: true };
  const okFrame = { status: 'ok' as const, label: 'Chilli___healthy', confidence: 0.9, candidates: [], message: '', tips: [] };
  assert.ok(liveView({ ...base, result: null, cameraReady: false }).title);
  assert.match(liveView({ ...base, result: null, waitingMs: 6000 }).body ?? '', /wake up/);
  assert.equal(liveView({ ...base, result: okFrame }).showAnswer, false);
  assert.equal(liveView({ ...base, result: okFrame, steady: STEADY_FRAMES }).showAnswer, true);
  const check = { status: 'not_sure' as const, reason: 'needs_full_check', canSave: true, candidates: [], message: '', tips: [] };
  const v = liveView({ ...base, result: check, steady: STEADY_FRAMES });
  assert.equal(v.showAnswer, false); assert.equal(v.canSave, true);
  const notLeaf = { status: 'not_leaf' as const, candidates: [], message: '', tips: [] };
  assert.equal(liveView({ ...base, result: notLeaf, offFrames: 3 }).screenHint, true);
  assert.match(liveView({ ...base, result: null, error: 'No connection to the AI server.' }).title, /No connection/);
});
