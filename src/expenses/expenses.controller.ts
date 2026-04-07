import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, Request, Query } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ExpensesService } from './expenses.service';
import { AiService, CategorySuggestion, TransactionInsight } from './ai.service';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';

@Controller('expenses')
@UseGuards(AuthGuard('jwt'))
export class ExpensesController {
  constructor(
    private readonly expensesService: ExpensesService,
    private readonly aiService: AiService,
  ) {}

  @Post()
  create(@Request() req, @Body() createExpenseDto: CreateExpenseDto) {
    return this.expensesService.create(req.user.id, createExpenseDto);
  }

  @Get()
  findAll(
    @Request() req,
    @Query('categoryId') categoryId?: string,
    @Query('status') status?: string,
    @Query('createdAt') createdAt?: string,
  ) {
    return this.expensesService.findAll(req.user.id, { categoryId, status, createdAt });
  }

  @Get('stats')
  getStats(@Request() req) {
    return this.expensesService.getStats(req.user.id);
  }

  @Get('trend')
  getSpendingTrend(@Request() req, @Query('days') days?: string) {
    return this.expensesService.getSpendingTrend(req.user.id, days ? parseInt(days, 10) : 30);
  }

  @Get('categories/breakdown')
  getCategoryBreakdown(@Request() req) {
    return this.expensesService.getCategoryBreakdown(req.user.id);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Request() req) {
    return this.expensesService.findOne(id, req.user.id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Request() req, @Body() updateExpenseDto: UpdateExpenseDto) {
    return this.expensesService.update(id, req.user.id, updateExpenseDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Request() req) {
    return this.expensesService.remove(id, req.user.id);
  }

  // AI Endpoints

  @Post('ai/suggest-category')
  suggestCategory(
    @Request() req,
    @Body() body: { description: string; merchant?: string; amount?: number },
  ): Promise<CategorySuggestion[]> {
    return this.aiService.suggestCategory(
      req.user.id,
      body.description,
      body.merchant,
      body.amount,
    );
  }

  @Post('ai/auto-categorize')
  autoCategorize(
    @Request() req,
    @Body() body: { transactionIds: string[] },
  ) {
    return this.aiService.autoCategorize(req.user.id, body.transactionIds);
  }

  @Get('ai/detect-anomalies')
  detectAnomalies(@Request() req): Promise<TransactionInsight> {
    return this.aiService.detectAnomalies(req.user.id);
  }

  @Get('ai/insights')
  getAiInsights(@Request() req) {
    return this.aiService.getInsightsSummary(req.user.id);
  }

  // Premium Export/Share Endpoints

  @Post('export')
  exportTransactions(
    @Request() req,
    @Body() body: { transactionIds?: string[] },
  ) {
    return this.expensesService.exportTransactions(req.user.id, body.transactionIds);
  }

  @Post('share')
  getShareData(
    @Request() req,
    @Body() body: { transactionIds?: string[] },
  ) {
    return this.expensesService.getShareData(req.user.id, body.transactionIds);
  }
}
