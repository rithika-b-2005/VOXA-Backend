import { Module } from '@nestjs/common';
import { ExpensesService } from './expenses.service';
import { AiService } from './ai.service';
import { ExpensesController } from './expenses.controller';

@Module({
  providers: [ExpensesService, AiService],
  controllers: [ExpensesController],
  exports: [ExpensesService, AiService],
})
export class ExpensesModule {}
