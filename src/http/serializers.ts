import type { Place } from '../domain/place.js';

/** Representação pública do local: lat/lon na saída, simétrica à entrada. */
export function serializePlace(place: Place) {
  const [lon, lat] = place.location.coordinates;
  return {
    id: place.id,
    name: place.name,
    description: place.description,
    category: place.category,
    environment: place.environment,
    lat,
    lon,
    createdAt: place.createdAt.toISOString(),
    updatedAt: place.updatedAt.toISOString(),
  };
}
