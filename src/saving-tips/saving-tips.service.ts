import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// Default system tips that can be shown to all users
const DEFAULT_TIPS = [
  {
    title: "Reduce Dining Out",
    description: "Cooking at home can save you 50-70% compared to eating out. Try meal prepping on weekends.",
    potentialSaving: 300,
    difficulty: "medium",
    category: "Food & Dining",
    priority: "high",
    actionSteps: JSON.stringify([
      "Plan meals for the week ahead",
      "Buy groceries in bulk",
      "Prep ingredients on weekends",
      "Limit dining out to once per week"
    ]),
  },
  {
    title: "Audit Your Subscriptions",
    description: "The average person has 12+ subscriptions. Cancel ones you haven't used in the past month.",
    potentialSaving: 150,
    difficulty: "easy",
    category: "Entertainment",
    priority: "high",
    actionSteps: JSON.stringify([
      "List all active subscriptions",
      "Review usage for each service",
      "Cancel unused subscriptions",
      "Share family plans when possible"
    ]),
  },
  {
    title: "Use the 24-Hour Rule",
    description: "Wait 24 hours before making any non-essential purchase over $50 to avoid impulse buying.",
    potentialSaving: 200,
    difficulty: "easy",
    category: "Shopping",
    priority: "medium",
    actionSteps: JSON.stringify([
      "Add items to cart but don't checkout",
      "Wait 24 hours before purchasing",
      "Ask yourself if you really need it",
      "Compare prices before buying"
    ]),
  },
  {
    title: "Automate Your Savings",
    description: "Set up automatic transfers to savings right after payday. Pay yourself first!",
    potentialSaving: 500,
    difficulty: "easy",
    category: "Savings",
    priority: "high",
    actionSteps: JSON.stringify([
      "Calculate 10-20% of your income",
      "Set up automatic transfer to savings",
      "Schedule transfer for payday",
      "Increase amount by 1% each month"
    ]),
  },
  {
    title: "Reduce Energy Costs",
    description: "Simple changes like LED bulbs and smart thermostats can reduce energy bills by 20-30%.",
    potentialSaving: 100,
    difficulty: "medium",
    category: "Utilities",
    priority: "medium",
    actionSteps: JSON.stringify([
      "Replace bulbs with LED",
      "Use smart power strips",
      "Adjust thermostat 2-3 degrees",
      "Seal windows and doors"
    ]),
  },
  {
    title: "Review Insurance Annually",
    description: "Shopping around for insurance can save hundreds. Compare rates yearly.",
    potentialSaving: 400,
    difficulty: "medium",
    category: "Insurance",
    priority: "medium",
    actionSteps: JSON.stringify([
      "Get quotes from 3+ providers",
      "Review coverage needs",
      "Bundle policies for discounts",
      "Increase deductibles if possible"
    ]),
  },
];

@Injectable()
export class SavingTipsService {
  constructor(private prisma: PrismaService) {}

  async findAll(userId: string) {
    // Get user's tips
    let tips = await this.prisma.savingTip.findMany({
      where: {
        userId,
        isDismissed: false,
      },
      orderBy: [
        { priority: 'desc' },
        { createdAt: 'desc' },
      ],
    });

    // If user has no tips, seed with default tips
    if (tips.length === 0) {
      await this.seedDefaultTips(userId);
      tips = await this.prisma.savingTip.findMany({
        where: {
          userId,
          isDismissed: false,
        },
        orderBy: [
          { priority: 'desc' },
          { createdAt: 'desc' },
        ],
      });
    }

    // Calculate summary
    const summary = {
      totalPotentialSavings: tips.reduce((sum, tip) => sum + Number(tip.potentialSaving || 0), 0),
      activeTips: tips.filter(t => !t.isApplied).length,
      appliedTips: tips.filter(t => t.isApplied).length,
      highPriorityCount: tips.filter(t => t.priority === 'high').length,
      spendingPatterns: [], // Would be calculated from expenses
    };

    return {
      tips: tips.map(tip => ({
        ...tip,
        actionSteps: tip.actionSteps ? JSON.parse(tip.actionSteps) : [],
        potentialSaving: Number(tip.potentialSaving || 0),
      })),
      summary,
      savedTipIds: tips.filter(t => t.isApplied).map(t => t.id),
    };
  }

  async seedDefaultTips(userId: string) {
    for (const tip of DEFAULT_TIPS) {
      await this.prisma.savingTip.create({
        data: {
          ...tip,
          userId,
          isSystemTip: true,
        },
      });
    }
  }

  async markApplied(id: string, userId: string) {
    const tip = await this.prisma.savingTip.findFirst({
      where: { id, userId },
    });

    if (!tip) {
      throw new NotFoundException('Tip not found');
    }

    return this.prisma.savingTip.update({
      where: { id },
      data: { isApplied: true },
    });
  }

  async dismiss(id: string, userId: string) {
    const tip = await this.prisma.savingTip.findFirst({
      where: { id, userId },
    });

    if (!tip) {
      throw new NotFoundException('Tip not found');
    }

    return this.prisma.savingTip.update({
      where: { id },
      data: { isDismissed: true },
    });
  }

  async getSummary(userId: string) {
    const tips = await this.prisma.savingTip.findMany({
      where: { userId, isDismissed: false },
    });

    return {
      totalPotentialSavings: tips.reduce((sum, tip) => sum + Number(tip.potentialSaving || 0), 0),
      activeTips: tips.filter(t => !t.isApplied).length,
      appliedTips: tips.filter(t => t.isApplied).length,
      highPriorityCount: tips.filter(t => t.priority === 'high').length,
    };
  }
}
