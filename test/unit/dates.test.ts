import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isValidTimeZone, localDay } from '../../src/domain/dates.js';

describe('localDay (RN-05)', () => {
  it('uses the configured time zone, not UTC', () => {
    // 2026-11-20T02:30Z ainda é dia 19 em São Paulo (UTC-3).
    const instant = new Date('2026-11-20T02:30:00Z');
    assert.equal(localDay(instant, 'America/Sao_Paulo'), '2026-11-19');
    assert.equal(localDay(instant, 'UTC'), '2026-11-20');
  });

  it('rolls over at local midnight', () => {
    assert.equal(localDay(new Date('2026-11-20T02:59:59Z'), 'America/Sao_Paulo'), '2026-11-19');
    assert.equal(localDay(new Date('2026-11-20T03:00:00Z'), 'America/Sao_Paulo'), '2026-11-20');
  });
});

describe('isValidTimeZone', () => {
  it('accepts IANA names and rejects garbage', () => {
    assert.equal(isValidTimeZone('America/Sao_Paulo'), true);
    assert.equal(isValidTimeZone('Mars/Olympus'), false);
  });
});
