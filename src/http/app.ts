import Fastify, { type FastifyInstance } from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { ZodError } from 'zod';
import type { Config } from '../config.js';
import { AppError } from '../errors.js';
import type { PlaceService } from '../services/place-service.js';
import { openApiDocument } from './openapi.js';
import { registerPlaceRoutes } from './place-routes.js';

export interface AppDependencies {
  config: Pick<Config, 'LOG_LEVEL'>;
  placeService: PlaceService;
}

export async function buildApp({
  config,
  placeService,
}: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: config.LOG_LEVEL },
    bodyLimit: 16 * 1024, // 16 KB: o payload de um local é minúsculo
  });

  // Documentação: spec escrita à mão em src/http/openapi.ts (fonte única, também exportada em docs/).
  await app.register(swagger, {
    mode: 'static',
    specification: { document: openApiDocument as never },
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });
  app.get('/openapi.json', async () => openApiDocument);

  app.get('/health', async () => ({ status: 'ok' }));
  await registerPlaceRoutes(app, placeService);

  app.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: `Route ${request.method} ${request.url} not found.`,
      },
    });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      if (error.headers) reply.headers(error.headers);
      return reply.status(error.statusCode).send({
        error: { code: error.code, message: error.message, details: error.details },
      });
    }
    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed.',
          details: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      });
    }
    // Erros do próprio Fastify (JSON malformado, payload grande, content-type inválido...).
    const statusCode = (error as { statusCode?: number }).statusCode;
    if (statusCode && statusCode >= 400 && statusCode < 500) {
      return reply.status(statusCode).send({
        error: { code: 'BAD_REQUEST', message: (error as Error).message },
      });
    }
    request.log.error({ err: error }, 'unhandled error');
    return reply
      .status(500)
      .send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error.' } });
  });

  return app;
}
