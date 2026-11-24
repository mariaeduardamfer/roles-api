import type { Collection, Db } from 'mongodb';
import type { CachedForecast, Forecast, WeatherCache } from './types.js';

interface WeatherCacheDoc {
  _id: string; // coordenada arredondada: "-23.55,-46.63"
  forecast: Forecast;
  fetchedAt: Date;
  expiresAt: Date;
}

/** Cache de previsão no MongoDB com índice TTL (otimização opcional da RN-07). */
export class MongoWeatherCache implements WeatherCache {
  private readonly collection: Collection<WeatherCacheDoc>;

  constructor(db: Db) {
    this.collection = db.collection<WeatherCacheDoc>('weather_cache');
  }

  async ensureIndexes(): Promise<void> {
    // expireAfterSeconds: 0 → o documento expira no instante indicado em `expiresAt`.
    await this.collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  }

  async get(key: string): Promise<CachedForecast | null> {
    const doc = await this.collection.findOne({ _id: key });
    // O monitor de TTL do MongoDB roda a cada ~60 s: conferimos a expiração na leitura.
    if (!doc || doc.expiresAt.getTime() <= Date.now()) return null;
    return { forecast: doc.forecast, fetchedAt: doc.fetchedAt };
  }

  async set(key: string, value: CachedForecast, ttlSeconds: number): Promise<void> {
    await this.collection.replaceOne(
      { _id: key },
      {
        forecast: value.forecast,
        fetchedAt: value.fetchedAt,
        expiresAt: new Date(value.fetchedAt.getTime() + ttlSeconds * 1000),
      },
      { upsert: true },
    );
  }
}
