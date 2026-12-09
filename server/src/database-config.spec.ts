import { ConfigService } from '@nestjs/config';
import { buildTypeOrmOptions } from './database-config';

function makeConfig(values: Record<string, string | undefined>) {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe('buildTypeOrmOptions', () => {
  it('默认使用分项 MySQL 配置且不开启 SSL', () => {
    const opts = buildTypeOrmOptions(
      makeConfig({
        DB_HOST: 'mysql.internal',
        DB_PORT: '3306',
        DB_USERNAME: 'root',
        DB_PASSWORD: 'secret',
        DB_DATABASE: 'couple_ledger',
      }),
    ) as Record<string, any>;

    expect(opts.type).toBe('mysql');
    expect(opts.host).toBe('mysql.internal');
    expect(opts.port).toBe(3306);
    expect(opts.database).toBe('couple_ledger');
    expect(opts.url).toBeUndefined();
    expect(opts.ssl).toBeUndefined();
    expect(opts.synchronize).toBe(true);
  });

  it('配置 DATABASE_URL 时优先使用连接串', () => {
    const opts = buildTypeOrmOptions(
      makeConfig({
        DATABASE_URL: 'mysql://root:pass@db.example.com:4000/couple_ledger',
        DB_HOST: '127.0.0.1',
        DB_SYNCHRONIZE: 'false',
      }),
    ) as Record<string, any>;

    expect(opts.url).toBe('mysql://root:pass@db.example.com:4000/couple_ledger');
    expect(opts.host).toBeUndefined();
    expect(opts.synchronize).toBe(false);
  });

  it('配置 DB_SSL=true 时注入 TLSv1.2 SSL 参数', () => {
    const opts = buildTypeOrmOptions(
      makeConfig({
        DB_HOST: 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com',
        DB_PORT: '4000',
        DB_SSL: 'true',
        DB_SSL_REJECT_UNAUTHORIZED: 'false',
      }),
    ) as Record<string, any>;

    expect(opts.ssl).toEqual({
      minVersion: 'TLSv1.2',
      rejectUnauthorized: false,
    });
  });
});
