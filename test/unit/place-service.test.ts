import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { AppError } from '../../src/errors.js';
import { PlaceService } from '../../src/services/place-service.js';
import { WeatherService } from '../../src/weather/weather-service.js';
import { FakeProvider, MemoryWeatherCache, validPark } from '../helpers/fakes.js';
import { InMemoryPlaceRepository } from '../helpers/in-memory-repository.js';

let clock: { now: Date };
let provider: FakeProvider;
let cache: MemoryWeatherCache;
let service: PlaceService;

beforeEach(() => {
  clock = { now: new Date('2026-11-19T15:00:00Z') }; // 12:00 em São Paulo
  provider = new FakeProvider();
  cache = new MemoryWeatherCache();
  const now = () => clock.now;
  const weather = new WeatherService(provider, cache, 3600, { warn: () => {} }, now);
  service = new PlaceService(new InMemoryPlaceRepository(), weather, {
    duplicateRadiusMeters: 100,
    timeZone: 'America/Sao_Paulo',
    now,
  });
});

const code = (expected: string) => (error: unknown) => {
  assert.ok(error instanceof AppError, `expected AppError, got ${String(error)}`);
  assert.equal((error as AppError).code, expected);
  return true;
};

describe('PlaceService.create (RN-01, RN-03)', () => {
  it('stores the coordinate as GeoJSON Point [lon, lat]', async () => {
    const place = await service.create(validPark as never);
    assert.deepEqual(place.location, { type: 'Point', coordinates: [-46.6576, -23.5874] });
  });

  it('scenario: Bruno tries to repeat the park 40 m away → DUPLICATE_PLACE', async () => {
    const ana = await service.create(validPark as never);
    await assert.rejects(
      service.create({ ...validPark, name: 'Parque Ibirapuera', lat: -23.58776 } as never),
      (error) => {
        code('DUPLICATE_PLACE')(error);
        const details = (error as AppError).details as {
          existingPlaceId: string;
          distanceMeters: number;
        };
        assert.equal(details.existingPlaceId, ana.id);
        assert.ok(details.distanceMeters >= 38 && details.distanceMeters <= 42);
        return true;
      },
    );
  });

  it('allows the same name in a different category, or beyond 100 m', async () => {
    await service.create(validPark as never);
    await service.create({ ...validPark, category: 'botanical_garden' } as never);
    await service.create({ ...validPark, lat: -23.5874 + 0.002 } as never);
  });
});

describe('PlaceService.update (RN-04, RN-05)', () => {
  it('allows only one edit per local day, resetting at local midnight', async () => {
    const place = await service.create(validPark as never);
    await service.update(place.id, { description: 'primeira' });
    await assert.rejects(
      service.update(place.id, { description: 'segunda' }),
      code('EDIT_LIMIT_EXCEEDED'),
    );

    clock.now = new Date('2026-11-20T02:59:59Z'); // 23:59:59 do dia 19 em SP
    await assert.rejects(
      service.update(place.id, { description: 'ainda hoje' }),
      code('EDIT_LIMIT_EXCEEDED'),
    );

    clock.now = new Date('2026-11-20T03:00:00Z'); // 00:00 do dia 20 em SP
    const updated = await service.update(place.id, { description: 'dia seguinte' });
    assert.equal(updated.description, 'dia seguinte');
  });

  it('keeps id, createdAt and untouched fields', async () => {
    const place = await service.create(validPark as never);
    const updated = await service.update(place.id, { name: 'Ibirapuera' });
    assert.equal(updated.id, place.id);
    assert.equal(updated.createdAt.getTime(), place.createdAt.getTime());
    assert.equal(updated.category, 'park');
  });

  it('validates category × environment on the merged result without consuming the edit', async () => {
    const place = await service.create(validPark as never);
    await assert.rejects(
      service.update(place.id, { environment: 'nature' }),
      code('VALIDATION_ERROR'),
    );
    await service.update(place.id, { description: 'ok' });
  });

  it('applies RN-03 on edit, excluding the place itself', async () => {
    await service.create(validPark as never);
    const other = await service.create({
      ...validPark,
      name: 'Outro Parque',
      lat: -23.5874 + 0.002,
    } as never);
    await assert.rejects(
      service.update(other.id, {
        name: 'Parque Ibirapuera',
        lat: validPark.lat,
        lon: validPark.lon,
      }),
      code('DUPLICATE_PLACE'),
    );
    // Editar o próprio local sem mudar nada relevante não conflita consigo mesmo.
    const first = (await service.list({ page: 1, limit: 20 })).items.find(
      (p) => p.name === validPark.name,
    )!;
    await service.update(first.id, { description: 'sem conflito consigo mesmo' });
  });

  it('returns PLACE_NOT_FOUND for unknown ids', async () => {
    await assert.rejects(
      service.update('e'.repeat(24), { description: 'x' }),
      code('PLACE_NOT_FOUND'),
    );
  });
});

describe('PlaceService.delete (RN-06)', () => {
  it('hard-deletes and then reports not found', async () => {
    const place = await service.create(validPark as never);
    await service.delete(place.id);
    await assert.rejects(service.get(place.id), code('PLACE_NOT_FOUND'));
    await assert.rejects(service.delete(place.id), code('PLACE_NOT_FOUND'));
  });
});

describe('PlaceService.list (RN-02)', () => {
  it('paginates newest first', async () => {
    for (let i = 0; i < 3; i++) {
      clock.now = new Date(clock.now.getTime() + 1000);
      await service.create({ ...validPark, name: `Parque ${i}`, lat: -10 - i } as never);
    }
    const page1 = await service.list({ page: 1, limit: 2 });
    assert.deepEqual(
      page1.items.map((p) => p.name),
      ['Parque 2', 'Parque 1'],
    );
    assert.equal(page1.totalPages, 2);
    const page2 = await service.list({ page: 2, limit: 2 });
    assert.deepEqual(
      page2.items.map((p) => p.name),
      ['Parque 0'],
    );
  });
});

describe('PlaceService.getWeather (RN-07)', () => {
  it('queries rounded coordinates, caches, and carries attribution', async () => {
    const place = await service.create(validPark as never);
    const first = await service.getWeather(place.id);
    assert.equal(first.cached, false);
    assert.deepEqual(provider.calls, [{ lat: -23.59, lon: -46.66 }]);
    assert.equal(first.attribution.license, 'CC BY 4.0');

    const second = await service.getWeather(place.id);
    assert.equal(second.cached, true);
    assert.equal(provider.calls.length, 1);
  });

  it('shares the cache between places that round to the same coordinate', async () => {
    const a = await service.create(validPark as never);
    const b = await service.create({
      ...validPark,
      name: 'Outro',
      lat: -23.5851,
      lon: -46.6551,
    } as never);
    await service.getWeather(a.id);
    assert.equal((await service.getWeather(b.id)).cached, true);
  });

  it('does not swallow provider failures', async () => {
    const place = await service.create(validPark as never);
    provider.failWith = new AppError(502, 'WEATHER_PROVIDER_UNAVAILABLE', 'down');
    await assert.rejects(service.getWeather(place.id), code('WEATHER_PROVIDER_UNAVAILABLE'));
  });

  it('degrades gracefully when the cache is broken', async () => {
    const place = await service.create(validPark as never);
    cache.get = async () => {
      throw new Error('mongo down');
    };
    const result = await service.getWeather(place.id);
    assert.equal(result.cached, false);
  });
});
