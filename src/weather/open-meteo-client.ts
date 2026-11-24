import { z } from 'zod';
import { AppError } from '../errors.js';
import { normalizeForecast } from './normalize.js';
import type { Forecast, ForecastProvider } from './types.js';

const nullableNumbers = z.array(z.number().nullable()).optional();
const nullableStrings = z.array(z.string().nullable()).optional();

const openMeteoResponseSchema = z.object({
  timezone: z.string(),
  current: z
    .object({
      time: z.string(),
      temperature_2m: z.number().nullable().optional(),
      precipitation: z.number().nullable().optional(),
    })
    .optional(),
  daily: z.object({
    time: z.array(z.string()),
    temperature_2m_max: nullableNumbers,
    temperature_2m_min: nullableNumbers,
    precipitation_sum: nullableNumbers,
    precipitation_probability_max: nullableNumbers,
    sunrise: nullableStrings,
    sunset: nullableStrings,
  }),
});

export const FORECAST_DAYS = 7;

export class OpenMeteoClient implements ForecastProvider {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs: number,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async fetchForecast(lat: number, lon: number): Promise<Forecast> {
    const url = new URL(`${this.baseUrl.replace(/\/+$/, '')}/forecast`);
    url.searchParams.set('latitude', String(lat));
    url.searchParams.set('longitude', String(lon));
    url.searchParams.set('current', 'temperature_2m,precipitation');
    url.searchParams.set(
      'daily',
      [
        'temperature_2m_max',
        'temperature_2m_min',
        'precipitation_sum',
        'precipitation_probability_max',
        'sunrise',
        'sunset',
      ].join(','),
    );
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('forecast_days', String(FORECAST_DAYS));

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        headers: {
          accept: 'application/json',
          'user-agent': 'roles-api/1.0 (educational project)',
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new AppError(
        502,
        'WEATHER_PROVIDER_UNAVAILABLE',
        'The weather provider could not be reached (network error or timeout). Try again later.',
      );
    }

    if (response.status === 429) {
      const retryAfter = response.headers.get('retry-after');
      throw new AppError(
        503,
        'WEATHER_PROVIDER_RATE_LIMITED',
        'The weather provider is rate limiting requests. Try again later.',
        undefined,
        retryAfter ? { 'Retry-After': retryAfter } : { 'Retry-After': '60' },
      );
    }
    if (response.status >= 500) {
      throw new AppError(
        502,
        'WEATHER_PROVIDER_UNAVAILABLE',
        `The weather provider failed with status ${response.status}. Try again later.`,
      );
    }
    if (!response.ok) {
      throw new AppError(
        502,
        'WEATHER_PROVIDER_ERROR',
        `The weather provider rejected the request with status ${response.status}.`,
      );
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new AppError(
        502,
        'WEATHER_PROVIDER_INVALID_RESPONSE',
        'The weather provider returned invalid JSON.',
      );
    }
    const parsed = openMeteoResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(
        502,
        'WEATHER_PROVIDER_INVALID_RESPONSE',
        'The weather provider returned an unexpected payload.',
      );
    }
    return normalizeForecast(parsed.data);
  }
}
