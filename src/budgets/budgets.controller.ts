import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Request,
  Query,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { BudgetsService } from './budgets.service';
import { CreateBudgetDto } from './dto/create-budget.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';

@Controller('budgets')
@UseGuards(AuthGuard('jwt'))
export class BudgetsController {
  constructor(private readonly budgetsService: BudgetsService) {}

  @Post()
  create(@Request() req, @Body() createBudgetDto: CreateBudgetDto) {
    return this.budgetsService.create(req.user.id, createBudgetDto);
  }

  @Get()
  findAll(@Request() req) {
    return this.budgetsService.findAll(req.user.id);
  }

  @Get('status')
  getBudgetStatus(@Request() req) {
    return this.budgetsService.getBudgetStatus(req.user.id);
  }

  @Get('alerts')
  checkAlerts(@Request() req) {
    return this.budgetsService.checkBudgetAlerts(req.user.id);
  }

  @Get('breakdown')
  getCategoryBreakdown(
    @Request() req,
    @Query('period') period: string = 'MONTHLY',
  ) {
    return this.budgetsService.getCategoryBreakdown(req.user.id, period);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Request() req) {
    return this.budgetsService.findOne(id, req.user.id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Request() req,
    @Body() updateBudgetDto: UpdateBudgetDto,
  ) {
    return this.budgetsService.update(id, req.user.id, updateBudgetDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Request() req) {
    return this.budgetsService.remove(id, req.user.id);
  }

  @Post(':id/reset-alerts')
  resetAlerts(@Param('id') id: string, @Request() req) {
    // First verify the budget belongs to the user
    return this.budgetsService.findOne(id, req.user.id).then(() => {
      return this.budgetsService.resetAlertFlags(id);
    });
  }
}
