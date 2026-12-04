import { NextResponse } from 'next/server';
import { AppError } from './db';

export function handleApiError(err: unknown) {
  if (err instanceof AppError) {
    return NextResponse.json({ message: err.message }, { status: err.status });
  }
  if (err instanceof AggregateError && err.errors.length > 0) {
    const first = err.errors[0];
    const detail = first instanceof Error && first.message ? first.message : String(first);
    return NextResponse.json({ message: detail || 'Unexpected server error.' }, { status: 500 });
  }
  const message =
    err instanceof Error && err.message ? err.message : 'Unexpected server error.';
  return NextResponse.json({ message }, { status: 500 });
}

export async function readJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new AppError('Invalid JSON request body.');
  }
}
