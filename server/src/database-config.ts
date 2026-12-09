import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ALL_ENTITIES } from './entities';

/**
 * 构建 TypeORM MySQL 连接配置：
 * - 优先支持标准 DATABASE_URL 连接串（兼容 TiDB Cloud / Aiven / Railway 等平台）
 * - 未配置 DATABASE_URL 时回退使用 DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD/DB_DATABASE
 * - 支持通过 DB_SSL=true 开启 TLSv1.2 加密连接（TiDB Cloud Serverless 必需）
 */
export function buildTypeOrmOptions(
  config: ConfigService,
): TypeOrmModuleOptions {
  const databaseUrl = config.get<string>('DATABASE_URL')?.trim();
  const sslEnabled =
    (config.get<string>('DB_SSL') || 'false').toLowerCase() === 'true';
  const rejectUnauthorized =
    (config.get<string>('DB_SSL_REJECT_UNAUTHORIZED') || 'true').toLowerCase() !==
    'false';

  const baseOptions: TypeOrmModuleOptions = {
    type: 'mysql',
    entities: ALL_ENTITIES,
    synchronize:
      (config.get<string>('DB_SYNCHRONIZE') || 'true').toLowerCase() === 'true',
    charset: 'utf8mb4',
    bigNumberStrings: true,
    supportBigNumbers: true,
    extra: {
      allowPublicKeyRetrieval: true,
    },
    ...(sslEnabled
      ? {
          ssl: {
            minVersion: 'TLSv1.2',
            rejectUnauthorized,
          },
        }
      : {}),
  };

  if (databaseUrl) {
    return {
      ...baseOptions,
      url: databaseUrl,
    };
  }

  return {
    ...baseOptions,
    host: config.get<string>('DB_HOST') || '127.0.0.1',
    port: Number(config.get<string>('DB_PORT') || 3306),
    username: config.get<string>('DB_USERNAME') || 'root',
    password: config.get<string>('DB_PASSWORD') || 'root',
    database: config.get<string>('DB_DATABASE') || 'couple_ledger',
  };
}
