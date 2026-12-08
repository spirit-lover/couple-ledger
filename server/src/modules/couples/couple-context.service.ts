import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CoupleSpaceEntity, UserEntity } from '../../entities';

export interface CoupleContextResult {
  user: UserEntity;
  coupleSpace: CoupleSpaceEntity | null;
  partner: UserEntity | null;
}

/**
 * 情侣关系上下文解析服务：为账单三视角查询、预算核算、AA平账与互动校验统一解析当前用户及伴侣身份
 */
@Injectable()
export class CoupleContextService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(CoupleSpaceEntity)
    private readonly spaceRepo: Repository<CoupleSpaceEntity>,
  ) {}

  /**
   * 根据当前登录用户 ID 获取用户实体、激活的情侣空间及伴侣公开资料（未绑定或已解绑时伴侣为 null）
   */
  async getContext(userId: string): Promise<CoupleContextResult> {
    const user = await this.userRepo.findOne({ where: { id: String(userId) } });
    if (!user) {
      throw new NotFoundException('当前用户不存在');
    }

    if (!user.coupleSpaceId) {
      return { user, coupleSpace: null, partner: null };
    }

    const coupleSpace = await this.spaceRepo.findOne({
      where: { id: String(user.coupleSpaceId), status: 'ACTIVE' },
    });
    if (!coupleSpace) {
      return { user, coupleSpace: null, partner: null };
    }

    const partnerId =
      String(coupleSpace.userAId) === String(user.id)
        ? String(coupleSpace.userBId)
        : String(coupleSpace.userAId);

    const partner = await this.userRepo.findOne({ where: { id: partnerId } });
    return {
      user,
      coupleSpace,
      partner: partner ?? null,
    };
  }
}
