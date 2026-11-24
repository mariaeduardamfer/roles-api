import type { Forecast, OpenMeteoForecast } from './types.js';

/** Converte a resposta bruta do Open-Meteo no contrato estável desta API. */
export function normalizeForecast(raw: OpenMeteoForecast): Forecast {
  const { daily } = raw;
  const at = <T>(list: T[] | undefined, index: number): T | null => list?.[index] ?? null;

  return {
    timezone: raw.timezone,
    current: raw.current
      ? {
          time: raw.current.time,
          temperatureC: raw.current.temperature_2m ?? null,
          precipitationMm: raw.current.precipitation ?? null,
        }
      : null,
    daily: daily.time.map((date, index) => ({
      date,
      temperatureMaxC: at(daily.temperature_2m_max, index),
      temperatureMinC: at(daily.temperature_2m_min, index),
      precipitationSumMm: at(daily.precipitation_sum, index),
      precipitationProbabilityMaxPercent: at(daily.precipitation_probability_max, index),
      sunrise: at(daily.sunrise, index),
      sunset: at(daily.sunset, index),
    })),
  };
}

/** Arredonda para 2 casas decimais (chave de cache por coordenada — RN-07). Evita "-0". */
export function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100 + 0;
}

export function cacheKey(lat: number, lon: number): string {
  return `${roundCoordinate(lat).toFixed(2)},${roundCoordinate(lon).toFixed(2)}`;
}
