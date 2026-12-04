import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { AppError } from '../domain/db';

@Catch()
export class AppErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof AppError) {
      response.status(exception.status).json({ message: exception.message });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        response.status(status).json({ message: body });
        return;
      }
      if (typeof body === 'object' && body !== null) {
        const record = body as Record<string, unknown>;
        const message = Array.isArray(record.message)
          ? record.message.join(', ')
          : typeof record.message === 'string'
            ? record.message
            : exception.message;
        response.status(status).json({ ...record, message });
        return;
      }
      response.status(status).json({ message: exception.message });
      return;
    }

    if (exception instanceof AggregateError && exception.errors.length > 0) {
      const first = exception.errors[0];
      const detail = first instanceof Error && first.message ? first.message : String(first);
      response
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json({ message: detail || 'Unexpected server error.' });
      return;
    }

    const message =
      exception instanceof Error && exception.message
        ? exception.message
        : 'Unexpected server error.';
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ message });
  }
}
