import type { Category, Environment } from './categories.js';

/** GeoJSON Point. Atenção: a ordem das coordenadas é [longitude, latitude]. */
export interface GeoPoint {
  type: 'Point';
  coordinates: [lon: number, lat: number];
}

export interface Place {
  id: string;
  name: string;
  description: string;
  category: Category;
  environment: Environment;
  location: GeoPoint;
  createdAt: Date;
  updatedAt: Date;
  /** Dia (YYYY-MM-DD, no fuso APP_TIMEZONE) da última edição; null se nunca editado. */
  lastEditedDay: string | null;
}

export interface NewPlace {
  name: string;
  description: string;
  category: Category;
  environment: Environment;
  location: GeoPoint;
}

export type PlacePatch = Partial<NewPlace>;
