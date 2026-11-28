import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('FIAP X Video Service')
    .setDescription(
      'Upload pré-assinado, confirm/outbox, listagem, download e consumo de status do FIAP X.',
    )
    .setVersion('0.1.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Access token RS256' },
      'bearer',
    )
    .addTag('videos')
    .addTag('health')
    .addTag('metrics')
    .build();

  return SwaggerModule.createDocument(app, config, {
    operationIdFactory: (_controllerKey: string, methodKey: string) => methodKey,
  });
}

/** Swagger UI is enabled only outside homolog (B1). */
export function setupSwaggerUi(app: INestApplication, appEnv: string): void {
  if (appEnv === 'homolog') {
    return;
  }
  const document = buildOpenApiDocument(app);
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: 'docs-json',
  });
}
