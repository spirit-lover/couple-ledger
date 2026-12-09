import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  CoupleSpaceEntity,
  TransactionEntity,
  UserEntity,
} from '../../entities';
import { CoupleContextService } from './couple-context.service';

export type SyncHistoryScope = 'ALL' | 'CURRENT_MONTH' | 'NONE';

export class BindCoupleDto {
  @IsString({ message: '请输入有效的伴侣邀请码' })
  @IsNotEmpty({ message: '伴侣邀请码不能为空' })
  inviteCode: string;

  @IsOptional()
  @IsString({ message: '恋爱纪念日格式不正确' })
  anniversaryDate?: string;

  @IsOptional()
  @IsString({ message: '共同空间名称格式不正确' })
  @MaxLength(64, { message: '空间名称不能超过 64 个字符' })
  spaceName?: string;

  @IsOptional()
  @IsIn(['ALL', 'CURRENT_MONTH', 'NONE'], { message: '历史账单同步范围无效' })
  syncHistoryScope?: SyncHistoryScope;
}

export class SyncHistoryDto {
  @IsOptional()
  @IsIn(['ALL', 'CURRENT_MONTH'], { message: '历史账单同步范围无效' })
  scope?: 'ALL' | 'CURRENT_MONTH';
}

export class UpdateCoupleSpaceDto {
  @IsOptional()
  @IsString({ message: '空间名称格式不正确' })
  @MaxLength(64, { message: '空间名称不能超过 64 个字符' })
  spaceName?: string;

  @IsOptional()
  @IsString({ message: '恋爱纪念日格式不正确' })
  anniversaryDate?: string;
}

export const QR_INVITE_PREFIX = 'COUPLE_LEDGER_INVITE:';

/**
 * 情侣空间管理服务：负责邀请码/二维码解析、双人一对一绑定、纪念日计算及安全解绑
 */
@Injectable()
export class CouplesService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(CoupleSpaceEntity)
    private readonly spaceRepo: Repository<CoupleSpaceEntity>,
    private readonly coupleContext: CoupleContextService,
  ) {}

  /**
   * 计算恋爱纪念日距今天数（含当天，即纪念日当天为第 1 天）
   */
  private calculateTogetherDays(anniversaryDate: string | null): number | null {
    if (!anniversaryDate) {
      return null;
    }
    const start = new Date(`${anniversaryDate}T00:00:00`);
    if (Number.isNaN(start.getTime())) {
      return null;
    }
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.floor(
      (today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
    );
    return diffDays >= 0 ? diffDays + 1 : 0;
  }

  /**
   * 获取当前用户的情侣空间详情、专属邀请码、二维码载荷及伴侣信息
   */
  async getCoupleInfo(userId: string) {
    const { user, coupleSpace, partner } =
      await this.coupleContext.getContext(userId);

    return {
      isBound: Boolean(coupleSpace && partner),
      myInviteCode: user.inviteCode,
      qrPayload: `${QR_INVITE_PREFIX}${user.inviteCode}`,
      space: coupleSpace
        ? {
            id: String(coupleSpace.id),
            spaceName: coupleSpace.spaceName,
            anniversaryDate: coupleSpace.anniversaryDate,
            togetherDays: this.calculateTogetherDays(
              coupleSpace.anniversaryDate,
            ),
            createdAt: coupleSpace.createdAt,
          }
        : null,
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
   * 在事务内将双方绑定前尚未归属情侣空间的历史账单同步至当前空间（保留各自私密标记隔离）
   */
  private async syncHistoryTransactionsInTx(
    manager: EntityManager,
    memberIds: string[],
    spaceId: string,
    scope: 'ALL' | 'CURRENT_MONTH',
  ): Promise<number> {
    const qb = manager
      .createQueryBuilder()
      .update(TransactionEntity)
      .set({ coupleSpaceId: String(spaceId) })
      .where('user_id IN (:...memberIds) AND couple_space_id IS NULL', {
        memberIds,
      });

    if (scope === 'CURRENT_MONTH') {
      const now = new Date();
      const monthStart = new Date(
        now.getFullYear(),
        now.getMonth(),
        1,
        0,
        0,
        0,
        0,
      );
      qb.andWhere('occurred_at >= :monthStart', { monthStart });
    }

    const result = await qb.execute();
    return result.affected || 0;
  }

  /**
   * 兼容前端扫码与手动输入：剥离已知二维码前缀并归一化 6 位邀请码
   */
  private extractInviteCode(raw: string): string {
    const cleaned = raw.trim().toUpperCase();
    if (cleaned.startsWith(QR_INVITE_PREFIX)) {
      return cleaned.slice(QR_INVITE_PREFIX.length).trim();
    }
    if (cleaned.startsWith('COUPLE-LEDGER://BIND/')) {
      return cleaned.slice('COUPLE-LEDGER://BIND/'.length).trim();
    }
    return cleaned;
  }

  /**
   * 通过伴侣 6 位邀请码或二维码载荷建立一对一情侣空间绑定，并按用户选择同步绑定前历史账单
   */
  async bindPartner(userId: string, dto: BindCoupleDto) {
    const normalizedCode = this.extractInviteCode(dto.inviteCode);

    if (!normalizedCode) {
      throw new BadRequestException('无效的伴侣邀请码');
    }

    const syncScope: SyncHistoryScope = dto.syncHistoryScope ?? 'ALL';

    return this.dataSource.transaction(async (manager) => {
      const me = await manager.findOne(UserEntity, {
        where: { id: String(userId) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!me) {
        throw new NotFoundException('当前用户不存在');
      }
      if (me.coupleSpaceId) {
        const existingActive = await manager.findOne(CoupleSpaceEntity, {
          where: { id: String(me.coupleSpaceId), status: 'ACTIVE' },
        });
        if (existingActive) {
          throw new BadRequestException('你当前已绑定伴侣，如需更换请先解除当前绑定');
        }
      }

      const target = await manager.findOne(UserEntity, {
        where: { inviteCode: normalizedCode },
        lock: { mode: 'pessimistic_write' },
      });
      if (!target) {
        throw new NotFoundException('未找到该邀请码对应的用户，请核对后重试');
      }
      if (String(target.id) === String(me.id)) {
        throw new BadRequestException('不能输入自己的邀请码进行绑定');
      }
      if (target.coupleSpaceId) {
        const targetActive = await manager.findOne(CoupleSpaceEntity, {
          where: { id: String(target.coupleSpaceId), status: 'ACTIVE' },
        });
        if (targetActive) {
          throw new BadRequestException('对方当前已绑定其他伴侣，无法重复绑定');
        }
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      const space = manager.create(CoupleSpaceEntity, {
        userAId: String(me.id),
        userBId: String(target.id),
        spaceName: dto.spaceName?.trim() || `${me.nickname} & ${target.nickname} 的账本`,
        anniversaryDate: dto.anniversaryDate?.trim() || todayStr,
        status: 'ACTIVE',
      });
      const savedSpace = await manager.save(CoupleSpaceEntity, space);

      me.coupleSpaceId = String(savedSpace.id);
      target.coupleSpaceId = String(savedSpace.id);
      await manager.save(UserEntity, [me, target]);

      if (syncScope !== 'NONE') {
        await this.syncHistoryTransactionsInTx(
          manager,
          [String(me.id), String(target.id)],
          String(savedSpace.id),
          syncScope,
        );
      }

      return this.getCoupleInfo(String(me.id));
    });
  }

  /**
   * 为已绑定情侣补同步绑定前的历史未归属账单至当前情侣空间
   */
  async syncHistory(userId: string, scope: 'ALL' | 'CURRENT_MONTH' = 'ALL') {
    const { user, coupleSpace, partner } =
      await this.coupleContext.getContext(userId);
    if (!coupleSpace || !partner) {
      throw new BadRequestException('当前尚未绑定情侣空间');
    }

    const syncedCount = await this.dataSource.transaction(async (manager) =>
      this.syncHistoryTransactionsInTx(
        manager,
        [String(user.id), String(partner.id)],
        String(coupleSpace.id),
        scope,
      ),
    );
    return { syncedCount };
  }

  /**
   * 更新当前情侣空间的名称或恋爱纪念日
   */
  async updateSpaceInfo(userId: string, dto: UpdateCoupleSpaceDto) {
    const { coupleSpace } = await this.coupleContext.getContext(userId);
    if (!coupleSpace) {
      throw new BadRequestException('当前尚未绑定情侣空间');
    }
    if (dto.spaceName !== undefined && dto.spaceName.trim()) {
      coupleSpace.spaceName = dto.spaceName.trim();
    }
    if (dto.anniversaryDate !== undefined) {
      coupleSpace.anniversaryDate = dto.anniversaryDate.trim() || null;
    }
    await this.spaceRepo.save(coupleSpace);
    return this.getCoupleInfo(userId);
  }

  /**
   * 解除当前情侣绑定关系：归档情侣空间并清空双方引用，各自名下的历史个人账单完整保留
   */
  async unbindPartner(userId: string) {
    return this.dataSource.transaction(async (manager) => {
      const me = await manager.findOne(UserEntity, {
        where: { id: String(userId) },
      });
      if (!me || !me.coupleSpaceId) {
        throw new BadRequestException('当前未处于情侣绑定状态');
      }

      const space = await manager.findOne(CoupleSpaceEntity, {
        where: { id: String(me.coupleSpaceId), status: 'ACTIVE' },
      });
      if (space) {
        space.status = 'UNBOUND';
        space.unboundAt = new Date();
        await manager.save(CoupleSpaceEntity, space);

        await manager.update(
          UserEntity,
          { coupleSpaceId: String(space.id) },
          { coupleSpaceId: null },
        );
      } else {
        me.coupleSpaceId = null;
        await manager.save(UserEntity, me);
      }

      return { unbound: true };
    });
  }
}
