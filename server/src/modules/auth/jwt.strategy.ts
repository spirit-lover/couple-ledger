import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Repository } from 'typeorm';
import { AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { UserEntity } from '../../entities';

interface JwtRawPayload {
  sub: string;
  username: string;
}

/**
 * Passport JWT 校验策略：校验 Bearer Token 签名并确认数据库用户仍然有效
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:
        configService.get<string>('JWT_SECRET') ||
        'couple_ledger_dev_jwt_secret_change_in_prod',
    });
  }

  /**
   * 解析 JWT sub 声明（保持字符串类型 ID），验证用户存在性后挂载到 request.user
   */
  async validate(payload: JwtRawPayload): Promise<AuthUserPayload> {
    if (!payload?.sub) {
      throw new UnauthorizedException('无效的身份认证令牌');
    }
    const user = await this.userRepo.findOne({
      where: { id: String(payload.sub) },
    });
    if (!user) {
      throw new UnauthorizedException('账号不存在或登录已失效');
    }
    return {
      userId: String(user.id),
      username: user.username,
    };
  }
}
