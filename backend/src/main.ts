import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { AppErrorFilter } from './common/app-error.filter';
import { resolveDatabaseUrl } from './domain/db';
import { getS3Status } from './domain/s3';
import { setupSwagger, SWAGGER_PATH } from './swagger';

loadEnv({ path: '.env.local' });
loadEnv();

/** Logs where the app will try to reach PostgreSQL, without leaking credentials. */
function describeDatabaseTarget(): string {
  try {
    const url = new URL(resolveDatabaseUrl());
    const db = url.pathname.replace(/^\/+/, '') || '(none)';
    const sslmode = url.searchParams.get('sslmode') ?? 'disable';
    return `${url.hostname}:${url.port || '5432'}/${db} sslmode=${sslmode}`;
  } catch {
    return 'unparseable connection string';
  }
}

function resolveCorsOrigins(): string[] | boolean {
  const raw = process.env.CORS_ORIGIN?.trim();
  if (!raw) {
    return ['http://localhost:3002', 'http://127.0.0.1:3002'];
  }
  if (raw === '*') {
    // Reflect request origin so credentials: true stays valid
    return true;
  }
  return raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  app.set('trust proxy', 1);
  // Security headers (HSTS, nosniff, frame-ancestors, etc.). Cross-origin resource
  // policy is relaxed so the frontend origin can load /uploads product images.
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());
  app.enableCors({
    origin: resolveCorsOrigins(),
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
    // Lets the browser read the export filename off cross-origin .xlsx downloads.
    exposedHeaders: ['Content-Disposition'],
  });

  const uploadsDir = join(process.cwd(), 'public', 'uploads');
  try {
    mkdirSync(join(uploadsDir, 'products'), { recursive: true });
    mkdirSync(join(uploadsDir, 'branding'), { recursive: true });
  } catch (err) {
    // A read-only or root-owned uploads mount must not stop the API from booting.
    console.warn(
      `[startup] Could not prepare uploads directory ${uploadsDir}: ${(err as Error).message}`,
    );
  }
  app.useStaticAssets(uploadsDir, { prefix: '/uploads/' });

  app.setGlobalPrefix('api');
  app.useGlobalFilters(new AppErrorFilter());
  app.enableShutdownHooks();

  const swaggerEnabled = setupSwagger(app);

  const port = Number(process.env.PORT) || 4000;
  const host = process.env.HOST || '0.0.0.0';
  await app.listen(port, host);
  console.log(`Pinnacle POS NestJS backend listening on http://${host}:${port}/api`);
  console.log(
    `[startup] DB ${describeDatabaseTarget()} | image storage: ${getS3Status().storage} | cwd ${process.cwd()} | node ${process.version}`,
  );
  if (swaggerEnabled) {
    console.log(`Swagger API docs available at http://${host}:${port}/${SWAGGER_PATH}`);
  }
}

bootstrap().catch((err) => {
  console.error('Failed to bootstrap Pinnacle POS backend:', err);
  process.exit(1);
});
