import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsString({ message: '请输入有效的登录账号' })
  @IsNotEmpty({ message: '登录账号不能为空' })
  @MinLength(3, { message: '登录账号长度至少为 3 个字符' })
  @MaxLength(32, { message: '登录账号长度不能超过 32 个字符' })
  username: string;

  @IsString({ message: '请输入有效的登录密码' })
  @IsNotEmpty({ message: '登录密码不能为空' })
  @MinLength(6, { message: '登录密码长度至少为 6 位' })
  @MaxLength(64, { message: '登录密码长度不能超过 64 位' })
  password: string;

  @IsOptional()
  @IsString({ message: '昵称格式不正确' })
  @MaxLength(32, { message: '昵称长度不能超过 32 个字符' })
  nickname?: string;
}

export class LoginDto {
  @IsString({ message: '请输入登录账号' })
  @IsNotEmpty({ message: '登录账号不能为空' })
  username: string;

  @IsString({ message: '请输入登录密码' })
  @IsNotEmpty({ message: '登录密码不能为空' })
  password: string;
}

export class RefreshTokenDto {
  @IsString({ message: '刷新凭证格式无效' })
  @IsNotEmpty({ message: '刷新凭证不能为空' })
  refreshToken: string;
}

export class UpdateProfileDto {
  @IsOptional()
  @IsString({ message: '昵称格式不正确' })
  @MaxLength(32, { message: '昵称长度不能超过 32 个字符' })
  nickname?: string;

  @IsOptional()
  @IsString({ message: '头像地址格式不正确' })
  @MaxLength(500, { message: '头像地址过长' })
  avatarUrl?: string;
}
