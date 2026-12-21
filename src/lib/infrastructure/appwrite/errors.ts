import { AppwriteException } from 'appwrite';

export class FunctionError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly params: Record<string, string | number> | undefined;

  constructor(
    message: string,
    status: number,
    code?: string,
    params?: Record<string, string | number>
  ) {
    super(message);
    this.name = 'FunctionError';
    this.status = status;
    this.code = code;
    this.params = params;
  }
}

export function isFunctionError(error: unknown): error is FunctionError {
  return error instanceof FunctionError;
}

export function isAppwriteException(error: unknown): error is AppwriteException {
  return error instanceof AppwriteException;
}

export function isNotFoundError(error: unknown): boolean {
  return (
    (isAppwriteException(error) && error.code === 404) ||
    (isFunctionError(error) && error.status === 404)
  );
}

export function isConflictError(error: unknown): boolean {
  return (
    (isAppwriteException(error) && error.code === 409) ||
    (isFunctionError(error) && error.status === 409)
  );
}

export function isUnauthorizedError(error: unknown): boolean {
  return (
    (isAppwriteException(error) && error.code === 401) ||
    (isFunctionError(error) && error.status === 401)
  );
}
