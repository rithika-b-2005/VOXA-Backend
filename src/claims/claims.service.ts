import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ClaimsService {
  constructor(private prisma: PrismaService) {}

  async create(userId: string, data: { title: string; description?: string; totalAmount: number }) {
    return this.prisma.claim.create({
      data: { ...data, userId, status: 'DRAFT' },
      include: { expenses: true },
    });
  }

  async findAll(userId: string) {
    return this.prisma.claim.findMany({
      where: { userId },
      include: { expenses: true, _count: { select: { expenses: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, userId: string) {
    const claim = await this.prisma.claim.findFirst({
      where: { id, userId },
      include: { expenses: true },
    });
    if (!claim) throw new NotFoundException('Claim not found');
    return claim;
  }

  async update(id: string, userId: string, data: any) {
    await this.findOne(id, userId);
    return this.prisma.claim.update({
      where: { id },
      data,
      include: { expenses: true },
    });
  }

  async submit(id: string, userId: string) {
    await this.findOne(id, userId);
    return this.prisma.claim.update({
      where: { id },
      data: { status: 'SUBMITTED', submittedAt: new Date() },
    });
  }

  async remove(id: string, userId: string) {
    await this.findOne(id, userId);
    return this.prisma.claim.delete({ where: { id } });
  }
}
