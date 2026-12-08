import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AuthService } from './auth.service';
import {
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  UpdateProfileDto,
} from './dto/auth.dto';

/**
 * 认证与个人资料控制器：提供注册、登录、Token 刷新及当前用户资料查询与更新
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * 注册新用户并初始化默认账户与分类
   */
  @Public()
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  /**
   * 账号密码登录
   */
  @Public()
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  /**
   * 刷新访问令牌
   */
  @Public()
  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto);
  }

  /**
   * 获取当前登录用户详情与情侣绑定摘要
   */
  @Get('me')
  me(@CurrentUser() user: AuthUserPayload) {
    return this.authService.buildUserProfile(user.userId);
  }

  /**
   * 修改当前用户昵称与头像
   */
  @Patch('profile')
  updateProfile(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.authService.updateProfile(user.userId, dto);
  }
}
