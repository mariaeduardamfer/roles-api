import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CATEGORIES,
  CATEGORY_ENVIRONMENTS,
  isEnvironmentAllowed,
} from '../../src/domain/categories.js';

describe('category × environment table (RN-01)', () => {
  it('has the 10 categories of the scope', () => {
    assert.equal(CATEGORIES.length, 10);
  });

  it('nature-only categories reject urban', () => {
    for (const c of ['trail', 'waterfall', 'peak', 'camp_site'] as const) {
      assert.equal(isEnvironmentAllowed(c, 'nature'), true, c);
      assert.equal(isEnvironmentAllowed(c, 'urban'), false, c);
    }
  });

  it('urban-only categories reject nature', () => {
    for (const c of ['park', 'botanical_garden'] as const) {
      assert.equal(isEnvironmentAllowed(c, 'urban'), true, c);
      assert.equal(isEnvironmentAllowed(c, 'nature'), false, c);
    }
  });

  it('flexible categories accept both', () => {
    for (const c of ['viewpoint', 'beach', 'nature_reserve', 'lake'] as const) {
      assert.deepEqual([...CATEGORY_ENVIRONMENTS[c]], ['nature', 'urban'], c);
    }
  });
});
