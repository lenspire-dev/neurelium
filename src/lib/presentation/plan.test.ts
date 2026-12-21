import { describe, expect, test } from 'bun:test';
import {
  PLAN_LIMITS as SERVER_PLAN_LIMITS,
  PLAN_NAMES as SERVER_PLAN_NAMES,
  planName as serverPlanName,
  resolvePlan as serverResolvePlan
} from '../../../functions/import-tree/src/plans.js';
import { planDetails, planName, PLAN_LIMITS, resolvePlan } from './plan';

const LABEL_CASES: readonly (readonly string[])[] = [
  [],
  ['other'],
  ['planfree'],
  ['planpro'],
  ['planteam'],
  ['planfree', 'planpro'],
  ['planpro', 'planteam'],
  ['planfree', 'planteam', 'planpro'],
  ['other', 'planpro']
];

describe('plan name', () => {
  test('uses the highest assigned plan', () => {
    expect(planName(['planfree', 'planteam', 'planpro'])).toBe('Team');
    expect(planName(['planfree', 'planpro'])).toBe('Pro');
  });

  test('defaults to free without a plan label', () => {
    expect(planName([])).toBe('Free');
    expect(planName(['other'])).toBe('Free');
  });
});

describe('plan details', () => {
  test('lists the limits of the assigned plan', () => {
    expect(planDetails(PLAN_LIMITS.team)).toEqual([
      { labelKey: 'planLimit.ownedWorkspaces', value: '20' },
      { labelKey: 'planLimit.members', value: '30' },
      { labelKey: 'planLimit.tasks', value: '20000' },
      { labelKey: 'planLimit.milestones', value: '100' },
      { labelKey: 'planLimit.imports', value: '50', valueKey: 'planLimit.perMonth' },
      { labelKey: 'planLimit.rows', value: '10000' }
    ]);
  });

  test('describes the free import allowance as total', () => {
    expect(planDetails(PLAN_LIMITS.free)).toContainEqual({
      labelKey: 'planLimit.imports',
      value: '1',
      valueKey: 'planLimit.total'
    });
  });

  test('matches the limits enforced by the server', () => {
    expect(PLAN_LIMITS).toEqual(SERVER_PLAN_LIMITS);
    expect(Object.keys(PLAN_LIMITS).sort()).toEqual(Object.keys(SERVER_PLAN_NAMES).sort());
  });

  test('matches server resolvePlan, PLAN_NAMES, and planName outputs', () => {
    for (const labels of LABEL_CASES) {
      const clientPlan = resolvePlan(labels);
      const serverPlan = serverResolvePlan([...labels]);
      expect(clientPlan).toBe(serverPlan);
      expect(planName(labels)).toBe(serverPlanName(serverPlan));
      expect(planName(labels)).toBe(SERVER_PLAN_NAMES[clientPlan]);
    }

    expect(planName(['planfree'])).toBe(SERVER_PLAN_NAMES.free);
    expect(planName(['planpro'])).toBe(SERVER_PLAN_NAMES.pro);
    expect(planName(['planteam'])).toBe(SERVER_PLAN_NAMES.team);
  });
});
