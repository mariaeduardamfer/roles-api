import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { buildTestApp, type TestContext } from '../helpers/build-test-app.js';
import { validPark } from '../helpers/fakes.js';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await buildTestApp();
});
afterEach(async () => {
  await ctx.app.close();
});

const create = (payload: unknown) =>
  ctx.app.inject({ method: 'POST', url: '/places', payload: payload as object });

describe('POST /places (RN-01)', () => {
  it('creates a place and returns 201 with Location', async () => {
    const res = await create(validPark);
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.match(body.id, /^[0-9a-f]{24}$/);
    assert.equal(res.headers.location, `/places/${body.id}`);
    assert.equal(body.lat, validPark.lat);
    assert.equal(body.lon, validPark.lon);
  });

  it('makes the place readable immediately (no moderation)', async () => {
    const { id } = (await create(validPark)).json();
    const res = await ctx.app.inject({ method: 'GET', url: `/places/${id}` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().name, validPark.name);
  });

  for (const field of ['name', 'description', 'category', 'environment', 'lat', 'lon']) {
    it(`rejects a missing "${field}"`, async () => {
      const payload: Record<string, unknown> = { ...validPark };
      delete payload[field];
      const res = await create(payload);
      assert.equal(res.statusCode, 400);
      assert.equal(res.json().error.code, 'VALIDATION_ERROR');
    });
  }

  it('rejects an environment incompatible with the category', async () => {
    const res = await create({ ...validPark, category: 'trail', environment: 'urban' });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.details[0].path, 'environment');
  });

  it('accepts both environments for flexible categories', async () => {
    for (const [i, environment] of (['nature', 'urban'] as const).entries()) {
      const res = await create({
        ...validPark,
        name: `Mirante ${i}`,
        category: 'viewpoint',
        environment,
        lat: -10 - i,
      });
      assert.equal(res.statusCode, 201);
    }
  });

  it('rejects unknown categories, out-of-range coordinates, extra fields and control characters', async () => {
    const bad = [
      { ...validPark, category: 'volcano' },
      { ...validPark, lat: 91 },
      { ...validPark, lon: -181 },
      { ...validPark, lat: '10' },
      { ...validPark, extra: true },
      { ...validPark, name: 'Par\u0000que' },
      { ...validPark, name: ' ' },
      { ...validPark, description: 'x'.repeat(281) },
    ];
    for (const payload of bad) {
      const res = await create(payload);
      assert.equal(res.statusCode, 400, JSON.stringify(payload).slice(0, 80));
    }
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/places',
      headers: { 'content-type': 'application/json' },
      payload: '{ not json',
    });
    assert.equal(res.statusCode, 400);
  });
});

describe('duplicates (RN-03)', () => {
  it('rejects the same category, ~40 m away, with a similar name', async () => {
    await create(validPark);
    const res = await create({ ...validPark, name: 'parque ibirapuera', lat: -23.58776 });
    assert.equal(res.statusCode, 409);
    const { error } = res.json();
    assert.equal(error.code, 'DUPLICATE_PLACE');
    assert.ok(error.details.distanceMeters < 100);
  });

  it('allows a similar name farther than 100 m', async () => {
    await create(validPark);
    const res = await create({ ...validPark, lat: -23.5874 + 0.002 }); // ~220 m
    assert.equal(res.statusCode, 201);
  });

  it('allows a similar name nearby in a different category', async () => {
    await create(validPark);
    const res = await create({ ...validPark, category: 'botanical_garden' });
    assert.equal(res.statusCode, 201);
  });

  it('allows a different name nearby in the same category', async () => {
    await create(validPark);
    const res = await create({
      ...validPark,
      name: 'Planetário Aristóteles Orsini',
      lat: -23.5878,
    });
    assert.equal(res.statusCode, 201);
  });
});

describe('GET /places (RN-02)', () => {
  it('lists with pagination and filters', async () => {
    await create(validPark);
    await create({
      ...validPark,
      name: 'Pico do Jaraguá',
      category: 'peak',
      environment: 'nature',
      lat: -23.45,
      lon: -46.76,
    });
    await create({
      ...validPark,
      name: 'Pedra Bonita',
      category: 'trail',
      environment: 'nature',
      lat: -22.99,
      lon: -43.27,
    });

    const all = (await ctx.app.inject({ method: 'GET', url: '/places?limit=2' })).json();
    assert.equal(all.items.length, 2);
    assert.equal(all.total, 3);
    assert.equal(all.totalPages, 2);

    const nature = (
      await ctx.app.inject({ method: 'GET', url: '/places?environment=nature' })
    ).json();
    assert.equal(nature.total, 2);

    const byName = (await ctx.app.inject({ method: 'GET', url: '/places?q=JARAGUA' })).json();
    assert.equal(byName.total, 1);
    assert.equal(byName.items[0].name, 'Pico do Jaraguá');
  });

  it('rejects invalid query parameters', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/places?limit=1000' });
    assert.equal(res.statusCode, 400);
  });

  it('returns 404 for an unknown id and 400 for a malformed id', async () => {
    const missing = await ctx.app.inject({ method: 'GET', url: `/places/${'a'.repeat(24)}` });
    assert.equal(missing.statusCode, 404);
    assert.equal(missing.json().error.code, 'PLACE_NOT_FOUND');
    const malformed = await ctx.app.inject({ method: 'GET', url: '/places/abc' });
    assert.equal(malformed.statusCode, 400);
  });
});

describe('PATCH /places/:id (RN-04, RN-05)', () => {
  const patch = (id: string, payload: unknown) =>
    ctx.app.inject({ method: 'PATCH', url: `/places/${id}`, payload: payload as object });

  it('edits allowed fields', async () => {
    const { id } = (await create(validPark)).json();
    const res = await patch(id, { description: 'Descrição corrigida.' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().description, 'Descrição corrigida.');
    assert.equal(res.json().id, id);
  });

  it('refuses a second edit on the same day and allows it on the next day', async () => {
    const { id } = (await create(validPark)).json();
    assert.equal((await patch(id, { description: 'Primeira edição.' })).statusCode, 200);

    const second = await patch(id, { description: 'Segunda edição.' });
    assert.equal(second.statusCode, 429);
    assert.equal(second.json().error.code, 'EDIT_LIMIT_EXCEEDED');

    // Mesmo dia local (23:30 em São Paulo) ainda é recusado...
    ctx.clock.now = new Date('2026-11-20T02:30:00Z');
    assert.equal((await patch(id, { description: 'Ainda hoje.' })).statusCode, 429);

    // ...e após a meia-noite local (00:00 em São Paulo) volta a ser permitido.
    ctx.clock.now = new Date('2026-11-20T03:00:00Z');
    assert.equal((await patch(id, { description: 'Dia seguinte.' })).statusCode, 200);
  });

  it('does not consume the daily edit on validation failures', async () => {
    const { id } = (await create(validPark)).json();
    assert.equal((await patch(id, { category: 'trail' })).statusCode, 400); // park/urban → trail/urban
    assert.equal((await patch(id, { description: 'Válida.' })).statusCode, 200);
  });

  it('keeps the id immutable and rejects empty/unknown bodies', async () => {
    const { id } = (await create(validPark)).json();
    assert.equal((await patch(id, { id: 'b'.repeat(24) })).statusCode, 400);
    assert.equal((await patch(id, {})).statusCode, 400);
    assert.equal((await patch(id, { lat: -23 })).statusCode, 400); // lat sem lon
  });

  it('applies RN-01 validations to the merged result', async () => {
    const { id } = (await create(validPark)).json();
    const res = await patch(id, { environment: 'nature' }); // park só aceita urban
    assert.equal(res.statusCode, 400);
  });

  it('refuses an edit that would duplicate another place', async () => {
    await create(validPark);
    const other = (
      await create({ ...validPark, name: 'Outro Parque', lat: -23.5874 + 0.002 })
    ).json();
    const res = await patch(other.id, {
      lat: validPark.lat,
      lon: validPark.lon,
      name: 'Parque Ibirapuera',
    });
    assert.equal(res.statusCode, 409);
  });

  it('returns 404 for an unknown place', async () => {
    assert.equal((await patch('c'.repeat(24), { description: 'x' })).statusCode, 404);
  });
});

describe('DELETE /places/:id (RN-06)', () => {
  it('hard-deletes the place', async () => {
    const { id } = (await create(validPark)).json();
    const res = await ctx.app.inject({ method: 'DELETE', url: `/places/${id}` });
    assert.equal(res.statusCode, 204);
    assert.equal((await ctx.app.inject({ method: 'GET', url: `/places/${id}` })).statusCode, 404);
    assert.equal(
      (await ctx.app.inject({ method: 'DELETE', url: `/places/${id}` })).statusCode,
      404,
    );
  });
});

describe('misc', () => {
  it('serves health, OpenAPI JSON and Swagger UI', async () => {
    assert.equal((await ctx.app.inject({ method: 'GET', url: '/health' })).json().status, 'ok');
    const spec = (await ctx.app.inject({ method: 'GET', url: '/openapi.json' })).json();
    assert.equal(spec.openapi, '3.0.3');
    assert.ok(spec.paths['/places']);
    const docs = await ctx.app.inject({ method: 'GET', url: '/docs' });
    assert.ok([200, 301, 302].includes(docs.statusCode), `got ${docs.statusCode}`);
  });

  it('answers unknown routes with the standard error body', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/nope' });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().error.code, 'ROUTE_NOT_FOUND');
  });
});
