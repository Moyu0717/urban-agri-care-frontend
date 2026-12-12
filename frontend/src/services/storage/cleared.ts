import { emptyData, type LocalData } from '../../types/models';

/**
 * What is left after "Clear all data": no plants, scans, plans, journal or photos. The routine times
 * and the Terms answer are settings, not saved plant data, so they stay.
 */
export function clearedData(old: LocalData): LocalData {
  return { ...emptyData(), routine: old.routine, presetOverrides: old.presetOverrides, consent: old.consent };
}
