import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { CorrelationIdMiddleware } from './modules/common/correlation-id.middleware';
import { RequestLoggingInterceptor } from './modules/common/request-logging.interceptor';
import { Request, Response, NextFunction } from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.use((req: Request, res: Response, next: NextFunction) => new CorrelationIdMiddleware().use(req, res, next));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalInterceptors(new RequestLoggingInterceptor());
  const config = new DocumentBuilder()
    .setTitle('Payment Orchestration API')
    .setDescription('Production-grade payment processing and webhook reconciliation')
    .setVersion('1.0')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);
  await app.listen(process.env.PORT || 3000);
}
bootstrap();
