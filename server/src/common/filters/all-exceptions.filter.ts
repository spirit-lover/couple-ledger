import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';

/**
 * 全局异常过滤器：提取 DTO class-validator 校验失败文案或业务异常文案，向前端输出统一可读错误原因
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  /**
   * 捕获任意未处理异常并规范化 HTTP 状态码与中文业务错误消息
   */
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = '服务器内部处理异常，请稍后重试';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const resBody = exception.getResponse();
      if (typeof resBody === 'string') {
        message = resBody;
      } else if (resBody && typeof resBody === 'object') {
        const rawMsg = (resBody as Record<string, unknown>).message;
        if (Array.isArray(rawMsg) && rawMsg.length > 0) {
          message = String(rawMsg[0]);
        } else if (typeof rawMsg === 'string' && rawMsg.trim()) {
          message = rawMsg;
        }
      }
    } else if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack);
    }

    response.status(status).json({
      code: status,
      message,
      data: null,
    });
  }
}
