import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGoalDto, UpdateGoalDto, ContributeGoalDto } from './dto/goals.dto';

@Injectable()
export class GoalsService {
  constructor(private prisma: PrismaService) {}

  async findAll(userId: string) {
    return this.prisma.goal.findMany({
      where: { userId },
      include: {
        contributions: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, userId: string) {
    const goal = await this.prisma.goal.findFirst({
      where: { id, userId },
      include: {
        contributions: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!goal) {
      throw new NotFoundException('Goal not found');
    }

    return goal;
  }

  async create(userId: string, data: CreateGoalDto) {
    return this.prisma.goal.create({
      data: {
        ...data,
        userId,
        deadline: data.deadline ? new Date(data.deadline) : null,
      },
      include: {
        contributions: true,
      },
    });
  }

  async update(id: string, userId: string, data: UpdateGoalDto) {
    const goal = await this.findOne(id, userId);

    return this.prisma.goal.update({
      where: { id: goal.id },
      data: {
        ...data,
        deadline: data.deadline ? new Date(data.deadline) : undefined,
      },
      include: {
        contributions: true,
      },
    });
  }

  async delete(id: string, userId: string) {
    const goal = await this.findOne(id, userId);

    await this.prisma.goal.delete({
      where: { id: goal.id },
    });

    return { message: 'Goal deleted successfully' };
  }

  async contribute(id: string, userId: string, data: ContributeGoalDto) {
    const goal = await this.findOne(id, userId);

    // Create contribution
    await this.prisma.goalContribution.create({
      data: {
        goalId: goal.id,
        amount: data.amount,
        note: data.note,
      },
    });

    // Update goal's current amount
    const newAmount = Number(goal.currentAmount) + data.amount;
    const status = newAmount >= Number(goal.targetAmount) ? 'completed' : goal.status;

    return this.prisma.goal.update({
      where: { id: goal.id },
      data: {
        currentAmount: newAmount,
        status,
      },
      include: {
        contributions: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  }

  async markComplete(id: string, userId: string) {
    const goal = await this.findOne(id, userId);

    return this.prisma.goal.update({
      where: { id: goal.id },
      data: {
        status: 'completed',
        currentAmount: goal.targetAmount,
      },
      include: {
        contributions: true,
      },
    });
  }
}
