import { haversineMeters } from '../../src/domain/geo.js';
import type { Category } from '../../src/domain/categories.js';
import type { GeoPoint, NewPlace, Place, PlacePatch } from '../../src/domain/place.js';
import { normalizeName } from '../../src/domain/similarity.js';
import type {
  Pagination,
  PlaceFilters,
  PlaceRepository,
  UpdateOutcome,
} from '../../src/repositories/place-repository.js';

/** Implementação em memória do contrato PlaceRepository, usada nos testes de API (sem MongoDB). */
export class InMemoryPlaceRepository implements PlaceRepository {
  private readonly places = new Map<string, Place>();
  private sequence = 0;

  async ensureIndexes(): Promise<void> {}

  async insert(place: NewPlace, now: Date): Promise<Place> {
    this.sequence += 1;
    const id = this.sequence.toString(16).padStart(24, '0');
    const created: Place = { id, ...place, createdAt: now, updatedAt: now, lastEditedDay: null };
    this.places.set(id, created);
    return { ...created };
  }

  async findById(id: string): Promise<Place | null> {
    const place = this.places.get(id);
    return place ? { ...place } : null;
  }

  async list(filters: PlaceFilters, { skip, limit }: Pagination) {
    const q = filters.q ? normalizeName(filters.q) : undefined;
    const all = [...this.places.values()]
      .filter((p) => !filters.category || p.category === filters.category)
      .filter((p) => !filters.environment || p.environment === filters.environment)
      .filter((p) => q === undefined || (q !== '' && normalizeName(p.name).includes(q)))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
    return { items: all.slice(skip, skip + limit).map((p) => ({ ...p })), total: all.length };
  }

  async findNearbySameCategory(
    category: Category,
    point: GeoPoint,
    radiusMeters: number,
    excludeId?: string,
  ): Promise<Place[]> {
    return [...this.places.values()]
      .filter((p) => p.category === category && p.id !== excludeId)
      .map((p) => ({ p, d: haversineMeters(p.location, point) }))
      .filter(({ d }) => d <= radiusMeters)
      .sort((a, b) => a.d - b.d)
      .map(({ p }) => ({ ...p }));
  }

  async updateIfNotEditedOn(
    id: string,
    patch: PlacePatch,
    day: string,
    now: Date,
  ): Promise<UpdateOutcome> {
    const current = this.places.get(id);
    if (!current) return { status: 'not_found' };
    if (current.lastEditedDay === day) return { status: 'limit_reached' };
    const updated: Place = { ...current, ...patch, updatedAt: now, lastEditedDay: day };
    this.places.set(id, updated);
    return { status: 'updated', place: { ...updated } };
  }

  async delete(id: string): Promise<boolean> {
    return this.places.delete(id);
  }
}
