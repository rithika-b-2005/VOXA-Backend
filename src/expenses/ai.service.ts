import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface CategorySuggestion {
  categoryId: string;
  categoryName: string;
  confidence: number;
  reason: string;
}

interface AnomalyResult {
  id: string;
  type: 'duplicate' | 'unusual_amount' | 'recurring' | 'weekend_spending' | 'large_transaction';
  severity: 'low' | 'medium' | 'high';
  message: string;
  description?: string;
  amount?: number;
  relatedTransactionId?: string;
}

export interface TransactionInsight {
  totalAnalyzed: number;
  anomalies: AnomalyResult[];
  suggestions: {
    transactionId: string;
    description: string;
    amount: number;
    currentCategory: string | null;
    suggestedCategory: CategorySuggestion;
  }[];
  stats: {
    totalSpent: number;
    avgTransaction: number;
    largestTransaction: number;
    transactionsThisMonth: number;
  };
}

@Injectable()
export class AiService {
  // Category keywords mapping for intelligent categorization
  private categoryKeywords: Record<string, string[]> = {
    'Food & Dining': ['restaurant', 'cafe', 'coffee', 'food', 'pizza', 'burger', 'sushi', 'dining', 'eat', 'lunch', 'dinner', 'breakfast', 'zomato', 'swiggy', 'uber eats', 'doordash', 'grubhub', 'mcdonald', 'starbucks', 'subway', 'domino', 'kfc'],
    'Transportation': ['uber', 'lyft', 'taxi', 'cab', 'fuel', 'gas', 'petrol', 'diesel', 'parking', 'toll', 'metro', 'bus', 'train', 'flight', 'airline', 'ola', 'rapido'],
    'Shopping': ['amazon', 'flipkart', 'walmart', 'target', 'mall', 'store', 'shop', 'retail', 'clothing', 'fashion', 'electronics', 'myntra', 'ajio'],
    'Entertainment': ['netflix', 'spotify', 'movie', 'cinema', 'theatre', 'concert', 'game', 'gaming', 'disney', 'hbo', 'prime video', 'youtube', 'hotstar'],
    'Utilities': ['electricity', 'water', 'gas bill', 'internet', 'wifi', 'phone', 'mobile', 'broadband', 'utility', 'jio', 'airtel', 'vodafone', 'bsnl'],
    'Healthcare': ['hospital', 'doctor', 'medical', 'pharmacy', 'medicine', 'health', 'clinic', 'dental', 'apollo', 'medplus', '1mg', 'pharmeasy'],
    'Education': ['school', 'college', 'university', 'course', 'udemy', 'coursera', 'book', 'tuition', 'education', 'learn', 'training'],
    'Travel': ['hotel', 'booking', 'airbnb', 'resort', 'vacation', 'trip', 'travel', 'makemytrip', 'goibibo', 'oyo', 'agoda'],
    'Groceries': ['grocery', 'supermarket', 'bigbasket', 'grofers', 'blinkit', 'zepto', 'dmart', 'reliance fresh', 'more', 'vegetables', 'fruits'],
    'Software & Services': ['software', 'subscription', 'saas', 'cloud', 'aws', 'azure', 'google cloud', 'github', 'notion', 'slack', 'zoom', 'microsoft', 'adobe', 'figma'],
    'Office Supplies': ['office', 'stationery', 'supplies', 'printer', 'paper', 'desk', 'chair', 'furniture'],
    'Rent': ['rent', 'lease', 'housing', 'apartment', 'property'],
    'Insurance': ['insurance', 'policy', 'premium', 'lic', 'hdfc life', 'icici prudential'],
    'Investment': ['investment', 'mutual fund', 'stock', 'trading', 'zerodha', 'groww', 'upstox', 'sip'],
  };

  constructor(private prisma: PrismaService) {}

  /**
   * Suggests a category for a transaction based on its description/merchant
   */
  async suggestCategory(
    userId: string,
    description: string,
    merchant?: string,
    amount?: number,
  ): Promise<CategorySuggestion[]> {
    // Get user's categories
    const categories = await this.prisma.category.findMany({
      where: { userId },
    });

    if (categories.length === 0) {
      return [];
    }

    const searchText = `${description} ${merchant || ''}`.toLowerCase();
    const suggestions: CategorySuggestion[] = [];

    // First, try to match with predefined keywords
    for (const [categoryName, keywords] of Object.entries(this.categoryKeywords)) {
      const matchedKeywords = keywords.filter(kw => searchText.includes(kw));
      if (matchedKeywords.length > 0) {
        // Find matching user category
        const userCategory = categories.find(
          c => c.name.toLowerCase().includes(categoryName.toLowerCase()) ||
               categoryName.toLowerCase().includes(c.name.toLowerCase())
        );

        if (userCategory) {
          const confidence = Math.min(0.95, 0.6 + matchedKeywords.length * 0.1);
          suggestions.push({
            categoryId: userCategory.id,
            categoryName: userCategory.name,
            confidence,
            reason: `Matched keywords: ${matchedKeywords.slice(0, 3).join(', ')}`,
          });
        }
      }
    }

    // Also check user's past transactions for patterns
    const similarTransactions = await this.prisma.expense.findMany({
      where: {
        userId,
        categoryId: { not: null },
        OR: [
          { description: { contains: description.split(' ')[0] } },
          { merchant: merchant ? { contains: merchant.split(' ')[0] } : undefined },
        ],
      },
      include: { category: true },
      take: 10,
    });

    // Count category occurrences in similar transactions
    const categoryCount = new Map<string, { count: number; name: string }>();
    for (const tx of similarTransactions) {
      if (tx.categoryId && tx.category) {
        const current = categoryCount.get(tx.categoryId) || { count: 0, name: tx.category.name };
        current.count++;
        categoryCount.set(tx.categoryId, current);
      }
    }

    // Add suggestions from historical data
    for (const [categoryId, data] of categoryCount.entries()) {
      if (!suggestions.find(s => s.categoryId === categoryId)) {
        const confidence = Math.min(0.85, 0.5 + data.count * 0.1);
        suggestions.push({
          categoryId,
          categoryName: data.name,
          confidence,
          reason: `Based on ${data.count} similar past transaction${data.count > 1 ? 's' : ''}`,
        });
      }
    }

    // Sort by confidence and return top 3
    return suggestions
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 3);
  }

  /**
   * Auto-categorize multiple transactions
   */
  async autoCategorize(
    userId: string,
    transactionIds: string[],
  ): Promise<{ updated: number; results: { id: string; categoryId: string; categoryName: string }[] }> {
    const results: { id: string; categoryId: string; categoryName: string }[] = [];

    for (const txId of transactionIds) {
      const tx = await this.prisma.expense.findFirst({
        where: { id: txId, userId },
      });

      if (!tx) continue;

      const suggestions = await this.suggestCategory(
        userId,
        tx.description || '',
        tx.merchant || undefined,
        Number(tx.amount),
      );

      if (suggestions.length > 0 && suggestions[0].confidence >= 0.7) {
        await this.prisma.expense.update({
          where: { id: txId },
          data: { categoryId: suggestions[0].categoryId },
        });

        results.push({
          id: txId,
          categoryId: suggestions[0].categoryId,
          categoryName: suggestions[0].categoryName,
        });
      }
    }

    return { updated: results.length, results };
  }

  /**
   * Detect anomalies in transactions
   */
  async detectAnomalies(userId: string): Promise<TransactionInsight> {
    const expenses = await this.prisma.expense.findMany({
      where: { userId },
      include: { category: true },
      orderBy: { date: 'desc' },
      take: 100,
    });

    const anomalies: AnomalyResult[] = [];
    const uncategorized: {
      transactionId: string;
      description: string;
      amount: number;
      currentCategory: string | null;
      suggestedCategory: CategorySuggestion;
    }[] = [];

    // Calculate statistics
    const amounts = expenses.map(e => Math.abs(Number(e.amount)));
    const totalSpent = amounts.reduce((a, b) => a + b, 0);
    const avgAmount = totalSpent / amounts.length || 0;
    const stdDev = Math.sqrt(
      amounts.reduce((sq, n) => sq + Math.pow(n - avgAmount, 2), 0) / amounts.length
    ) || 1;

    // Get this month's transactions
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const transactionsThisMonth = expenses.filter(e => new Date(e.date) >= startOfMonth).length;

    // Find largest transaction
    const largestTransaction = Math.max(...amounts, 0);

    // Track recurring patterns (same merchant/description multiple times)
    const merchantCount = new Map<string, number>();

    // Check for duplicates and anomalies
    for (let i = 0; i < expenses.length; i++) {
      const tx = expenses[i];
      const amount = Math.abs(Number(tx.amount));
      const txDate = new Date(tx.date);
      const dayOfWeek = txDate.getDay();
      const merchantKey = (tx.merchant || tx.description || '').toLowerCase();

      // Track merchant frequency
      merchantCount.set(merchantKey, (merchantCount.get(merchantKey) || 0) + 1);

      // Check for potential duplicates (same amount and similar date)
      for (let j = i + 1; j < expenses.length; j++) {
        const other = expenses[j];
        const otherAmount = Math.abs(Number(other.amount));
        const daysDiff = Math.abs(
          (txDate.getTime() - new Date(other.date).getTime()) / (1000 * 60 * 60 * 24)
        );

        if (
          amount === otherAmount &&
          daysDiff <= 1 &&
          (tx.description === other.description || tx.merchant === other.merchant)
        ) {
          // Avoid adding duplicate anomalies
          if (!anomalies.find(a => a.id === tx.id && a.type === 'duplicate')) {
            anomalies.push({
              id: tx.id,
              type: 'duplicate',
              severity: 'high',
              message: `Possible duplicate transaction`,
              description: tx.description || tx.merchant || 'Unknown',
              amount,
              relatedTransactionId: other.id,
            });
          }
          break;
        }
      }

      // Check for large transactions (top 10% or > 2x average)
      if (amount > avgAmount * 2 && amount > 1000) {
        if (!anomalies.find(a => a.id === tx.id)) {
          anomalies.push({
            id: tx.id,
            type: 'large_transaction',
            severity: amount > avgAmount * 3 ? 'high' : 'medium',
            message: `Large transaction: ${amount.toFixed(0)} (${(amount / avgAmount).toFixed(1)}x your average)`,
            description: tx.description || tx.merchant || 'Unknown',
            amount,
          });
        }
      }

      // Weekend spending pattern (Friday-Sunday)
      if ((dayOfWeek === 0 || dayOfWeek === 5 || dayOfWeek === 6) && amount > avgAmount * 1.5) {
        if (!anomalies.find(a => a.id === tx.id)) {
          anomalies.push({
            id: tx.id,
            type: 'weekend_spending',
            severity: 'low',
            message: `Higher weekend spending detected`,
            description: tx.description || tx.merchant || 'Unknown',
            amount,
          });
        }
      }

      // Suggest categories for uncategorized transactions OR transactions with generic category
      const needsCategorization = !tx.categoryId ||
        tx.category?.name?.toLowerCase() === 'other' ||
        tx.category?.name?.toLowerCase() === 'uncategorized';

      if (needsCategorization && (tx.description || tx.merchant)) {
        const suggestions = await this.suggestCategory(
          userId,
          tx.description || '',
          tx.merchant || undefined,
        );

        if (suggestions.length > 0) {
          uncategorized.push({
            transactionId: tx.id,
            description: tx.description || tx.merchant || 'Unknown',
            amount: Number(tx.amount),
            currentCategory: tx.category?.name || null,
            suggestedCategory: suggestions[0],
          });
        }
      }
    }

    // Add recurring transaction insights
    for (const [merchant, count] of merchantCount.entries()) {
      if (count >= 3 && merchant.length > 2) {
        const matchingTx = expenses.find(e =>
          (e.merchant || e.description || '').toLowerCase() === merchant
        );
        if (matchingTx && !anomalies.find(a => a.type === 'recurring' && a.description?.toLowerCase() === merchant)) {
          anomalies.push({
            id: matchingTx.id,
            type: 'recurring',
            severity: 'low',
            message: `Recurring: ${count} transactions from "${merchant.slice(0, 30)}"`,
            description: merchant,
          });
        }
      }
    }

    // Sort anomalies by severity
    const severityOrder = { high: 0, medium: 1, low: 2 };
    anomalies.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

    return {
      totalAnalyzed: expenses.length,
      anomalies: anomalies.slice(0, 10),
      suggestions: uncategorized.slice(0, 10),
      stats: {
        totalSpent,
        avgTransaction: avgAmount,
        largestTransaction,
        transactionsThisMonth,
      },
    };
  }

  /**
   * Get AI insights summary for transactions
   */
  async getInsightsSummary(userId: string): Promise<{
    spendingPattern: string;
    topCategory: string;
    unusualActivity: boolean;
    savingTip: string;
    duplicatesFound: number;
    stats: {
      totalSpent: number;
      avgTransaction: number;
      transactionsThisMonth: number;
      uncategorizedCount: number;
    };
    weeklyTrend: 'increasing' | 'decreasing' | 'stable';
  }> {
    const insights = await this.detectAnomalies(userId);

    // Get all expenses for deeper analysis
    const expenses = await this.prisma.expense.findMany({
      where: { userId },
      include: { category: true },
      orderBy: { date: 'desc' },
    });

    // Category breakdown
    const categoryBreakdown = await this.prisma.expense.groupBy({
      by: ['categoryId'],
      where: { userId },
      _sum: { amount: true },
      _count: true,
    });

    // Get category names
    const categories = await this.prisma.category.findMany({
      where: { userId },
    });
    const categoryMap = new Map(categories.map(c => [c.id, c.name]));

    // Find top spending category
    let topCategory = 'No transactions yet';
    let maxSpend = 0;
    for (const cat of categoryBreakdown) {
      const spend = Math.abs(Number(cat._sum.amount) || 0);
      if (spend > maxSpend) {
        maxSpend = spend;
        topCategory = cat.categoryId ? (categoryMap.get(cat.categoryId) || 'Other') : 'Uncategorized';
      }
    }

    // Count uncategorized
    const uncategorizedCount = expenses.filter(e => !e.categoryId).length;

    // Calculate weekly trend
    const now = new Date();
    const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    const thisWeekSpend = expenses
      .filter(e => new Date(e.date) >= oneWeekAgo)
      .reduce((sum, e) => sum + Math.abs(Number(e.amount)), 0);

    const lastWeekSpend = expenses
      .filter(e => new Date(e.date) >= twoWeeksAgo && new Date(e.date) < oneWeekAgo)
      .reduce((sum, e) => sum + Math.abs(Number(e.amount)), 0);

    let weeklyTrend: 'increasing' | 'decreasing' | 'stable' = 'stable';
    if (lastWeekSpend > 0) {
      const change = (thisWeekSpend - lastWeekSpend) / lastWeekSpend;
      if (change > 0.15) weeklyTrend = 'increasing';
      else if (change < -0.15) weeklyTrend = 'decreasing';
    }

    const duplicates = insights.anomalies.filter(a => a.type === 'duplicate').length;
    const largeTransactions = insights.anomalies.filter(a => a.type === 'large_transaction').length;
    const recurringCount = insights.anomalies.filter(a => a.type === 'recurring').length;

    // Generate spending pattern description
    let spendingPattern = 'Start adding transactions to see AI insights.';
    if (expenses.length > 0) {
      if (weeklyTrend === 'increasing') {
        spendingPattern = `Spending is up this week. You've spent ${thisWeekSpend.toFixed(0)} in the last 7 days.`;
      } else if (weeklyTrend === 'decreasing') {
        spendingPattern = `Great job! Your spending decreased compared to last week.`;
      } else if (largeTransactions > 0) {
        spendingPattern = `${largeTransactions} large transaction${largeTransactions > 1 ? 's' : ''} detected recently.`;
      } else if (recurringCount > 0) {
        spendingPattern = `${recurringCount} recurring payment pattern${recurringCount > 1 ? 's' : ''} identified.`;
      } else if (uncategorizedCount > 0) {
        spendingPattern = `${uncategorizedCount} transaction${uncategorizedCount > 1 ? 's need' : ' needs'} categorization.`;
      } else {
        spendingPattern = 'Your spending patterns look normal.';
      }
    }

    // Generate saving tip based on top category and patterns
    const savingTips: Record<string, string[]> = {
      'Food & Dining': [
        'Try meal prepping on weekends to reduce dining out costs.',
        'Use food delivery apps during their discount hours.',
        'Consider cooking at home 2 more days per week.',
      ],
      'Entertainment': [
        'Review subscriptions - cancel unused streaming services.',
        'Look for free entertainment options in your area.',
        'Share streaming accounts with family to split costs.',
      ],
      'Shopping': [
        'Try the 24-hour rule before non-essential purchases.',
        'Make a shopping list and stick to it.',
        'Compare prices across multiple stores before buying.',
      ],
      'Transportation': [
        'Consider carpooling or public transit once a week.',
        'Combine errands to reduce fuel costs.',
        'Walk or bike for short distances.',
      ],
      'Groceries': [
        'Plan meals for the week to avoid food waste.',
        'Buy in bulk for frequently used items.',
        'Check for store loyalty programs and discounts.',
      ],
      default: [
        'Set up automatic transfers to a savings account.',
        'Track daily expenses to identify spending patterns.',
        'Create a monthly budget and review it weekly.',
      ],
    };

    const tips = savingTips[topCategory] || savingTips.default;
    const savingTip = tips[Math.floor(Math.random() * tips.length)];

    return {
      spendingPattern,
      topCategory,
      unusualActivity: duplicates > 0 || largeTransactions > 0,
      savingTip,
      duplicatesFound: duplicates,
      stats: {
        totalSpent: insights.stats.totalSpent,
        avgTransaction: insights.stats.avgTransaction,
        transactionsThisMonth: insights.stats.transactionsThisMonth,
        uncategorizedCount,
      },
      weeklyTrend,
    };
  }
}
