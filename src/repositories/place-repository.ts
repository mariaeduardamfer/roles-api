import type { Category, Environment } from '../domain/categories.js';
import type { GeoPoint, NewPlace, Place, PlacePatch } from '../domain/place.js';

export interface PlaceFilters {
  category?: Category;
  environment?: Environment;
  /** Busca por trecho do nome (case/acento-insensível). */
  q?: string;
}

export interface Pagination {
  skip: number;
  limit: number;
}

export type UpdateOutcome =
  { status: 'updated'; place: Place } | { status: 'not_found' } | { status: 'limit_reached' };

export interface PlaceRepository {
  ensureIndexes(): Promise<void>;
  insert(place: NewPlace, now: Date): Promise<Place>;
  findById(id: string): Promise<Place | null>;
  list(filters: PlaceFilters, pagination: Pagination): Promise<{ items: Place[]; total: number }>;
  /** Locais da mesma categoria a até `radiusMeters` do ponto (mais próximos primeiro). */
  findNearbySameCategory(
    category: Category,
    point: GeoPoint,
    radiusMeters: number,
    excludeId?: string,
  ): Promise<Place[]>;
  /**
   * Atualiza o local SOMENTE se ele ainda não foi editado em `day` (RN-05).
   * A checagem e a escrita são atômicas (uma única operação no banco).
   */
  updateIfNotEditedOn(
    id: string,
    patch: PlacePatch,
    day: string,
    now: Date,
  ): Promise<UpdateOutcome>;
  delete(id: string): Promise<boolean>;
}
