"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const swagger_1 = require("@nestjs/swagger");
const app_module_1 = require("./app.module");
async function bootstrap() {
    const logger = new common_1.Logger('Bootstrap');
    const app = await core_1.NestFactory.create(app_module_1.AppModule);
    app.useGlobalPipes(new common_1.ValidationPipe({
        whitelist: true,
        transform: true,
        forbidUnknownValues: true
    }));
    app.setGlobalPrefix('api/v1');
    const port = Number(process.env.PORT ?? 4000);
    // const host = process.env.HOST ?? '0.0.0.0'
    const config = new swagger_1.DocumentBuilder()
        .setTitle('API')
        .setVersion('1.0.0')
        .addApiKey({ type: 'apiKey', name: 'x-user-id', in: 'header' }, 'x-user-id')
        .addApiKey({ type: 'apiKey', name: 'x-user-roles', in: 'header' }, 'x-user-roles')
        .addApiKey({ type: 'apiKey', name: 'x-user-permissions', in: 'header' }, 'x-user-permissions')
        .build();
    const document = swagger_1.SwaggerModule.createDocument(app, config);
    swagger_1.SwaggerModule.setup('api/v1/docs', app, document);
    await app.listen(port);
    logger.log(`API listening on ${await app.getUrl()}`);
    logger.log(`Swagger docs on ${await app.getUrl()}/api/v1/docs`);
}
bootstrap();
