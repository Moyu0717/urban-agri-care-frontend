import type { Diagnosis, LocalData } from '../../types/models';
import { effective } from '../feedback/corrections';
import { currentStreak, scheduleDays } from '../routine/streak';
import { L } from './text';

/** 0..100 for one scan: healthy 100, unsure 60, diseased 10..85 depending on how much of the leaf is affected. */
export function scanScore(d: Pick<Diagnosis, 'status' | 'severity'>): number {
  if (d.status === 'Healthy') return 100;
  if (d.status === 'Uncertain') return 60;
  if (!d.severity) return 50;
  return Math.round(Math.max(10, 85 - 2 * d.severity.affectedPercent));
}

export type Trend = 'healing' | 'worsening' | 'steady' | 'new';
export type RecoveryPoint = { id: string; createdAt: string; score: number; status: Diagnosis['status']; condition: string; affectedPercent?: number };
export type Recovery = { points: RecoveryPoint[]; trend: Trend; summary: string; days: number };

const dayMs = 86400000;
const daysBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / dayMs));

/** A difference in scan score of at least this much counts as a real change. */
export const TREND_STEP = 8;

/** Rescans of one plant over time, oldest first, and whether the plant is healing or getting worse. */
export function recoveryTimeline(diagnoses: Diagnosis[], plantId: string): Recovery {
  const points: RecoveryPoint[] = diagnoses.map(effective).filter((d) => d.plantId === plantId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((d) => ({ id: d.id, createdAt: d.createdAt, score: scanScore(d.correction ? { status: d.status } : d), status: d.status, condition: d.condition, ...(d.severity && !d.correction ? { affectedPercent: d.severity.affectedPercent } : {}) }));
  if (points.length < 2) return { points, trend: 'new', days: 0, summary: L('Rescan this plant in a few days to see if it is healing.', 'Imbas semula pokok ini dalam beberapa hari untuk melihat sama ada ia pulih.') };
  const first = points[0]; const last = points[points.length - 1];
  const days = daysBetween(first.createdAt, last.createdAt);
  const change = last.score - first.score;
  const trend: Trend = change >= TREND_STEP ? 'healing' : change <= -TREND_STEP ? 'worsening' : 'steady';
  // Two scans on the same day: "today", not "in 0 days".
  const span = days === 0 ? L('today', 'hari ini') : L(`in ${days} day${days === 1 ? '' : 's'}`, `dalam ${days} hari`);
  let summary: string;
  if (trend === 'healing' && last.status === 'Healthy') summary = L(`Healed: the latest scan is healthy (${points.length} scans ${span}).`, `Pulih: imbasan terkini sihat (${points.length} imbasan ${span}).`);
  else if (first.affectedPercent !== undefined && last.affectedPercent !== undefined && trend !== 'steady') {
    const from = Math.round(first.affectedPercent); const to = Math.round(last.affectedPercent);
    summary = trend === 'healing'
      ? L(`Healing: affected area down from ${from}% to ${to}% ${span}.`, `Semakin pulih: kawasan terjejas turun daripada ${from}% kepada ${to}% ${span}.`)
      : L(`Getting worse: affected area up from ${from}% to ${to}% ${span}. Follow the care plan closely.`, `Semakin teruk: kawasan terjejas naik daripada ${from}% kepada ${to}% ${span}. Ikut pelan rawatan dengan teliti.`);
  } else if (trend === 'healing') summary = L(`Healing: leaf score up from ${first.score} to ${last.score} ${span}.`, `Semakin pulih: skor daun naik daripada ${first.score} kepada ${last.score} ${span}.`);
  else if (trend === 'worsening') summary = L(`Getting worse: leaf score down from ${first.score} to ${last.score} ${span}. Follow the care plan closely.`, `Semakin teruk: skor daun turun daripada ${first.score} kepada ${last.score} ${span}. Ikut pelan rawatan dengan teliti.`);
  else summary = L(`Steady: no clear change over ${points.length} scans ${span}.`, `Stabil: tiada perubahan jelas dalam ${points.length} imbasan ${span}.`);
  return { points, trend, days, summary };
}

export type HealthBand = 'thriving' | 'recovering' | 'needs-care' | 'at-risk';
export type HealthScore = { score: number; band: HealthBand; label: string; leaf: number; trend: number; care: number; stale: number };

export const bandFor = (score: number): HealthBand => (score >= 80 ? 'thriving' : score >= 60 ? 'recovering' : score >= 40 ? 'needs-care' : 'at-risk');
const bandLabel = (band: HealthBand) => ({ thriving: L('Thriving', 'Subur'), recovering: L('Doing OK', 'Baik'), 'needs-care': L('Needs care', 'Perlu dijaga'), 'at-risk': L('At risk', 'Berisiko') })[band];

/**
 * Leaf health score 0..100 for one plant:
 * - leaf (up to 50): the latest scan's score, halved;
 * - trend (up to 20): healing 20, steady or a single scan 12, worsening 4;
 * - care (up to 30): share of due schedule steps ticked (20) plus 2 per streak day (up to 10); no plan: 30 if healthy, else 10;
 * - minus 1 per day the latest scan is older than 14 days (up to 15), because an old scan says less.
 * Undefined until the plant has a scan.
 */
export function plantHealthScore(data: Pick<LocalData, 'diagnoses' | 'plans'>, plantId: string, today: string, now = Date.now()): HealthScore | undefined {
  const recovery = recoveryTimeline(data.diagnoses, plantId);
  const latest = recovery.points[recovery.points.length - 1];
  if (!latest) return undefined;
  const leaf = Math.round(latest.score / 2);
  let trend = 12;
  if (recovery.points.length >= 2) {
    const change = latest.score - recovery.points[recovery.points.length - 2].score;
    trend = change >= TREND_STEP ? 20 : change <= -TREND_STEP ? 4 : 12;
  }
  const plan = data.plans.filter((p) => p.plantId === plantId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const slots = plan?.schedule?.slots ?? [];
  let care: number;
  if (!slots.length) care = latest.status === 'Healthy' ? 30 : 10;
  else {
    const due = slots.filter((slot) => slot.date <= today);
    const ratio = due.length ? due.filter((slot) => slot.done).length / due.length : 1;
    care = Math.round(20 * ratio) + Math.min(10, 2 * currentStreak(scheduleDays(slots, today), today));
  }
  const age = Math.floor((now - Date.parse(latest.createdAt)) / dayMs);
  const stale = Math.min(15, Math.max(0, age - 14));
  const score = Math.max(0, Math.min(100, leaf + trend + care - stale));
  const band = bandFor(score);
  return { score, band, label: bandLabel(band), leaf, trend, care, stale };
}
