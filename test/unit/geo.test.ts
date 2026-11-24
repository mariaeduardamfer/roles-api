import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { haversineMeters, toGeoPoint } from '../../src/domain/geo.js';

describe('toGeoPoint', () => {
  it('stores coordinates as [lon, lat]', () => {
    assert.deepEqual(toGeoPoint(-23.5505, -46.6333), {
      type: 'Point',
      coordinates: [-46.6333, -23.5505],
    });
  });
});

describe('haversineMeters', () => {
  it('is zero for the same point', () => {
    const p = toGeoPoint(-23.5505, -46.6333);
    assert.equal(haversineMeters(p, p), 0);
  });

  it('measures ~111 m for 0.001° of latitude', () => {
    const d = haversineMeters(toGeoPoint(-23.5, -46.6), toGeoPoint(-23.501, -46.6));
    assert.ok(d > 110 && d < 112, `got ${d}`);
  });

  it('measures ~40 m for the RN-03 scenario', () => {
    // ~0.00036° de latitude ≈ 40 m
    const d = haversineMeters(toGeoPoint(-23.5874, -46.6576), toGeoPoint(-23.58776, -46.6576));
    assert.ok(d > 38 && d < 42, `got ${d}`);
  });
});
