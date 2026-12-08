import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * 标记控制器或路由方法为公开接口，跳过全局 JWT 鉴权守卫（例如登录、注册接口）。
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
