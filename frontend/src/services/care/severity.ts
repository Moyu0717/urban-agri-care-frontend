import type { Severity, SeverityLevel } from '../../types/models';
import { lang, t } from '../../i18n';

/**
 * Severity from the backend: the share of the leaf that looks diseased (colour analysis of the photo),
 * graded mild (< 10%), moderate (10–25%) or severe (25% and more). It never changes the diagnosis;
 * it only adds the first steps of the care plan and how often the schedule checks the plant.
 */
export function adaptSeverity(value: unknown): Severity | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const data = value as Record<string, unknown>;
  const level = data.level;
  const percent = data.affected_percent;
  if (level !== 'mild' && level !== 'moderate' && level !== 'severe') return undefined;
  if (typeof percent !== 'number' || !Number.isFinite(percent) || percent < 0 || percent > 100) return undefined;
  return { level, affectedPercent: Math.round(percent * 10) / 10 };
}

export const severityLabel: Record<SeverityLevel, string> = { mild: 'Mild', moderate: 'Moderate', severe: 'Severe' };

/** Steps that come first in the care plan, by severity. Each is one schedule task. */
export const severitySteps: Record<SeverityLevel, string[]> = {
  mild: [
    'Remove the few spotted leaves and put them in the bin, not the compost.',
    'Check the plant every 3 days for new spots.',
  ],
  moderate: [
    'Start the quick fixes below this week, before the spots spread.',
    'Remove the spotted leaves but keep enough healthy leaves on the plant.',
    'Check the plant every 2 days and take a journal photo to track the spots.',
  ],
  severe: [
    'Remove badly affected leaves today and bin them (never compost them).',
    'Move this plant away from your other plants so the disease does not spread.',
    'Check the plant every day; if spots still spread after a week, ask a local agriculture officer.',
  ],
};

/** How many days apart the schedule puts "check the plant" steps. */
export const inspectEveryDays: Record<SeverityLevel, number> = { mild: 3, moderate: 2, severe: 1 };

/** The care plan with a severity section on top. Unchanged when there is no severity. */
export function withSeverity(markdown: string, severity?: Severity): string {
  if (!severity) return markdown;
  const steps = severitySteps[severity.level].map((step) => `- ${t(step)}`).join('\n');
  // "Severe infection" in English, "Jangkitan teruk" in Bahasa Melayu.
  const level = lang === 'ms' ? t(severity.level) : severityLabel[severity.level];
  const heading = `## ${t('{level} infection (about {pct}% of the leaf)', { level, pct: Math.round(severity.affectedPercent) })}`;
  return `${heading}\n${steps}\n\n${markdown}`;
}

/** The tasks with the severity steps first, so the schedule keeps them. */
export function tasksWithSeverity(tasks: string[], severity?: Severity): string[] {
  return severity ? [...severitySteps[severity.level].map((step) => t(step)), ...tasks] : tasks;
}
