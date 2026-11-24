export interface ErrorDetail {
  path?: string;
  message: string;
}

/** Erro de aplicação com status HTTP e código estável (contrato da API). */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    public readonly headers?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound = (what: string, id: string) =>
  new AppError(404, 'PLACE_NOT_FOUND', `${what} "${id}" not found.`);

export const validationError = (details: ErrorDetail[]) =>
  new AppError(400, 'VALIDATION_ERROR', 'Request validation failed.', details);
