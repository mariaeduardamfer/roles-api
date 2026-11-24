/**
 * Categorias de local e ambientes compatíveis (RN-01).
 * Esta tabela é normativa — não altere sem aprovação explícita.
 */
export const ENVIRONMENTS = ['nature', 'urban'] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export const CATEGORIES = [
  'trail',
  'waterfall',
  'peak',
  'camp_site',
  'viewpoint',
  'beach',
  'nature_reserve',
  'lake',
  'park',
  'botanical_garden',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_ENVIRONMENTS: Readonly<Record<Category, readonly Environment[]>> = {
  trail: ['nature'],
  waterfall: ['nature'],
  peak: ['nature'],
  camp_site: ['nature'],
  viewpoint: ['nature', 'urban'],
  beach: ['nature', 'urban'],
  nature_reserve: ['nature', 'urban'],
  lake: ['nature', 'urban'],
  park: ['urban'],
  botanical_garden: ['urban'],
};

export function isEnvironmentAllowed(category: Category, environment: Environment): boolean {
  return CATEGORY_ENVIRONMENTS[category].includes(environment);
}

export function environmentMismatchMessage(category: Category, environment: Environment): string {
  return `environment "${environment}" is not allowed for category "${category}" (allowed: ${CATEGORY_ENVIRONMENTS[category].join(', ')})`;
}
