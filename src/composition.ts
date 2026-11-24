import type { Config } from './config.js';
import { connectMongo } from './db/mongo.js';
import { MongoPlaceRepository } from './repositories/mongo-place-repository.js';
import { PlaceService } from './services/place-service.js';
import { OpenMeteoClient } from './weather/open-meteo-client.js';
import { MongoWeatherCache } from './weather/mongo-weather-cache.js';
import { WeatherService } from './weather/weather-service.js';

/** Monta o grafo de dependências de produção (Mongo + Open-Meteo). */
export async function createProductionServices(
  config: Config,
  logger: { warn(obj: unknown, msg?: string): void },
) {
  const { client, db } = await connectMongo(config);

  const repository = new MongoPlaceRepository(db);
  await repository.ensureIndexes();

  const cache = new MongoWeatherCache(db);
  await cache.ensureIndexes();

  const weather = new WeatherService(
    new OpenMeteoClient(config.OPEN_METEO_BASE_URL, config.OPEN_METEO_TIMEOUT_MS),
    cache,
    config.WEATHER_CACHE_TTL_SECONDS,
    logger,
  );
  const placeService = new PlaceService(repository, weather, {
    duplicateRadiusMeters: config.DUPLICATE_RADIUS_METERS,
    timeZone: config.APP_TIMEZONE,
  });

  return { client, placeService };
}
