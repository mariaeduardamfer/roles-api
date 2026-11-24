import { loadConfig, loadDotEnv } from '../config.js';
import { createProductionServices } from '../composition.js';
import { AppError } from '../errors.js';
import type { CreatePlaceInput } from '../http/schemas.js';

/** Dados de demonstração. Coordenadas aproximadas, apenas para fins didáticos. */
const SEED_PLACES: CreatePlaceInput[] = [
  {
    name: 'Parque do Ibirapuera',
    description: 'Maior parque urbano de São Paulo, com lagos, ciclovias e áreas verdes.',
    category: 'park',
    environment: 'urban',
    lat: -23.5874,
    lon: -46.6576,
  },
  {
    name: 'Jardim Botânico do Rio de Janeiro',
    description: 'Jardim com mais de 6 mil espécies de plantas aos pés do Corcovado.',
    category: 'botanical_garden',
    environment: 'urban',
    lat: -22.9674,
    lon: -43.2243,
  },
  {
    name: 'Lagoa Rodrigo de Freitas',
    description: 'Lagoa cercada por ciclovia e pista de caminhada, no coração do Rio.',
    category: 'lake',
    environment: 'urban',
    lat: -22.974,
    lon: -43.2096,
  },
  {
    name: 'Praia de Copacabana',
    description: 'Praia urbana de quase 4 km de extensão, com o famoso calçadão.',
    category: 'beach',
    environment: 'urban',
    lat: -22.9711,
    lon: -43.1822,
  },
  {
    name: 'Pedra da Gávea',
    description: 'Pico de 842 m com trilha desafiadora e vista de 360° da cidade.',
    category: 'peak',
    environment: 'nature',
    lat: -22.9981,
    lon: -43.2838,
  },
  {
    name: 'Pico do Jaraguá',
    description: 'Ponto mais alto da cidade de São Paulo, dentro do Parque Estadual do Jaraguá.',
    category: 'viewpoint',
    environment: 'urban',
    lat: -23.4564,
    lon: -46.7656,
  },
  {
    name: 'Pico das Agulhas Negras',
    description: 'Um dos cumes mais altos do Sudeste, no Parque Nacional do Itatiaia.',
    category: 'peak',
    environment: 'nature',
    lat: -22.3833,
    lon: -44.6556,
  },
  {
    name: 'Trilha da Pedra Bonita',
    description: 'Trilha curta e popular, com vista para a Floresta da Tijuca e o mar.',
    category: 'trail',
    environment: 'nature',
    lat: -22.9908,
    lon: -43.2766,
  },
];

async function main() {
  loadDotEnv();
  const config = loadConfig();
  const log = { warn: (obj: unknown, msg?: string) => console.warn(msg ?? '', obj) };
  const { client, placeService } = await createProductionServices(config, log);

  try {
    let created = 0;
    let skipped = 0;
    for (const place of SEED_PLACES) {
      try {
        await placeService.create(place);
        created++;
        console.log(`✔ created  ${place.name}`);
      } catch (error) {
        // A RN-03 torna o seed idempotente: o que já existe é ignorado.
        if (error instanceof AppError && error.code === 'DUPLICATE_PLACE') {
          skipped++;
          console.log(`• skipped  ${place.name} (already exists)`);
        } else {
          throw error;
        }
      }
    }
    console.log(`\nSeed finished: ${created} created, ${skipped} skipped.`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error('Seed failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
