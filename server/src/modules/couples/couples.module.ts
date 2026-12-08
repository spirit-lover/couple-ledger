import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CoupleSpaceEntity, UserEntity } from '../../entities';
import { CoupleContextService } from './couple-context.service';
import { CouplesController } from './couples.controller';
import { CouplesService } from './couples.service';

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity, CoupleSpaceEntity])],
  controllers: [CouplesController],
  providers: [CouplesService, CoupleContextService],
  exports: [CoupleContextService, CouplesService],
})
export class CouplesModule {}
