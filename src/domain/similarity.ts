/**
 * Critério de "nome semelhante" da RN-03 (determinístico).
 *
 * 1. Normalização: minúsculas, sem acentos, sem pontuação, espaços colapsados.
 * 2. Tokens: palavras normalizadas, descartando conectivos ("de", "do", "da", "e"...).
 * 3. Dois nomes são semelhantes se QUALQUER uma das condições for verdadeira:
 *    a. mesmos tokens na mesma ordem (ex.: "Parque do Ibirapuera" ≈ "parque ibirapuera");
 *    b. similaridade de Levenshtein >= 0,80 entre as strings de tokens (tolera erros de digitação);
 *    b'. idem, com os tokens ordenados alfabeticamente (tolera troca de ordem);
 *    c. todos os tokens do nome mais curto estão no mais longo, e o mais curto tem >= 2 tokens
 *       (ex.: "Cachoeira Véu da Noiva" ≈ "Cachoeira Véu da Noiva - Trilha Norte").
 */
export const SIMILARITY_THRESHOLD = 0.8;

const STOPWORDS = new Set([
  'a',
  'o',
  'as',
  'os',
  'de',
  'do',
  'da',
  'dos',
  'das',
  'e',
  'em',
  'no',
  'na',
]);

export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(name: string): string[] {
  const all = normalizeName(name).split(' ').filter(Boolean);
  const meaningful = all.filter((token) => !STOPWORDS.has(token));
  return meaningful.length > 0 ? meaningful : all;
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

export function levenshteinRatio(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 1 : 1 - levenshteinDistance(a, b) / longest;
}

export function areNamesSimilar(nameA: string, nameB: string): boolean {
  const tokensA = tokenize(nameA);
  const tokensB = tokenize(nameB);
  if (tokensA.length === 0 || tokensB.length === 0) return false;

  const keyA = tokensA.join(' ');
  const keyB = tokensB.join(' ');
  if (keyA === keyB) return true;
  if (levenshteinRatio(keyA, keyB) >= SIMILARITY_THRESHOLD) return true;

  const sortedA = [...tokensA].sort().join(' ');
  const sortedB = [...tokensB].sort().join(' ');
  if (levenshteinRatio(sortedA, sortedB) >= SIMILARITY_THRESHOLD) return true;

  const [shorter, longer] =
    tokensA.length <= tokensB.length ? [tokensA, tokensB] : [tokensB, tokensA];
  return shorter.length >= 2 && shorter.every((token) => longer.includes(token));
}
