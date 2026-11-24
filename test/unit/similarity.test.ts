import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  areNamesSimilar,
  levenshteinDistance,
  normalizeName,
  tokenize,
} from '../../src/domain/similarity.js';

describe('normalizeName', () => {
  it('lowercases, removes accents and punctuation, collapses spaces', () => {
    assert.equal(normalizeName('  Cachoeira   Véu-da-Noiva!! '), 'cachoeira veu da noiva');
  });
});

describe('tokenize', () => {
  it('drops Portuguese connectors', () => {
    assert.deepEqual(tokenize('Parque do Ibirapuera'), ['parque', 'ibirapuera']);
  });
  it('keeps every token when the name has only connectors', () => {
    assert.deepEqual(tokenize('A do'), ['a', 'do']);
  });
});

describe('levenshteinDistance', () => {
  it('computes edit distance', () => {
    assert.equal(levenshteinDistance('kitten', 'sitting'), 3);
    assert.equal(levenshteinDistance('', 'abc'), 3);
    assert.equal(levenshteinDistance('abc', 'abc'), 0);
  });
});

describe('areNamesSimilar (RN-03)', () => {
  const similar: Array<[string, string]> = [
    ['Parque do Ibirapuera', 'parque ibirapuera'],
    ['Parque Ibirapuera', 'PARQUE IBIRAPUERA!'],
    ['Parque Ibirapuera', 'Parque Ibirapuerra'], // erro de digitação
    ['Cachoeira Véu da Noiva', 'Cachoeira Veu de Noiva'],
    ['Ibirapuera Parque', 'Parque Ibirapuera'], // ordem trocada
    ['Cachoeira Véu da Noiva', 'Cachoeira Véu da Noiva - Trilha Norte'], // contido
  ];
  for (const [a, b] of similar) {
    it(`"${a}" ≈ "${b}"`, () => assert.equal(areNamesSimilar(a, b), true));
  }

  const different: Array<[string, string]> = [
    ['Parque Ibirapuera', 'Parque Villa-Lobos'],
    ['Pico da Bandeira', 'Pico do Jaraguá'],
    ['Praia de Copacabana', 'Praia de Ipanema'],
    ['Parque', 'Parque Ibirapuera'], // um único token genérico não basta
  ];
  for (const [a, b] of different) {
    it(`"${a}" ≉ "${b}"`, () => assert.equal(areNamesSimilar(a, b), false));
  }

  it('is deterministic and symmetric', () => {
    assert.equal(
      areNamesSimilar('Parque do Ibirapuera', 'Parque Ibirapuera'),
      areNamesSimilar('Parque Ibirapuera', 'Parque do Ibirapuera'),
    );
  });
});
