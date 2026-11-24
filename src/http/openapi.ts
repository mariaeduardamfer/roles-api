import { CATEGORIES, CATEGORY_ENVIRONMENTS, ENVIRONMENTS } from '../domain/categories.js';
import {
  DESCRIPTION_MAX_LENGTH,
  DESCRIPTION_MIN_LENGTH,
  NAME_MAX_LENGTH,
  NAME_MIN_LENGTH,
} from '../domain/limits.js';

const idParam = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'Place identifier (24-character hexadecimal string).',
  schema: { type: 'string', pattern: '^[0-9a-fA-F]{24}$', example: '674c1f0e8b3a2c0012a4d5e6' },
} as const;

const errorResponse = (description: string, code: string) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
      example: { error: { code, message: description } },
    },
  },
});

const categoryTable = CATEGORIES.map(
  (category) => `- \`${category}\` → ${CATEGORY_ENVIRONMENTS[category].join(' | ')}`,
).join('\n');

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Rolês API',
    version: '1.0.0',
    description: [
      'Catálogo público de locais com pegada de natureza (trilhas, cachoeiras, parques...).',
      'Fase 1 do desafio Rolês: cadastro, consulta, edição, exclusão e previsão do tempo.',
      '',
      '**Compatibilidade categoria × ambiente (RN-01):**',
      '',
      categoryTable,
      '',
      '**Previsão do tempo:** dados de [Open-Meteo.com](https://open-meteo.com/), licença [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).',
    ].join('\n'),
  },
  servers: [{ url: 'http://localhost:3000', description: 'Local' }],
  tags: [
    { name: 'Places', description: 'CRUD de locais (RN-01 a RN-06)' },
    { name: 'Weather', description: 'Previsão do tempo de um local (RN-07)' },
    { name: 'Health', description: 'Verificação de saúde' },
  ],
  paths: {
    '/places': {
      post: {
        tags: ['Places'],
        summary: 'Cadastrar local (RN-01, RN-03)',
        description:
          'Cria um local, disponível imediatamente (sem moderação). Recusa duplicidade: mesma categoria, até `DUPLICATE_RADIUS_METERS` (padrão 100 m) e nome semelhante.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreatePlaceRequest' },
              example: {
                name: 'Parque do Ibirapuera',
                description:
                  'Maior parque urbano de São Paulo, com lagos, ciclovias e áreas verdes.',
                category: 'park',
                environment: 'urban',
                lat: -23.5874,
                lon: -46.6576,
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Local criado.',
            headers: {
              Location: { schema: { type: 'string' }, description: 'URL do novo local.' },
            },
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Place' } } },
          },
          '400': errorResponse('Validation failed.', 'VALIDATION_ERROR'),
          '409': errorResponse('Duplicate place (RN-03).', 'DUPLICATE_PLACE'),
        },
      },
      get: {
        tags: ['Places'],
        summary: 'Listar locais (RN-02)',
        description: 'Leitura pública, paginada, ordenada do mais recente para o mais antigo.',
        parameters: [
          { name: 'category', in: 'query', schema: { type: 'string', enum: [...CATEGORIES] } },
          { name: 'environment', in: 'query', schema: { type: 'string', enum: [...ENVIRONMENTS] } },
          {
            name: 'q',
            in: 'query',
            description: 'Trecho do nome (ignora maiúsculas, acentos e pontuação).',
            schema: { type: 'string', minLength: 1, maxLength: NAME_MAX_LENGTH },
          },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
        ],
        responses: {
          '200': {
            description: 'Página de locais.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/PlaceList' } } },
          },
          '400': errorResponse('Invalid query parameters.', 'VALIDATION_ERROR'),
        },
      },
    },
    '/places/{id}': {
      get: {
        tags: ['Places'],
        summary: 'Consultar local (RN-02)',
        parameters: [idParam],
        responses: {
          '200': {
            description: 'Local encontrado.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Place' } } },
          },
          '400': errorResponse('Invalid id.', 'VALIDATION_ERROR'),
          '404': errorResponse('Place not found.', 'PLACE_NOT_FOUND'),
        },
      },
      patch: {
        tags: ['Places'],
        summary: 'Editar local (RN-04, RN-05)',
        description:
          'Edição parcial. Campos editáveis: `name`, `description`, `category`, `environment` e `lat`+`lon` (juntos). O `id` é imutável. Cada local pode ser editado **no máximo 1 vez por dia** (fuso `APP_TIMEZONE`, padrão `America/Sao_Paulo`). A verificação de duplicidade (RN-03) também vale na edição.',
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdatePlaceRequest' },
              example: { description: 'Descrição corrigida do parque.' },
            },
          },
        },
        responses: {
          '200': {
            description: 'Local atualizado.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Place' } } },
          },
          '400': errorResponse('Validation failed.', 'VALIDATION_ERROR'),
          '404': errorResponse('Place not found.', 'PLACE_NOT_FOUND'),
          '409': errorResponse('Edit would create a duplicate (RN-03).', 'DUPLICATE_PLACE'),
          '429': errorResponse('Daily edit limit reached (RN-05).', 'EDIT_LIMIT_EXCEEDED'),
        },
      },
      delete: {
        tags: ['Places'],
        summary: 'Excluir local (RN-06)',
        description: 'Exclusão física (hard delete).',
        parameters: [idParam],
        responses: {
          '204': { description: 'Local excluído.' },
          '400': errorResponse('Invalid id.', 'VALIDATION_ERROR'),
          '404': errorResponse('Place not found.', 'PLACE_NOT_FOUND'),
        },
      },
    },
    '/places/{id}/weather': {
      get: {
        tags: ['Weather'],
        summary: 'Previsão do tempo do local (RN-07)',
        description:
          'Previsão de 7 dias do Open-Meteo para a coordenada do local (temperatura, precipitação, nascer e pôr do sol). Usa cache MongoDB com TTL (padrão 1 h) por coordenada arredondada a 2 casas decimais. Dados © Open-Meteo.com (CC BY 4.0).',
        parameters: [idParam],
        responses: {
          '200': {
            description: 'Previsão.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Weather' } } },
          },
          '400': errorResponse('Invalid id.', 'VALIDATION_ERROR'),
          '404': errorResponse('Place not found.', 'PLACE_NOT_FOUND'),
          '502': errorResponse(
            'Weather provider failed, timed out or returned an invalid payload.',
            'WEATHER_PROVIDER_UNAVAILABLE',
          ),
          '503': {
            ...errorResponse(
              'Weather provider is rate limiting (HTTP 429). See Retry-After.',
              'WEATHER_PROVIDER_RATE_LIMITED',
            ),
            headers: {
              'Retry-After': {
                schema: { type: 'string' },
                description: 'Segundos até nova tentativa.',
              },
            },
          },
        },
      },
    },
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Health check',
        responses: {
          '200': {
            description: 'API no ar.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { status: { type: 'string', example: 'ok' } },
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      CreatePlaceRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'description', 'category', 'environment', 'lat', 'lon'],
        properties: {
          name: { type: 'string', minLength: NAME_MIN_LENGTH, maxLength: NAME_MAX_LENGTH },
          description: {
            type: 'string',
            minLength: DESCRIPTION_MIN_LENGTH,
            maxLength: DESCRIPTION_MAX_LENGTH,
          },
          category: { type: 'string', enum: [...CATEGORIES] },
          environment: { type: 'string', enum: [...ENVIRONMENTS] },
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lon: { type: 'number', minimum: -180, maximum: 180 },
        },
      },
      UpdatePlaceRequest: {
        type: 'object',
        additionalProperties: false,
        minProperties: 1,
        description: '`lat` e `lon` devem ser enviados juntos.',
        properties: {
          name: { type: 'string', minLength: NAME_MIN_LENGTH, maxLength: NAME_MAX_LENGTH },
          description: {
            type: 'string',
            minLength: DESCRIPTION_MIN_LENGTH,
            maxLength: DESCRIPTION_MAX_LENGTH,
          },
          category: { type: 'string', enum: [...CATEGORIES] },
          environment: { type: 'string', enum: [...ENVIRONMENTS] },
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lon: { type: 'number', minimum: -180, maximum: 180 },
        },
      },
      Place: {
        type: 'object',
        required: [
          'id',
          'name',
          'description',
          'category',
          'environment',
          'lat',
          'lon',
          'createdAt',
          'updatedAt',
        ],
        properties: {
          id: { type: 'string', example: '674c1f0e8b3a2c0012a4d5e6' },
          name: { type: 'string' },
          description: { type: 'string' },
          category: { type: 'string', enum: [...CATEGORIES] },
          environment: { type: 'string', enum: [...ENVIRONMENTS] },
          lat: { type: 'number' },
          lon: { type: 'number' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      PlaceList: {
        type: 'object',
        required: ['items', 'page', 'limit', 'total', 'totalPages'],
        properties: {
          items: { type: 'array', items: { $ref: '#/components/schemas/Place' } },
          page: { type: 'integer' },
          limit: { type: 'integer' },
          total: { type: 'integer' },
          totalPages: { type: 'integer' },
        },
      },
      DailyForecast: {
        type: 'object',
        properties: {
          date: { type: 'string', format: 'date', example: '2026-11-19' },
          temperatureMaxC: { type: 'number', nullable: true },
          temperatureMinC: { type: 'number', nullable: true },
          precipitationSumMm: { type: 'number', nullable: true },
          precipitationProbabilityMaxPercent: { type: 'number', nullable: true },
          sunrise: { type: 'string', nullable: true, example: '2026-11-19T05:30' },
          sunset: { type: 'string', nullable: true, example: '2026-11-19T18:35' },
        },
      },
      Weather: {
        type: 'object',
        properties: {
          placeId: { type: 'string' },
          queriedCoordinates: {
            type: 'object',
            description: 'Coordenadas consultadas, arredondadas a 2 casas decimais.',
            properties: { lat: { type: 'number' }, lon: { type: 'number' } },
          },
          cached: { type: 'boolean', description: 'true se veio do cache MongoDB.' },
          fetchedAt: { type: 'string', format: 'date-time' },
          forecast: {
            type: 'object',
            properties: {
              timezone: { type: 'string', example: 'America/Sao_Paulo' },
              current: {
                type: 'object',
                nullable: true,
                properties: {
                  time: { type: 'string' },
                  temperatureC: { type: 'number', nullable: true },
                  precipitationMm: { type: 'number', nullable: true },
                },
              },
              daily: { type: 'array', items: { $ref: '#/components/schemas/DailyForecast' } },
            },
          },
          attribution: {
            type: 'object',
            properties: {
              provider: { type: 'string', example: 'Open-Meteo' },
              url: { type: 'string' },
              license: { type: 'string', example: 'CC BY 4.0' },
              licenseUrl: { type: 'string' },
              text: { type: 'string', example: 'Weather data by Open-Meteo.com' },
            },
          },
        },
      },
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string' },
              details: {
                description:
                  'Detalhes específicos do erro (lista de campos inválidos, local duplicado etc.).',
              },
            },
          },
        },
      },
    },
  },
} as const;
