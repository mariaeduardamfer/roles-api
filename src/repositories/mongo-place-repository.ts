import { ObjectId, type Collection, type Db, type Filter } from 'mongodb';
import type { Category, Environment } from '../domain/categories.js';
import type { GeoPoint, NewPlace, Place, PlacePatch } from '../domain/place.js';
import { normalizeName } from '../domain/similarity.js';
import type {
  Pagination,
  PlaceFilters,
  PlaceRepository,
  UpdateOutcome,
} from './place-repository.js';

interface PlaceDoc {
  _id: ObjectId;
  name: string;
  /** Nome normalizado (sem acentos/pontuação, minúsculo) — usado na busca `q`. */
  nameNormalized: string;
  description: string;
  category: Category;
  environment: Environment;
  /** GeoJSON Point com índice 2dsphere. */
  location: GeoPoint;
  createdAt: Date;
  updatedAt: Date;
  lastEditedDay: string | null;
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function toPlace(doc: PlaceDoc): Place {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    description: doc.description,
    category: doc.category,
    environment: doc.environment,
    location: doc.location,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    lastEditedDay: doc.lastEditedDay,
  };
}

export class MongoPlaceRepository implements PlaceRepository {
  private readonly collection: Collection<PlaceDoc>;

  constructor(db: Db) {
    this.collection = db.collection<PlaceDoc>('places');
  }

  async ensureIndexes(): Promise<void> {
    await this.collection.createIndex({ location: '2dsphere' });
    await this.collection.createIndex({ createdAt: -1, _id: -1 });
    await this.collection.createIndex({ category: 1, environment: 1 });
  }

  async insert(place: NewPlace, now: Date): Promise<Place> {
    const doc: PlaceDoc = {
      _id: new ObjectId(),
      name: place.name,
      nameNormalized: normalizeName(place.name),
      description: place.description,
      category: place.category,
      environment: place.environment,
      location: place.location,
      createdAt: now,
      updatedAt: now,
      lastEditedDay: null,
    };
    await this.collection.insertOne(doc);
    return toPlace(doc);
  }

  async findById(id: string): Promise<Place | null> {
    const doc = await this.collection.findOne({ _id: new ObjectId(id) });
    return doc ? toPlace(doc) : null;
  }

  async list(
    filters: PlaceFilters,
    { skip, limit }: Pagination,
  ): Promise<{ items: Place[]; total: number }> {
    const filter: Filter<PlaceDoc> = {};
    if (filters.category) filter.category = filters.category;
    if (filters.environment) filter.environment = filters.environment;
    if (filters.q) {
      const normalized = normalizeName(filters.q);
      // Termo só com pontuação não casa com nada.
      filter.nameNormalized = normalized ? { $regex: escapeRegex(normalized) } : { $in: [] };
    }
    const [docs, total] = await Promise.all([
      this.collection
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      this.collection.countDocuments(filter),
    ]);
    return { items: docs.map(toPlace), total };
  }

  async findNearbySameCategory(
    category: Category,
    point: GeoPoint,
    radiusMeters: number,
    excludeId?: string,
  ): Promise<Place[]> {
    const filter: Filter<PlaceDoc> = {
      category,
      location: { $nearSphere: { $geometry: point, $maxDistance: radiusMeters } },
    };
    if (excludeId) filter._id = { $ne: new ObjectId(excludeId) };
    const docs = await this.collection.find(filter).limit(50).toArray();
    return docs.map(toPlace);
  }

  async updateIfNotEditedOn(
    id: string,
    patch: PlacePatch,
    day: string,
    now: Date,
  ): Promise<UpdateOutcome> {
    const _id = new ObjectId(id);
    const set: Partial<PlaceDoc> = { updatedAt: now, lastEditedDay: day };
    if (patch.name !== undefined) {
      set.name = patch.name;
      set.nameNormalized = normalizeName(patch.name);
    }
    if (patch.description !== undefined) set.description = patch.description;
    if (patch.category !== undefined) set.category = patch.category;
    if (patch.environment !== undefined) set.environment = patch.environment;
    if (patch.location !== undefined) set.location = patch.location;

    // Atômico: só atualiza se o local não foi editado hoje (null/ausente também casam com $ne).
    const updated = await this.collection.findOneAndUpdate(
      { _id, lastEditedDay: { $ne: day } },
      { $set: set },
      { returnDocument: 'after' },
    );
    if (updated) return { status: 'updated', place: toPlace(updated) };

    const exists = await this.collection.countDocuments({ _id }, { limit: 1 });
    return exists ? { status: 'limit_reached' } : { status: 'not_found' };
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.collection.deleteOne({ _id: new ObjectId(id) });
    return result.deletedCount === 1;
  }
}
