import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { AppError } from '../../src/errors.js';
import { OpenMeteoClient } from '../../src/weather/open-meteo-client.js';
import { buildTestApp, type TestContext } from '../helpers/build-test-app.js';
import { validPark } from '../helpers/fakes.js';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await buildTestApp();
});
afterEach(async () => {
  await ctx.app.close();
});

async function createPark(): Promise<string> {
  const res = await ctx.app.inject({ method: 'POST', url: '/places', payload: validPark });
  return res.json().id;
}
const weather = (id: string) => ctx.app.inject({ method: 'GET', url: `/places/${id}/weather` });

describe('GET /places/:id/weather (RN-07)', () => {
  it('returns the forecast with Open-Meteo attribution', async () => {
    const res = await weather(await createPark());
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.cached, false);
    assert.equal(body.attribution.provider, 'Open-Meteo');
    assert.equal(body.attribution.license, 'CC BY 4.0');
    assert.deepEqual(body.queriedCoordinates, { lat: -23.59, lon: -46.66 });
    assert.equal(body.forecast.daily[0].sunrise, '2026-11-19T05:30');
  });

  it('serves the second request from the cache', async () => {
    const id = await createPark();
    await weather(id);
    const second = await weather(id);
    assert.equal(second.json().cached, true);
    assert.equal(ctx.provider.calls.length, 1);
  });

  it('returns 404 for an unknown place', async () => {
    assert.equal((await weather('d'.repeat(24))).statusCode, 404);
  });

  it('propagates provider rate limiting as 503 + Retry-After', async () => {
    ctx.provider.failWith = new AppError(
      503,
      'WEATHER_PROVIDER_RATE_LIMITED',
      'rate limited',
      undefined,
      {
        'Retry-After': '30',
      },
    );
    const res = await weather(await createPark());
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers['retry-after'], '30');
    assert.equal(res.json().error.code, 'WEATHER_PROVIDER_RATE_LIMITED');
  });
});

describe('OpenMeteoClient failure handling', () => {
  const client = (fetchFn: typeof fetch) =>
    new OpenMeteoClient('https://api.open-meteo.com/v1', 1000, fetchFn);
  const jsonResponse = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    });

  it('maps 429 to WEATHER_PROVIDER_RATE_LIMITED keeping Retry-After', async () => {
    const c = client(async () => jsonResponse(429, {}, { 'retry-after': '42' }));
    await assert.rejects(c.fetchForecast(-23, -46), (e: AppError) => {
      assert.equal(e.statusCode, 503);
      assert.equal(e.code, 'WEATHER_PROVIDER_RATE_LIMITED');
      assert.equal(e.headers?.['Retry-After'], '42');
      return true;
    });
  });

  it('maps 5xx and network errors to WEATHER_PROVIDER_UNAVAILABLE', async () => {
    await assert.rejects(
      client(async () => jsonResponse(500)).fetchForecast(-23, -46),
      (e: AppError) => {
        assert.equal(e.statusCode, 502);
        assert.equal(e.code, 'WEATHER_PROVIDER_UNAVAILABLE');
        return true;
      },
    );
    await assert.rejects(
      client(async () => {
        throw new TypeError('fetch failed');
      }).fetchForecast(-23, -46),
      (e: AppError) => e.code === 'WEATHER_PROVIDER_UNAVAILABLE',
    );
  });

  it('maps unexpected payloads to WEATHER_PROVIDER_INVALID_RESPONSE', async () => {
    await assert.rejects(
      client(async () => jsonResponse(200, { hello: 'world' })).fetchForecast(-23, -46),
      (e: AppError) => e.code === 'WEATHER_PROVIDER_INVALID_RESPONSE',
    );
  });

  it('requests the expected variables from Open-Meteo', async () => {
    let requested = '';
    const c = client(async (input) => {
      requested = String(input);
      return jsonResponse(200, { timezone: 'UTC', daily: { time: [] } });
    });
    await c.fetchForecast(-23.59, -46.66);
    const url = new URL(requested);
    assert.equal(url.pathname, '/v1/forecast');
    assert.equal(url.searchParams.get('latitude'), '-23.59');
    assert.match(url.searchParams.get('daily') ?? '', /sunrise,sunset/);
    assert.match(url.searchParams.get('daily') ?? '', /precipitation_sum/);
  });
});
