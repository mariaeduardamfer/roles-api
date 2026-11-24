import type {
  CachedForecast,
  Forecast,
  ForecastProvider,
  WeatherCache,
} from '../../src/weather/types.js';

export const sampleForecast: Forecast = {
  timezone: 'America/Sao_Paulo',
  current: { time: '2026-11-19T10:00', temperatureC: 24, precipitationMm: 0 },
  daily: [
    {
      date: '2026-11-19',
      temperatureMaxC: 28,
      temperatureMinC: 18,
      precipitationSumMm: 1.2,
      precipitationProbabilityMaxPercent: 40,
      sunrise: '2026-11-19T05:30',
      sunset: '2026-11-19T18:35',
    },
  ],
};

export class FakeProvider implements ForecastProvider {
  calls: Array<{ lat: number; lon: number }> = [];
  failWith: Error | null = null;

  async fetchForecast(lat: number, lon: number): Promise<Forecast> {
    this.calls.push({ lat, lon });
    if (this.failWith) throw this.failWith;
    return sampleForecast;
  }
}

export class MemoryWeatherCache implements WeatherCache {
  readonly store = new Map<string, CachedForecast>();
  async get(key: string) {
    return this.store.get(key) ?? null;
  }
  async set(key: string, value: CachedForecast) {
    this.store.set(key, value);
  }
}

export const validPark = {
  name: 'Parque do Ibirapuera',
  description: 'Maior parque urbano de São Paulo.',
  category: 'park',
  environment: 'urban',
  lat: -23.5874,
  lon: -46.6576,
};
