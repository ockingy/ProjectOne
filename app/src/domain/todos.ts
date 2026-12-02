import { addDays } from './format';
import type { IsoDate, Job, MotTest, Todo } from './types';

export const TODO_LEAD_DAYS = 14;

/** Latest test by date. On the same day a pass (retest) counts as later than a fail. */
export function latestTest(tests: MotTest[]): MotTest | null {
  return tests.reduce<MotTest | null>((latest, t) => {
    if (!latest) return t;
    if (t.testDate !== latest.testDate) return t.testDate > latest.testDate ? t : latest;
    return t.result === 'PASSED' ? t : latest;
  }, null);
}

/**
 * Each ADVISORY on the latest MOT becomes a to-do, due 14 days before MOT expiry.
 * If that date has passed (or there is no expiry) it is due today.
 */
export function advisoriesToTodos(
  carId: string,
  tests: MotTest[],
  motExpiry: IsoDate | null,
  today: IsoDate,
): Todo[] {
  const latest = latestTest(tests);
  if (!latest) return [];
  const target = motExpiry ? addDays(motExpiry, -TODO_LEAD_DAYS) : today;
  const dueBy = target < today ? today : target;
  return latest.defects
    .filter((d) => d.type === 'ADVISORY')
    .map((d) => ({
      id: `todo-${d.id}`,
      carId,
      defectId: d.id,
      partCode: d.partCode,
      text: d.text,
      dueBy,
      status: 'open',
      jobId: null,
    }));
}

/** Logging a job for a part ticks every open to-do for that part on that car. */
export function closeTodosForJob(
  todos: Todo[],
  job: Pick<Job, 'id' | 'carId' | 'partCode'>,
): Todo[] {
  if (!job.partCode) return todos;
  return todos.map((t) =>
    t.carId === job.carId && t.partCode === job.partCode && t.status === 'open'
      ? { ...t, status: 'done', jobId: job.id }
      : t,
  );
}
