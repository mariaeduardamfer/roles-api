import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cacheKey, normalizeForecast, roundCoordinate } from '../../src/weather/normalize.js';

describe('normalizeForecast', () => {
  it('maps Open-Meteo fields to the API contract', () => {
    const result = normalizeForecast({
      timezone: 'America/Sao_Paulo',
      current: { time: '2026-11-19T10:00', temperature_2m: 24.5, precipitation: 0.2 },
      daily: {
        time: ['2026-11-19', '2026-11-20'],
        temperature_2m_max: [28, null],
        temperature_2m_min: [18, 17],
        precipitation_sum: [0, 3.4],
        precipitation_probability_max: [10, 80],
        sunrise: ['2026-11-19T05:30', '2026-11-20T05:29'],
        sunset: ['2026-11-19T18:35', '2026-11-20T18:36'],
      },
    });
    assert.equal(result.current?.temperatureC, 24.5);
    assert.equal(result.daily.length, 2);
    assert.deepEqual(result.daily[1], {
      date: '2026-11-20',
      temperatureMaxC: null,
      temperatureMinC: 17,
      precipitationSumMm: 3.4,
      precipitationProbabilityMaxPercent: 80,
      sunrise: '2026-11-20T05:29',
      sunset: '2026-11-20T18:36',
    });
  });

  it('tolerates missing optional series', () => {
    const result = normalizeForecast({ timezone: 'UTC', daily: { time: ['2026-11-19'] } });
    assert.equal(result.current, null);
    assert.equal(result.daily[0]?.sunrise, null);
  });
});

describe('cache key (RN-07)', () => {
  it('rounds to 2 decimal places', () => {
    assert.equal(roundCoordinate(-23.58741), -23.59);
    assert.equal(cacheKey(-23.5874, -46.6576), '-23.59,-46.66');
  });
  it('groups nearby coordinates under the same key', () => {
    assert.equal(cacheKey(-23.5874, -46.6576), cacheKey(-23.5851, -46.6551));
  });
  it('never produces "-0"', () => {
    assert.equal(cacheKey(-0.001, 0.001), '0.00,0.00');
  });
});
