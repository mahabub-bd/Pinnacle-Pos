import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import cookieParser from 'cookie-parser';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { AppErrorFilter } from './common/app-error.filter';
import { setupSwagger, SWAGGER_PATH } from './swagger';

loadEnv({ path: '.env.local' });
loadEnv();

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
  app.use(cookieParser());
  app.enableCors({
    origin: resolveCorsOrigins(),
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
  });

  const uploadsDir = join(process.cwd(), 'public', 'uploads');
  mkdirSync(join(uploadsDir, 'products'), { recursive: true });
  app.useStaticAssets(uploadsDir, { prefix: '/uploads/' });

  app.setGlobalPrefix('api');
  app.useGlobalFilters(new AppErrorFilter());
  app.enableShutdownHooks();

  const swaggerEnabled = setupSwagger(app);

  const port = Number(process.env.PORT) || 4000;
  const host = process.env.HOST || '0.0.0.0';
  await app.listen(port, host);
  console.log(`Pinnacle POS NestJS backend listening on http://${host}:${port}/api`);
  if (swaggerEnabled) {
    console.log(`Swagger API docs available at http://${host}:${port}/${SWAGGER_PATH}`);
  }
}

bootstrap().catch((err) => {
  console.error('Failed to bootstrap Pinnacle POS backend:', err);
  process.exit(1);
});
