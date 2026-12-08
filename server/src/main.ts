import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

/**
 * 启动 NestJS 后端应用：开启全局 /api 路由前缀、CORS 跨域支持及 DTO 参数自动转换校验
 */
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: true,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidUnknownValues: false,
    }),
  );

  const port = Number(configService.get<string>('PORT') || 3100);
  await app.listen(port, '0.0.0.0');
  Logger.log(
    `Couple Ledger Server running on http://127.0.0.1:${port}/api`,
    'Bootstrap',
  );
}

bootstrap();
