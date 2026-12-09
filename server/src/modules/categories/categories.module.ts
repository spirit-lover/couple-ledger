import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Repository } from 'typeorm';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { DEFAULT_CATEGORIES } from '../../common/constants/default-categories';
import { CategoryEntity, CategoryType } from '../../entities';

export class CreateCategoryDto {
  @IsString({ message: '请输入分类名称' })
  @IsNotEmpty({ message: '分类名称不能为空' })
  @MaxLength(32, { message: '分类名称不能超过 32 个字符' })
  name: string;

  @IsIn(['EXPENSE', 'INCOME'], { message: '分类类型只能为支出或收入' })
  type: CategoryType;

  @IsOptional()
  @IsString()
  icon?: string;

  @IsOptional()
  @IsString()
  color?: string;
}

export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @MaxLength(32, { message: '分类名称不能超过 32 个字符' })
  name?: string;

  @IsOptional()
  @IsString()
  icon?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

/**
 * 收支分类服务：支持按支出/收入查询以及用户自定义新增、编辑排序与停用归档
 */
@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(CategoryEntity)
    private readonly categoryRepo: Repository<CategoryEntity>,
  ) {}

  /**
   * 为已有用户幂等补齐扩展后的新系统预设分类（保留用户既有自定义与已归档分类，避免重复写入）
   */
  private async ensurePresetCategories(userId: string) {
    const existingAll = await this.categoryRepo.find({
      where: { userId: String(userId) },
    });
    const existingKeys = new Set(
      existingAll.map((c) => `${c.type}:${c.name.trim()}`),
    );
    let maxSort = existingAll.reduce(
      (acc, cur) => (cur.sortOrder > acc ? cur.sortOrder : acc),
      0,
    );

    const missing = DEFAULT_CATEGORIES.filter(
      (item) => !existingKeys.has(`${item.type}:${item.name}`),
    );
    if (missing.length === 0) {
      return;
    }

    const toCreate = missing.map((item) => {
      maxSort += 1;
      return this.categoryRepo.create({
        userId: String(userId),
        name: item.name,
        type: item.type,
        icon: item.icon,
        color: item.color,
        isSystem: true,
        sortOrder: maxSort,
        isArchived: false,
      });
    });
    await this.categoryRepo.save(toCreate);
  }

  /**
   * 获取当前用户全部未归档分类列表，可选按 EXPENSE / INCOME 过滤
   */
  async list(userId: string, type?: CategoryType) {
    await this.ensurePresetCategories(userId);
    const where: Record<string, unknown> = {
      userId: String(userId),
      isArchived: false,
    };
    if (type === 'EXPENSE' || type === 'INCOME') {
      where.type = type;
    }
    const items = await this.categoryRepo.find({
      where,
      order: { sortOrder: 'ASC', id: 'ASC' },
    });
    return items.map((c) => ({
      ...c,
      id: String(c.id),
      userId: String(c.userId),
    }));
  }

  /**
   * 新增自定义收支分类
   */
  async create(userId: string, dto: CreateCategoryDto) {
    const cleanName = dto.name.trim();
    if (!cleanName) {
      throw new BadRequestException('分类名称不能为空');
    }
    const count = await this.categoryRepo.count({
      where: { userId: String(userId), type: dto.type },
    });
    const entity = this.categoryRepo.create({
      userId: String(userId),
      name: cleanName,
      type: dto.type,
      icon: dto.icon || (dto.type === 'EXPENSE' ? '🛒' : '💰'),
      color: dto.color || (dto.type === 'EXPENSE' ? '#FF7A59' : '#10B981'),
      isSystem: false,
      sortOrder: count + 1,
      isArchived: false,
    });
    const saved = await this.categoryRepo.save(entity);
    return { ...saved, id: String(saved.id), userId: String(saved.userId) };
  }

  /**
   * 修改分类名称、图标配色或展示顺序
   */
  async update(userId: string, categoryId: string, dto: UpdateCategoryDto) {
    const cat = await this.categoryRepo.findOne({
      where: { id: String(categoryId), userId: String(userId) },
    });
    if (!cat) {
      throw new NotFoundException('未找到对应分类');
    }
    if (dto.name !== undefined && dto.name.trim()) {
      cat.name = dto.name.trim();
    }
    if (dto.icon !== undefined) {
      cat.icon = dto.icon;
    }
    if (dto.color !== undefined) {
      cat.color = dto.color;
    }
    if (dto.sortOrder !== undefined) {
      cat.sortOrder = dto.sortOrder;
    }
    const saved = await this.categoryRepo.save(cat);
    return { ...saved, id: String(saved.id), userId: String(saved.userId) };
  }

  /**
   * 软归档分类，保留已有历史账单的分类展示能力
   */
  async archive(userId: string, categoryId: string) {
    const cat = await this.categoryRepo.findOne({
      where: { id: String(categoryId), userId: String(userId) },
    });
    if (!cat) {
      throw new NotFoundException('未找到对应分类');
    }
    const remaining = await this.categoryRepo.count({
      where: {
        userId: String(userId),
        type: cat.type,
        isArchived: false,
      },
    });
    if (remaining <= 1) {
      throw new BadRequestException('每种收支类型至少需要保留一个分类');
    }
    cat.isArchived = true;
    await this.categoryRepo.save(cat);
    return { archived: true };
  }
}

/**
 * 收支分类控制器
 */
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUserPayload,
    @Query('type') type?: CategoryType,
  ) {
    return this.categoriesService.list(user.userId, type);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: CreateCategoryDto,
  ) {
    return this.categoriesService.create(user.userId, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.categoriesService.update(user.userId, id, dto);
  }

  @Delete(':id')
  archive(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.categoriesService.archive(user.userId, id);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([CategoryEntity])],
  controllers: [CategoriesController],
  providers: [CategoriesService],
  exports: [CategoriesService],
})
export class CategoriesModule {}
