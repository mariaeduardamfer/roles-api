export interface DailyForecast {
  date: string;
  temperatureMaxC: number | null;
  temperatureMinC: number | null;
  precipitationSumMm: number | null;
  precipitationProbabilityMaxPercent: number | null;
  /** ISO 8601 local (fuso do local, sem offset), ex.: 2026-11-19T05:32 */
  sunrise: string | null;
  sunset: string | null;
}

export interface Forecast {
  timezone: string;
  current: { time: string; temperatureC: number | null; precipitationMm: number | null } | null;
  daily: DailyForecast[];
}

/** Subconjunto da resposta do Open-Meteo Forecast que a API consome. */
export interface OpenMeteoForecast {
  timezone: string;
  current?: {
    time: string;
    temperature_2m?: number | null;
    precipitation?: number | null;
  };
  daily: {
    time: string[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    precipitation_sum?: (number | null)[];
    precipitation_probability_max?: (number | null)[];
    sunrise?: (string | null)[];
    sunset?: (string | null)[];
  };
}

export interface ForecastProvider {
  fetchForecast(lat: number, lon: number): Promise<Forecast>;
}

export interface CachedForecast {
  forecast: Forecast;
  fetchedAt: Date;
}

export interface WeatherCache {
  get(key: string): Promise<CachedForecast | null>;
  set(key: string, value: CachedForecast, ttlSeconds: number): Promise<void>;
}
