/**
 * Application error with a stable machine-readable code.
 * Codes are part of the public API contract of OSINTDawn.
 */
export class AppError extends Error {
  constructor(code, message, { details = null, status = 400, cause = null } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
    this.status = status;
  }
}

export const errors = {
  validation: (message, details) => new AppError('VALIDATION', message, { details }),
  notFound: (what) => new AppError('NOT_FOUND', `${what} não encontrado.`, { status: 404 }),
  conflict: (message) => new AppError('CONFLICT', message, { status: 409 }),
  locked: (message) => new AppError('LOCKED', message, { status: 423 }),
  unauthorized: (message = 'Não autorizado.') => new AppError('UNAUTHORIZED', message, { status: 401 }),
  forbidden: (message) => new AppError('FORBIDDEN', message, { status: 403 }),
  integrity: (message) => new AppError('INTEGRITY', message, { status: 500 }),
  internal: (message = 'Erro interno.') => new AppError('INTERNAL', message, { status: 500 }),
};
