import type { GeoPoint } from './place.js';

const EARTH_RADIUS_METERS = 6_371_008.8;

/** Converte lat/lon (entrada da API) para GeoJSON Point (lon, lat). */
export function toGeoPoint(lat: number, lon: number): GeoPoint {
  return { type: 'Point', coordinates: [lon, lat] };
}

/** Distância em metros entre dois pontos (fórmula de Haversine). */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const [lonA, latA] = a.coordinates;
  const [lonB, latB] = b.coordinates;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(latB - latA);
  const dLon = toRad(lonB - lonA);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(latA)) * Math.cos(toRad(latB)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}
