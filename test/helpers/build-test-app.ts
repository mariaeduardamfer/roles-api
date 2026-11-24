import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/http/app.js';
import { PlaceService } from '../../src/services/place-service.js';
import { WeatherService } from '../../src/weather/weather-service.js';
import { FakeProvider, MemoryWeatherCache } from './fakes.js';
import { InMemoryPlaceRepository } from './in-memory-repository.js';

export interface TestContext {
  app: FastifyInstance;
  provider: FakeProvider;
  cache: MemoryWeatherCache;
  clock: { now: Date };
}

export async function buildTestApp(): Promise<TestContext> {
  const provider = new FakeProvider();
  const cache = new MemoryWeatherCache();
  // Relógio controlável: 2026-11-19 12:00 em São Paulo.
  const clock = { now: new Date('2026-11-19T15:00:00Z') };
  const now = () => clock.now;
  const logger = { warn: () => {} };

  const weather = new WeatherService(provider, cache, 3600, logger, now);
  const placeService = new PlaceService(new InMemoryPlaceRepository(), weather, {
    duplicateRadiusMeters: 100,
    timeZone: 'America/Sao_Paulo',
    now,
  });
  const app = await buildApp({ config: { LOG_LEVEL: 'silent' }, placeService });
  return { app, provider, cache, clock };
}
