import type { FastifyInstance } from 'fastify';
import type { PlaceService } from '../services/place-service.js';
import { serializePlace } from './serializers.js';
import {
  createPlaceSchema,
  listPlacesQuerySchema,
  placeIdSchema,
  updatePlaceSchema,
} from './schemas.js';

export async function registerPlaceRoutes(app: FastifyInstance, service: PlaceService) {
  const parseId = (params: unknown) => placeIdSchema.parse((params as { id?: unknown }).id);

  // RN-01 (+ RN-03)
  app.post('/places', async (request, reply) => {
    const input = createPlaceSchema.parse(request.body);
    const place = await service.create(input);
    return reply.status(201).header('Location', `/places/${place.id}`).send(serializePlace(place));
  });

  // RN-02
  app.get('/places', async (request) => {
    const query = listPlacesQuerySchema.parse(request.query);
    const result = await service.list(query);
    return { ...result, items: result.items.map(serializePlace) };
  });

  // RN-02
  app.get('/places/:id', async (request) => {
    return serializePlace(await service.get(parseId(request.params)));
  });

  // RN-04 (+ RN-05)
  app.patch('/places/:id', async (request) => {
    const id = parseId(request.params);
    const input = updatePlaceSchema.parse(request.body);
    return serializePlace(await service.update(id, input));
  });

  // RN-06
  app.delete('/places/:id', async (request, reply) => {
    await service.delete(parseId(request.params));
    return reply.status(204).send();
  });

  // RN-07
  app.get('/places/:id/weather', async (request) => {
    return service.getWeather(parseId(request.params));
  });
}
