import { environmentMismatchMessage, isEnvironmentAllowed } from '../domain/categories.js';
import { localDay } from '../domain/dates.js';
import { haversineMeters, toGeoPoint } from '../domain/geo.js';
import type { GeoPoint, NewPlace, Place, PlacePatch } from '../domain/place.js';
import { areNamesSimilar } from '../domain/similarity.js';
import { AppError, notFound, validationError } from '../errors.js';
import type { CreatePlaceInput, ListPlacesQuery, UpdatePlaceInput } from '../http/schemas.js';
import type { PlaceRepository } from '../repositories/place-repository.js';
import type { WeatherResponse, WeatherService } from '../weather/weather-service.js';

export interface PlaceServiceOptions {
  duplicateRadiusMeters: number;
  timeZone: string;
  now?: () => Date;
}

export interface PlaceListResult {
  items: Place[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export class PlaceService {
  private readonly now: () => Date;

  constructor(
    private readonly repository: PlaceRepository,
    private readonly weather: WeatherService,
    private readonly options: PlaceServiceOptions,
  ) {
    this.now = options.now ?? (() => new Date());
  }

  /** RN-01 + RN-03 */
  async create(input: CreatePlaceInput): Promise<Place> {
    const newPlace: NewPlace = {
      name: input.name,
      description: input.description,
      category: input.category,
      environment: input.environment,
      location: toGeoPoint(input.lat, input.lon),
    };
    await this.assertNotDuplicate(newPlace.category, newPlace.name, newPlace.location);
    return this.repository.insert(newPlace, this.now());
  }

  /** RN-02 */
  async list(query: ListPlacesQuery): Promise<PlaceListResult> {
    const { items, total } = await this.repository.list(
      { category: query.category, environment: query.environment, q: query.q },
      { skip: (query.page - 1) * query.limit, limit: query.limit },
    );
    return {
      items,
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  /** RN-02 */
  async get(id: string): Promise<Place> {
    const place = await this.repository.findById(id);
    if (!place) throw notFound('Place', id);
    return place;
  }

  /** RN-04 + RN-05 */
  async update(id: string, input: UpdatePlaceInput): Promise<Place> {
    const current = await this.get(id);
    const today = localDay(this.now(), this.options.timeZone);

    // Falha rápida; a garantia real (sem corrida) é a escrita condicional no repositório.
    if (current.lastEditedDay === today) throw this.editLimitError(today);

    const patch: PlacePatch = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.description !== undefined) patch.description = input.description;
    if (input.category !== undefined) patch.category = input.category;
    if (input.environment !== undefined) patch.environment = input.environment;
    if (input.lat !== undefined && input.lon !== undefined) {
      patch.location = toGeoPoint(input.lat, input.lon);
    }

    const merged = { ...current, ...patch };
    if (!isEnvironmentAllowed(merged.category, merged.environment)) {
      throw validationError([
        {
          path: 'environment',
          message: environmentMismatchMessage(merged.category, merged.environment),
        },
      ]);
    }

    // As mesmas regras de cadastro valem na edição: não pode virar duplicata de outro local.
    if (patch.name !== undefined || patch.category !== undefined || patch.location !== undefined) {
      await this.assertNotDuplicate(merged.category, merged.name, merged.location, id);
    }

    const outcome = await this.repository.updateIfNotEditedOn(id, patch, today, this.now());
    switch (outcome.status) {
      case 'updated':
        return outcome.place;
      case 'limit_reached':
        throw this.editLimitError(today);
      case 'not_found':
        throw notFound('Place', id);
    }
  }

  /** RN-06 — exclusão física (hard delete). */
  async delete(id: string): Promise<void> {
    const deleted = await this.repository.delete(id);
    if (!deleted) throw notFound('Place', id);
  }

  /** RN-07 */
  async getWeather(id: string): Promise<WeatherResponse> {
    const place = await this.get(id);
    return this.weather.getForPlace(place);
  }

  private async assertNotDuplicate(
    category: Place['category'],
    name: string,
    location: GeoPoint,
    excludeId?: string,
  ): Promise<void> {
    const nearby = await this.repository.findNearbySameCategory(
      category,
      location,
      this.options.duplicateRadiusMeters,
      excludeId,
    );
    const duplicate = nearby.find((candidate) => areNamesSimilar(candidate.name, name));
    if (duplicate) {
      throw new AppError(
        409,
        'DUPLICATE_PLACE',
        `A place of category "${category}" with a similar name already exists within ${this.options.duplicateRadiusMeters} m.`,
        {
          existingPlaceId: duplicate.id,
          existingPlaceName: duplicate.name,
          distanceMeters: Math.round(haversineMeters(duplicate.location, location)),
        },
      );
    }
  }

  private editLimitError(day: string): AppError {
    return new AppError(
      429,
      'EDIT_LIMIT_EXCEEDED',
      `This place has already been edited today (${day}, ${this.options.timeZone}). Each place can be edited at most once per day.`,
      { day, timeZone: this.options.timeZone },
    );
  }
}
