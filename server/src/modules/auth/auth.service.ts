import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { DataSource, Repository } from 'typeorm';
import {
  AccountEntity,
  AccountType,
  CategoryEntity,
  CategoryType,
  UserEntity,
} from '../../entities';
import { CoupleContextService } from '../couples/couple-context.service';
import {
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  UpdateProfileDto,
} from './dto/auth.dto';

const INVITE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const DEFAULT_ACCOUNTS: Array<{
  name: string;
  type: AccountType;
  icon: string;
  color: string;
}> = [
  { name: '微信钱包', type: 'WECHAT', icon: '💬', color: '#07C160' },
  { name: '支付宝', type: 'ALIPAY', icon: '💠', color: '#1677FF' },
  { name: '银行储蓄卡', type: 'BANK', icon: '🏦', color: '#F59E0B' },
  { name: '现金钱包', type: 'CASH', icon: '💵', color: '#10B981' },
  { name: '信用卡/花呗', type: 'CREDIT', icon: '💳', color: '#EF4444' },
];

const DEFAULT_CATEGORIES: Array<{
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}> = [
  { name: '餐饮美食', type: 'EXPENSE', icon: '🍜', color: '#FF7A59' },
  { name: '零食奶茶', type: 'EXPENSE', icon: '🧋', color: '#F97316' },
  { name: '日常购物', type: 'EXPENSE', icon: '🛍️', color: '#EC4899' },
  { name: '交通出行', type: 'EXPENSE', icon: '🚇', color: '#3B82F6' },
  { name: '居住水电', type: 'EXPENSE', icon: '🏠', color: '#6366F1' },
  { name: '休闲娱乐', type: 'EXPENSE', icon: '🎮', color: '#8B5CF6' },
  { name: '服饰美妆', type: 'EXPENSE', icon: '👗', color: '#F43F5E' },
  { name: '恋爱礼物', type: 'EXPENSE', icon: '🎁', color: '#E11D48' },
  { name: '旅行度假', type: 'EXPENSE', icon: '✈️', color: '#0EA5E9' },
  { name: '医疗健康', type: 'EXPENSE', icon: '💊', color: '#14B8A6' },
  { name: '数码居家', type: 'EXPENSE', icon: '💻', color: '#64748B' },
  { name: '人情红包', type: 'EXPENSE', icon: '🧧', color: '#EF4444' },
  { name: '工资薪水', type: 'INCOME', icon: '💰', color: '#10B981' },
  { name: '奖金补贴', type: 'INCOME', icon: '🏆', color: '#F59E0B' },
  { name: '理财收益', type: 'INCOME', icon: '📈', color: '#06B6D4' },
  { name: '红包转入', type: 'INCOME', icon: '🧧', color: '#F43F5E' },
];

/**
 * 认证与用户初始化服务：负责注册（含默认资产账户与预设分类种子落库）、登录签发双 Token 及资料维护
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly coupleContext: CoupleContextService,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
  ) {}

  /**
   * 生成去除易混淆字符（0/O/1/I）的 6 位唯一邀请码
   */
  private async generateUniqueInviteCode(): Promise<string> {
    for (let attempt = 0; attempt < 15; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += INVITE_CHARS[Math.floor(Math.random() * INVITE_CHARS.length)];
      }
      const exists = await this.userRepo.findOne({
        where: { inviteCode: code },
      });
      if (!exists) {
        return code;
      }
    }
    throw new BadRequestException('邀请码生成繁忙，请重试');
  }

  /**
   * 签发 AccessToken 与 RefreshToken，确保长整型用户 ID 全程以字符串写入载荷
   */
  private signTokens(user: UserEntity) {
    const payload = { sub: String(user.id), username: user.username };
    const accessToken = this.jwtService.sign(payload, {
      secret:
        this.configService.get<string>('JWT_SECRET') ||
        'couple_ledger_dev_jwt_secret_change_in_prod',
      expiresIn: (this.configService.get<string>('JWT_EXPIRES_IN') ||
        '7d') as any,
    });
    const refreshToken = this.jwtService.sign(payload, {
      secret:
        this.configService.get<string>('JWT_REFRESH_SECRET') ||
        'couple_ledger_dev_refresh_secret_change_in_prod',
      expiresIn: (this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') ||
        '30d') as any,
    });
    return { accessToken, refreshToken };
  }

  /**
   * 组装前端所需的当前用户公开视图（附带当前伴侣与情侣空间概要）
   */
  async buildUserProfile(userId: string) {
    const { user, coupleSpace, partner } =
      await this.coupleContext.getContext(userId);
    return {
      id: String(user.id),
      username: user.username,
      nickname: user.nickname,
      avatarUrl: user.avatarUrl,
      inviteCode: user.inviteCode,
      coupleSpaceId: coupleSpace ? String(coupleSpace.id) : null,
      partner: partner
        ? {
            id: String(partner.id),
            username: partner.username,
            nickname: partner.nickname,
            avatarUrl: partner.avatarUrl,
          }
        : null,
    };
  }

  /**
   * 注册新账号并在事务内初始化默认资金账户与收支分类，保证开箱即可记账
   */
  async register(dto: RegisterDto) {
    const cleanUsername = dto.username.trim();
    const existing = await this.userRepo.findOne({
      where: { username: cleanUsername },
    });
    if (existing) {
      throw new ConflictException('该登录账号已被注册，请更换其他账号');
    }

    const inviteCode = await this.generateUniqueInviteCode();
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const nickname = dto.nickname?.trim() || cleanUsername;

    const savedUser = await this.dataSource.transaction(async (manager) => {
      const user = manager.create(UserEntity, {
        username: cleanUsername,
        passwordHash,
        nickname,
        inviteCode,
        avatarUrl: null,
        coupleSpaceId: null,
      });
      const createdUser = await manager.save(UserEntity, user);
      const uid = String(createdUser.id);

      const accounts = DEFAULT_ACCOUNTS.map((item, index) =>
        manager.create(AccountEntity, {
          userId: uid,
          name: item.name,
          type: item.type,
          icon: item.icon,
          color: item.color,
          balance: 0,
          includeInNetWorth: true,
          sortOrder: index + 1,
          isArchived: false,
        }),
      );
      await manager.save(AccountEntity, accounts);

      const categories = DEFAULT_CATEGORIES.map((item, index) =>
        manager.create(CategoryEntity, {
          userId: uid,
          name: item.name,
          type: item.type,
          icon: item.icon,
          color: item.color,
          isSystem: true,
          sortOrder: index + 1,
          isArchived: false,
        }),
      );
      await manager.save(CategoryEntity, categories);

      return createdUser;
    });

    const tokens = this.signTokens(savedUser);
    const profile = await this.buildUserProfile(String(savedUser.id));
    return {
      ...tokens,
      user: profile,
    };
  }

  /**
   * 校验账号密码并签发登录令牌
   */
  async login(dto: LoginDto) {
    const cleanUsername = dto.username.trim();
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.username = :username', { username: cleanUsername })
      .getOne();

    if (!user) {
      throw new UnauthorizedException('账号或密码不正确');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('账号或密码不正确');
    }

    const tokens = this.signTokens(user);
    const profile = await this.buildUserProfile(String(user.id));
    return {
      ...tokens,
      user: profile,
    };
  }

  /**
   * 使用 RefreshToken 换取新的 AccessToken 与 RefreshToken
   */
  async refresh(dto: RefreshTokenDto) {
    try {
      const payload = this.jwtService.verify<{ sub: string; username: string }>(
        dto.refreshToken,
        {
          secret:
            this.configService.get<string>('JWT_REFRESH_SECRET') ||
            'couple_ledger_dev_refresh_secret_change_in_prod',
        },
      );
      const user = await this.userRepo.findOne({
        where: { id: String(payload.sub) },
      });
      if (!user) {
        throw new UnauthorizedException('账号不存在或已注销');
      }
      return this.signTokens(user);
    } catch {
      throw new UnauthorizedException('刷新凭证已过期，请重新登录');
    }
  }

  /**
   * 更新当前登录用户的昵称或头像
   */
  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.userRepo.findOne({ where: { id: String(userId) } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    if (dto.nickname !== undefined && dto.nickname.trim()) {
      user.nickname = dto.nickname.trim();
    }
    if (dto.avatarUrl !== undefined) {
      user.avatarUrl = dto.avatarUrl.trim() || null;
    }
    await this.userRepo.save(user);
    return this.buildUserProfile(String(user.id));
  }
}
