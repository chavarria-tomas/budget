import type { RecurringRule } from './types';

type Frequency = RecurringRule['frequency'];

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Advances a 'YYYY-MM-DD' date by one occurrence of the given frequency. Month/year
 * steps clamp the day-of-month to the target month's length (e.g. Jan 31 + 1 month
 * lands on Feb 28, not Mar 3) rather than overflowing into the next month.
 */
export function computeNextDueDate(date: string, frequency: Frequency): string {
  const [year, month, day] = date.split('-').map(Number);

  if (frequency.unit === 'day' || frequency.unit === 'week') {
    const step = frequency.unit === 'week' ? frequency.interval * 7 : frequency.interval;
    const next = new Date(Date.UTC(year, month - 1, day + step));
    return isoDate(next);
  }

  const monthsToAdd = frequency.unit === 'year' ? frequency.interval * 12 : frequency.interval;
  const targetMonthFirst = new Date(Date.UTC(year, month - 1 + monthsToAdd, 1));
  const daysInTargetMonth = new Date(
    Date.UTC(targetMonthFirst.getUTCFullYear(), targetMonthFirst.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);
  const next = new Date(Date.UTC(targetMonthFirst.getUTCFullYear(), targetMonthFirst.getUTCMonth(), clampedDay));
  return isoDate(next);
}

export interface CatchUpResult {
  dueDates: string[]; // every occurrence due on or before `asOf`, oldest first
  nextDueDate: string; // the rule's new nextDueDate after catching up
}

const MAX_CATCH_UP_ITERATIONS = 60;

/** Walks a rule forward from its current nextDueDate, collecting every occurrence due by `asOf`. */
export function catchUpOccurrences(
  rule: Pick<RecurringRule, 'nextDueDate' | 'frequency'>,
  asOf: string,
): CatchUpResult {
  const dueDates: string[] = [];
  let next = rule.nextDueDate;
  let iterations = 0;
  while (next <= asOf && iterations < MAX_CATCH_UP_ITERATIONS) {
    dueDates.push(next);
    next = computeNextDueDate(next, rule.frequency);
    iterations++;
  }
  return { dueDates, nextDueDate: next };
}

/** Pure preview of the next N occurrences from a rule's current nextDueDate — does not mutate anything. */
export function previewUpcoming(
  rule: Pick<RecurringRule, 'nextDueDate' | 'frequency'>,
  count: number,
): string[] {
  const dates: string[] = [];
  let next = rule.nextDueDate;
  for (let i = 0; i < count; i++) {
    dates.push(next);
    next = computeNextDueDate(next, rule.frequency);
  }
  return dates;
}
