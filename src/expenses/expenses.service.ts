import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';

@Injectable()
export class ExpensesService {
  private readonly TRANSACTION_LIMIT = 10;

  constructor(private prisma: PrismaService) {}

  async create(userId: string, createExpenseDto: CreateExpenseDto) {
    // Check transaction limit for non-premium users
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isPremium: true },
    });

    if (!user?.isPremium) {
      const transactionCount = await this.prisma.expense.count({
        where: { userId },
      });

      if (transactionCount >= this.TRANSACTION_LIMIT) {
        throw new ForbiddenException(
          `Transaction limit reached. Free users can only add ${this.TRANSACTION_LIMIT} transactions. Upgrade to Premium for unlimited transactions.`
        );
      }
    }

    return this.prisma.expense.create({
      data: {
        ...createExpenseDto,
        date: new Date(createExpenseDto.date),
        userId,
      },
      include: { category: true },
    });
  }

  async findAll(userId: string, filters?: { categoryId?: string; status?: string; createdAt?: string }) {
    // Build where clause
    const where: any = {
      userId,
      ...(filters?.categoryId && { categoryId: filters.categoryId }),
      ...(filters?.status && { status: filters.status as any }),
    };

    // Filter by createdAt date (YYYY-MM-DD format)
    if (filters?.createdAt) {
      const startOfDay = new Date(filters.createdAt);
      startOfDay.setHours(0, 0, 0, 0);

      const endOfDay = new Date(filters.createdAt);
      endOfDay.setHours(23, 59, 59, 999);

      where.createdAt = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }

    return this.prisma.expense.findMany({
      where,
      include: { category: true, vendor: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, userId: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, userId },
      include: { category: true, vendor: true, claim: true },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    return expense;
  }

  async update(id: string, userId: string, updateExpenseDto: UpdateExpenseDto) {
    await this.findOne(id, userId);
    return this.prisma.expense.update({
      where: { id },
      data: {
        ...updateExpenseDto,
        ...(updateExpenseDto.date && { date: new Date(updateExpenseDto.date) }),
      },
      include: { category: true },
    });
  }

  async remove(id: string, userId: string) {
    await this.findOne(id, userId);
    return this.prisma.expense.delete({ where: { id } });
  }

  async getStats(userId: string) {
    const [total, byCategory, byStatus] = await Promise.all([
      this.prisma.expense.aggregate({
        where: { userId },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.expense.groupBy({
        by: ['categoryId'],
        where: { userId },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.expense.groupBy({
        by: ['status'],
        where: { userId },
        _sum: { amount: true },
        _count: true,
      }),
    ]);
    return { total, byCategory, byStatus };
  }

  async getSpendingTrend(userId: string, days: number = 30) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    startDate.setHours(0, 0, 0, 0);

    const expenses = await this.prisma.expense.findMany({
      where: {
        userId,
        date: { gte: startDate },
      },
      select: {
        amount: true,
        date: true,
      },
      orderBy: { date: 'asc' },
    });

    // Group expenses by date
    const trendMap = new Map<string, { income: number; expense: number }>();

    // Initialize all dates in range
    for (let i = 0; i <= days; i++) {
      const date = new Date(startDate);
      date.setDate(date.getDate() + i);
      const dateKey = date.toISOString().split('T')[0];
      trendMap.set(dateKey, { income: 0, expense: 0 });
    }

    // Aggregate expenses by date
    for (const exp of expenses) {
      const dateKey = new Date(exp.date).toISOString().split('T')[0];
      const current = trendMap.get(dateKey) || { income: 0, expense: 0 };
      const amount = Number(exp.amount);

      if (amount >= 0) {
        current.income += amount;
      } else {
        current.expense += Math.abs(amount);
      }

      trendMap.set(dateKey, current);
    }

    // Convert to array format
    return Array.from(trendMap.entries()).map(([date, values]) => ({
      date,
      income: values.income,
      expense: values.expense,
    }));
  }

  async getCategoryBreakdown(userId: string) {
    const expenses = await this.prisma.expense.findMany({
      where: { userId },
      select: {
        amount: true,
        category: {
          select: {
            id: true,
            name: true,
            color: true,
          },
        },
      },
    });

    // Group by category
    const categoryMap = new Map<string, { name: string; color: string | null; amount: number }>();

    for (const exp of expenses) {
      const categoryName = exp.category?.name || 'Uncategorized';
      const categoryId = exp.category?.id || 'uncategorized';
      const current = categoryMap.get(categoryId) || {
        name: categoryName,
        color: exp.category?.color || null,
        amount: 0,
      };
      current.amount += Math.abs(Number(exp.amount));
      categoryMap.set(categoryId, current);
    }

    return Array.from(categoryMap.entries()).map(([id, values]) => ({
      id,
      name: values.name,
      color: values.color,
      amount: values.amount,
    }));
  }

  async checkPremiumAccess(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isPremium: true },
    });
    return user?.isPremium ?? false;
  }

  async exportTransactions(userId: string, transactionIds?: string[]) {
    // Check premium access
    const isPremium = await this.checkPremiumAccess(userId);
    if (!isPremium) {
      throw new ForbiddenException('Export feature is only available for Premium users');
    }

    const whereClause: any = { userId };
    if (transactionIds && transactionIds.length > 0) {
      whereClause.id = { in: transactionIds };
    }

    const expenses = await this.prisma.expense.findMany({
      where: whereClause,
      include: { category: true },
      orderBy: { date: 'desc' },
    });

    return expenses.map(exp => ({
      id: exp.id,
      date: exp.date.toISOString().split('T')[0],
      description: exp.description || exp.merchant || '',
      category: exp.category?.name || 'Uncategorized',
      amount: Number(exp.amount),
      type: Number(exp.amount) >= 0 ? 'Income' : 'Expense',
      currency: exp.currency,
      status: exp.status,
    }));
  }

  async getShareData(userId: string, transactionIds?: string[]) {
    // Check premium access
    const isPremium = await this.checkPremiumAccess(userId);
    if (!isPremium) {
      throw new ForbiddenException('Share feature is only available for Premium users');
    }

    const whereClause: any = { userId };
    if (transactionIds && transactionIds.length > 0) {
      whereClause.id = { in: transactionIds };
    }

    const expenses = await this.prisma.expense.findMany({
      where: whereClause,
      include: { category: true },
      orderBy: { date: 'desc' },
      take: 10, // Limit for WhatsApp message
    });

    const totalIncome = expenses
      .filter(e => Number(e.amount) >= 0)
      .reduce((sum, e) => sum + Number(e.amount), 0);

    const totalExpense = expenses
      .filter(e => Number(e.amount) < 0)
      .reduce((sum, e) => sum + Math.abs(Number(e.amount)), 0);

    return {
      transactions: expenses.map(exp => ({
        date: exp.date.toISOString().split('T')[0],
        description: exp.description || exp.merchant || '',
        category: exp.category?.name || 'Uncategorized',
        amount: Number(exp.amount),
      })),
      summary: {
        totalIncome,
        totalExpense,
        netBalance: totalIncome - totalExpense,
        count: expenses.length,
      },
    };
  }
}
