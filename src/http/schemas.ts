import { z } from 'zod';
import {
  CATEGORIES,
  ENVIRONMENTS,
  environmentMismatchMessage,
  isEnvironmentAllowed,
} from '../domain/categories.js';
import {
  DESCRIPTION_MAX_LENGTH,
  DESCRIPTION_MIN_LENGTH,
  NAME_MAX_LENGTH,
  NAME_MIN_LENGTH,
} from '../domain/limits.js';

/** Texto de uma linha, sem caracteres de controle (conteúdo do cliente é não confiável). */
const singleLineText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((value) => !/\p{Cc}/u.test(value), 'must not contain control characters');

const nameField = singleLineText(NAME_MIN_LENGTH, NAME_MAX_LENGTH);
const descriptionField = singleLineText(DESCRIPTION_MIN_LENGTH, DESCRIPTION_MAX_LENGTH);
const categoryField = z.enum(CATEGORIES);
const environmentField = z.enum(ENVIRONMENTS);
const latField = z.number().min(-90).max(90);
const lonField = z.number().min(-180).max(180);

export const placeIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'must be a 24-character hexadecimal id');

/** RN-01 — todos os campos são obrigatórios; ambiente compatível com a categoria. */
export const createPlaceSchema = z
  .object({
    name: nameField,
    description: descriptionField,
    category: categoryField,
    environment: environmentField,
    lat: latField,
    lon: lonField,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!isEnvironmentAllowed(value.category, value.environment)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['environment'],
        message: environmentMismatchMessage(value.category, value.environment),
      });
    }
  });

/**
 * RN-04 — campos editáveis: name, description, category, environment, lat + lon (juntos).
 * O identificador é imutável: qualquer campo desconhecido (inclusive `id`) é rejeitado.
 */
export const updatePlaceSchema = z
  .object({
    name: nameField.optional(),
    description: descriptionField.optional(),
    category: categoryField.optional(),
    environment: environmentField.optional(),
    lat: latField.optional(),
    lon: lonField.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'at least one editable field must be provided',
  })
  .refine((value) => (value.lat === undefined) === (value.lon === undefined), {
    message: '"lat" and "lon" must be provided together',
    path: ['lat'],
  });

export const listPlacesQuerySchema = z.object({
  category: categoryField.optional(),
  environment: environmentField.optional(),
  q: z.string().trim().min(1).max(NAME_MAX_LENGTH).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreatePlaceInput = z.infer<typeof createPlaceSchema>;
export type UpdatePlaceInput = z.infer<typeof updatePlaceSchema>;
export type ListPlacesQuery = z.infer<typeof listPlacesQuerySchema>;
