import { advisoriesToTodos, closeTodosForJob, latestTest } from './todos';
import type { MotDefect, MotTest, Todo } from './types';

const defect = (
  id: string,
  type: MotDefect['type'],
  partCode: string | null = null,
): MotDefect => ({
  id,
  type,
  text: `${type} ${id}`,
  partCode,
});
const test = (testDate: string, result: MotTest['result'], defects: MotDefect[]): MotTest => ({
  id: `t-${testDate}-${result}`,
  testDate,
  result,
  expiryDate: null,
  odometerValue: 1,
  odometerUnit: 'MI',
  odometerResultType: 'READ',
  defects,
});

describe('latestTest', () => {
  it('prefers the retest pass over a same-day fail', () => {
    const fail = test('2019-03-12', 'FAILED', []);
    const pass = test('2019-03-12', 'PASSED', []);
    expect(latestTest([pass, fail])).toBe(pass);
    expect(latestTest([fail, pass])).toBe(pass);
  });
  it('returns null for no tests', () => expect(latestTest([])).toBeNull());
});

describe('advisoriesToTodos', () => {
  const tests = [
    test('2025-03-11', 'PASSED', [defect('old', 'ADVISORY', 'tyre')]),
    test('2026-03-14', 'PASSED', [
      defect('a1', 'ADVISORY', 'brake_disc_front'),
      defect('a2', 'ADVISORY', 'tyre'),
      defect('m1', 'MINOR', 'exhaust'),
    ]),
  ];

  it('turns only advisories on the latest test into to-dos due 14 days before expiry', () => {
    const todos = advisoriesToTodos('car1', tests, '2027-03-13', '2026-12-02');
    expect(todos.map((t) => [t.defectId, t.dueBy, t.status])).toEqual([
      ['a1', '2027-02-27', 'open'],
      ['a2', '2027-02-27', 'open'],
    ]);
  });

  it('makes to-dos due today when the MOT has expired', () => {
    const todos = advisoriesToTodos('car1', tests, '2026-10-20', '2026-12-02');
    expect(todos[0].dueBy).toBe('2026-12-02');
  });

  it('returns nothing without tests', () => {
    expect(advisoriesToTodos('car1', [], '2027-03-13', '2026-12-02')).toEqual([]);
  });
});

describe('closeTodosForJob', () => {
  const todo = (
    id: string,
    carId: string,
    partCode: string | null,
    status: Todo['status'] = 'open',
  ): Todo => ({
    id,
    carId,
    defectId: null,
    partCode,
    text: id,
    dueBy: '2027-02-27',
    status,
    jobId: null,
  });
  const todos = [
    todo('match', 'car1', 'brake_disc_front'),
    todo('other-part', 'car1', 'tyre'),
    todo('other-car', 'car2', 'brake_disc_front'),
  ];

  it('ticks only the open to-do for the same car and part', () => {
    const next = closeTodosForJob(todos, {
      id: 'job1',
      carId: 'car1',
      partCode: 'brake_disc_front',
    });
    expect(next.map((t) => [t.id, t.status, t.jobId])).toEqual([
      ['match', 'done', 'job1'],
      ['other-part', 'open', null],
      ['other-car', 'open', null],
    ]);
  });

  it('does nothing for a job with no part', () => {
    expect(closeTodosForJob(todos, { id: 'j', carId: 'car1', partCode: null })).toEqual(todos);
  });

  it('leaves an already-done to-do linked to its original job', () => {
    const done = [{ ...todos[0], status: 'done' as const, jobId: 'first' }];
    const next = closeTodosForJob(done, {
      id: 'second',
      carId: 'car1',
      partCode: 'brake_disc_front',
    });
    expect(next[0].jobId).toBe('first');
  });
});
