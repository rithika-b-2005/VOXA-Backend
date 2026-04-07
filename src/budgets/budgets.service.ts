import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBudgetDto } from './dto/create-budget.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';
import { Decimal } from '@prisma/client/runtime/library';

export interface BudgetStatus {
  id: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  categoryIcon: string | null;
  limit: number;
  spent: number;
  remaining: number;
  percentage: number;
  status: 'GOOD' | 'WARNING' | 'CRITICAL' | 'EXCEEDED';
  period: string;
  startDate: Date;
  endDate: Date;
  daysRemaining: number;
}

export interface BudgetAlert {
  budgetId: string;
  categoryName: string | null;
  type: '50' | '80' | '100';
  percentage: number;
  message: string;
}

@Injectable()
export class BudgetsService {
  constructor(private prisma: PrismaService) {}

  async create(userId: string, createBudgetDto: CreateBudgetDto) {
    // Check for existing budget with same category and period
    const existing = await this.prisma.budget.findFirst({
      where: {
        userId,
        categoryId: createBudgetDto.categoryId || null,
        period: createBudgetDto.period || 'MONTHLY',
      },
    });

    if (existing) {
      throw new ConflictException(
        'A budget already exists for this category and period',
      );
    }

    // If categoryId is provided, verify it belongs to the user
    if (createBudgetDto.categoryId) {
      const category = await this.prisma.category.findFirst({
        where: { id: createBudgetDto.categoryId, userId },
      });
      if (!category) {
        throw new BadRequestException('Category not found');
      }
    }

    return this.prisma.budget.create({
      data: {
        amount: createBudgetDto.amount,
        period: createBudgetDto.period || 'MONTHLY',
        startDate: createBudgetDto.startDate
          ? new Date(createBudgetDto.startDate)
          : new Date(),
        alertAt50: createBudgetDto.alertAt50 ?? true,
        alertAt80: createBudgetDto.alertAt80 ?? true,
        alertAt100: createBudgetDto.alertAt100 ?? true,
        categoryId: createBudgetDto.categoryId || null,
        userId,
      },
      include: {
        category: true,
      },
    });
  }

  async findAll(userId: string) {
    return this.prisma.budget.findMany({
      where: { userId },
      include: { category: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, userId: string) {
    const budget = await this.prisma.budget.findFirst({
      where: { id, userId },
      include: { category: true },
    });
    if (!budget) throw new NotFoundException('Budget not found');
    return budget;
  }

  async update(id: string, userId: string, updateBudgetDto: UpdateBudgetDto) {
    await this.findOne(id, userId);

    // If changing category, verify it belongs to user
    if (updateBudgetDto.categoryId) {
      const category = await this.prisma.category.findFirst({
        where: { id: updateBudgetDto.categoryId, userId },
      });
      if (!category) {
        throw new BadRequestException('Category not found');
      }
    }

    return this.prisma.budget.update({
      where: { id },
      data: {
        ...updateBudgetDto,
        startDate: updateBudgetDto.startDate
          ? new Date(updateBudgetDto.startDate)
          : undefined,
      },
      include: { category: true },
    });
  }

  async remove(id: string, userId: string) {
    await this.findOne(id, userId);
    return this.prisma.budget.delete({ where: { id } });
  }

  // Get the current period date range based on budget settings
  private getPeriodDates(
    period: string,
    startDate: Date,
  ): { start: Date; end: Date } {
    const now = new Date();
    let start: Date;
    let end: Date;

    switch (period) {
      case 'WEEKLY':
        // Find the current week's start based on the original start date's day
        const dayOfWeek = startDate.getDay();
        start = new Date(now);
        const currentDay = start.getDay();
        const diff = currentDay >= dayOfWeek ? currentDay - dayOfWeek : 7 - (dayOfWeek - currentDay);
        start.setDate(start.getDate() - diff);
        start.setHours(0, 0, 0, 0);
        end = new Date(start);
        end.setDate(end.getDate() + 7);
        break;

      case 'YEARLY':
        // Current year from the start date's month/day
        start = new Date(now.getFullYear(), startDate.getMonth(), startDate.getDate());
        if (start > now) {
          start.setFullYear(start.getFullYear() - 1);
        }
        end = new Date(start);
        end.setFullYear(end.getFullYear() + 1);
        break;

      case 'MONTHLY':
      default:
        // Current month from the start date's day
        const budgetDay = startDate.getDate();
        start = new Date(now.getFullYear(), now.getMonth(), budgetDay);
        if (start > now) {
          start.setMonth(start.getMonth() - 1);
        }
        start.setHours(0, 0, 0, 0);
        end = new Date(start);
        end.setMonth(end.getMonth() + 1);
        break;
    }

    return { start, end };
  }

  // Calculate spent amount for a budget in the current period
  private async calculateSpent(
    userId: string,
    categoryId: string | null,
    periodStart: Date,
    periodEnd: Date,
  ): Promise<number> {
    const where: any = {
      userId,
      date: {
        gte: periodStart,
        lt: periodEnd,
      },
    };

    if (categoryId) {
      where.categoryId = categoryId;
    }

    const result = await this.prisma.expense.aggregate({
      where,
      _sum: { amount: true },
    });

    return result._sum.amount ? Number(result._sum.amount) : 0;
  }

  // Get status label based on percentage
  private getStatusLabel(
    percentage: number,
  ): 'GOOD' | 'WARNING' | 'CRITICAL' | 'EXCEEDED' {
    if (percentage >= 100) return 'EXCEEDED';
    if (percentage >= 80) return 'CRITICAL';
    if (percentage >= 50) return 'WARNING';
    return 'GOOD';
  }

  // Get all budgets with their current status
  async getBudgetStatus(userId: string): Promise<{
    budgets: BudgetStatus[];
    overall: {
      totalBudget: number;
      totalSpent: number;
      percentage: number;
    };
  }> {
    const budgets = await this.prisma.budget.findMany({
      where: { userId },
      include: { category: true },
    });

    const budgetStatuses: BudgetStatus[] = [];
    let totalBudget = 0;
    let totalSpent = 0;

    for (const budget of budgets) {
      const { start, end } = this.getPeriodDates(budget.period, budget.startDate);
      const spent = await this.calculateSpent(userId, budget.categoryId, start, end);
      const limit = Number(budget.amount);
      const remaining = Math.max(0, limit - spent);
      const percentage = limit > 0 ? (spent / limit) * 100 : 0;

      // Calculate days remaining in period
      const now = new Date();
      const daysRemaining = Math.max(
        0,
        Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)),
      );

      budgetStatuses.push({
        id: budget.id,
        categoryId: budget.categoryId,
        categoryName: budget.category?.name || null,
        categoryColor: budget.category?.color || null,
        categoryIcon: budget.category?.icon || null,
        limit,
        spent,
        remaining,
        percentage: Math.round(percentage * 100) / 100,
        status: this.getStatusLabel(percentage),
        period: budget.period,
        startDate: start,
        endDate: end,
        daysRemaining,
      });

      totalBudget += limit;
      totalSpent += spent;
    }

    return {
      budgets: budgetStatuses,
      overall: {
        totalBudget,
        totalSpent,
        percentage:
          totalBudget > 0
            ? Math.round((totalSpent / totalBudget) * 100 * 100) / 100
            : 0,
      },
    };
  }

  // Check budgets and return any alerts that should be triggered
  async checkBudgetAlerts(userId: string): Promise<BudgetAlert[]> {
    const budgets = await this.prisma.budget.findMany({
      where: { userId },
      include: { category: true },
    });

    const alerts: BudgetAlert[] = [];

    for (const budget of budgets) {
      const { start, end } = this.getPeriodDates(budget.period, budget.startDate);
      const spent = await this.calculateSpent(userId, budget.categoryId, start, end);
      const limit = Number(budget.amount);
      const percentage = limit > 0 ? (spent / limit) * 100 : 0;

      const categoryName = budget.category?.name || 'Overall';

      // Check 100% threshold
      if (percentage >= 100 && budget.alertAt100 && !budget.alert100Sent) {
        alerts.push({
          budgetId: budget.id,
          categoryName,
          type: '100',
          percentage: Math.round(percentage * 100) / 100,
          message: `You have exceeded your ${categoryName} budget! Spent: ${spent.toFixed(2)} / ${limit.toFixed(2)}`,
        });

        // Mark alert as sent
        await this.prisma.budget.update({
          where: { id: budget.id },
          data: { alert100Sent: true },
        });
      }
      // Check 80% threshold
      else if (
        percentage >= 80 &&
        percentage < 100 &&
        budget.alertAt80 &&
        !budget.alert80Sent
      ) {
        alerts.push({
          budgetId: budget.id,
          categoryName,
          type: '80',
          percentage: Math.round(percentage * 100) / 100,
          message: `Warning: You've used ${percentage.toFixed(1)}% of your ${categoryName} budget`,
        });

        await this.prisma.budget.update({
          where: { id: budget.id },
          data: { alert80Sent: true },
        });
      }
      // Check 50% threshold
      else if (
        percentage >= 50 &&
        percentage < 80 &&
        budget.alertAt50 &&
        !budget.alert50Sent
      ) {
        alerts.push({
          budgetId: budget.id,
          categoryName,
          type: '50',
          percentage: Math.round(percentage * 100) / 100,
          message: `Heads up: You've used ${percentage.toFixed(1)}% of your ${categoryName} budget`,
        });

        await this.prisma.budget.update({
          where: { id: budget.id },
          data: { alert50Sent: true },
        });
      }
    }

    return alerts;
  }

  // Reset alert flags for a new period (call this when period changes)
  async resetAlertFlags(budgetId: string) {
    return this.prisma.budget.update({
      where: { id: budgetId },
      data: {
        alert50Sent: false,
        alert80Sent: false,
        alert100Sent: false,
      },
    });
  }

  // Get spending breakdown by category for a user
  async getCategoryBreakdown(userId: string, period: string = 'MONTHLY') {
    const now = new Date();
    let start: Date;

    switch (period) {
      case 'WEEKLY':
        start = new Date(now);
        start.setDate(start.getDate() - 7);
        break;
      case 'YEARLY':
        start = new Date(now);
        start.setFullYear(start.getFullYear() - 1);
        break;
      case 'MONTHLY':
      default:
        start = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
    }

    const expenses = await this.prisma.expense.findMany({
      where: {
        userId,
        date: { gte: start },
      },
      include: { category: true },
    });

    const breakdown: Record<
      string,
      { categoryId: string | null; name: string; amount: number; color: string | null }
    > = {};

    for (const expense of expenses) {
      const categoryName = expense.category?.name || 'Uncategorized';
      const categoryId = expense.categoryId;
      const color = expense.category?.color || null;

      if (!breakdown[categoryName]) {
        breakdown[categoryName] = { categoryId, name: categoryName, amount: 0, color };
      }
      breakdown[categoryName].amount += Number(expense.amount);
    }

    const total = Object.values(breakdown).reduce((sum, cat) => sum + cat.amount, 0);

    return Object.values(breakdown)
      .map((cat) => ({
        ...cat,
        percentage: total > 0 ? Math.round((cat.amount / total) * 100 * 100) / 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }
}
