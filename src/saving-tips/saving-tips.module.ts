import { Module } from '@nestjs/common';
import { SavingTipsController } from './saving-tips.controller';
import { SavingTipsService } from './saving-tips.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [SavingTipsController],
  providers: [SavingTipsService],
  exports: [SavingTipsService],
})
export class SavingTipsModule {}
