import type { Place } from '../domain/place.js';
import { cacheKey, roundCoordinate } from './normalize.js';
import type { Forecast, ForecastProvider, WeatherCache } from './types.js';

export const WEATHER_ATTRIBUTION = {
  provider: 'Open-Meteo',
  url: 'https://open-meteo.com/',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  text: 'Weather data by Open-Meteo.com',
} as const;

export interface WeatherResponse {
  placeId: string;
  /** Coordenadas efetivamente consultadas (arredondadas a 2 casas decimais). */
  queriedCoordinates: { lat: number; lon: number };
  cached: boolean;
  fetchedAt: string;
  forecast: Forecast;
  attribution: typeof WEATHER_ATTRIBUTION;
}

interface Logger {
  warn(obj: unknown, msg?: string): void;
}

export class WeatherService {
  constructor(
    private readonly provider: ForecastProvider,
    private readonly cache: WeatherCache | null,
    private readonly ttlSeconds: number,
    private readonly logger: Logger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getForPlace(place: Place): Promise<WeatherResponse> {
    const [lon, lat] = place.location.coordinates;
    const queried = { lat: roundCoordinate(lat), lon: roundCoordinate(lon) };
    const key = cacheKey(lat, lon);
    const cacheEnabled = this.cache !== null && this.ttlSeconds > 0;

    if (cacheEnabled) {
      try {
        const hit = await this.cache!.get(key);
        if (hit) return this.toResponse(place.id, queried, hit.forecast, hit.fetchedAt, true);
      } catch (error) {
        // Falha de cache nunca derruba a consulta: degradamos para o provedor.
        this.logger.warn({ err: error }, 'weather cache read failed');
      }
    }

    const forecast = await this.provider.fetchForecast(queried.lat, queried.lon);
    const fetchedAt = this.now();

    if (cacheEnabled) {
      try {
        await this.cache!.set(key, { forecast, fetchedAt }, this.ttlSeconds);
      } catch (error) {
        this.logger.warn({ err: error }, 'weather cache write failed');
      }
    }
    return this.toResponse(place.id, queried, forecast, fetchedAt, false);
  }

  private toResponse(
    placeId: string,
    queriedCoordinates: { lat: number; lon: number },
    forecast: Forecast,
    fetchedAt: Date,
    cached: boolean,
  ): WeatherResponse {
    return {
      placeId,
      queriedCoordinates,
      cached,
      fetchedAt: fetchedAt.toISOString(),
      forecast,
      attribution: WEATHER_ATTRIBUTION,
    };
  }
}
