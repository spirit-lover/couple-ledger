import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

/**
 * 全局成功响应转换拦截器：将业务返回值统一包装为 { code: 200, message: '操作成功', data }
 */
@Injectable()
export class TransformInterceptor<T>
  implements NestInterceptor<T, ApiResponse<T>>
{
  /**
   * 拦截控制器返回结果并封装标准信封结构；
   * 若响应头已由文件流下载接口直接写出（headersSent），或已包含标准信封结构，则直接原样透传避免二次写流报错
   */
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T>> {
    return next.handle().pipe(
      map((data) => {
        const httpRes = context.switchToHttp().getResponse<{ headersSent?: boolean }>();
        if (httpRes?.headersSent) {
          return data as unknown as ApiResponse<T>;
        }
        if (
          data &&
          typeof data === 'object' &&
          'code' in data &&
          'message' in data &&
          'data' in data
        ) {
          return data as ApiResponse<T>;
        }
        return {
          code: 200,
          message: '操作成功',
          data: (data === undefined ? null : data) as T,
        };
      }),
    );
  }
}
