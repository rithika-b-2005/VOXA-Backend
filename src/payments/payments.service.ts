import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PaymentsService {
  constructor(private prisma: PrismaService) {}

  async create(userId: string, data: { amount: number; method: string; vendorId?: string; invoiceId?: string }) {
    return this.prisma.payment.create({
      data: { ...data, userId, status: 'PENDING' },
      include: { vendor: true, invoice: true },
    });
  }

  async findAll(userId: string) {
    return this.prisma.payment.findMany({
      where: { userId },
      include: { vendor: true, invoice: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, userId: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id, userId },
      include: { vendor: true, invoice: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  async update(id: string, userId: string, data: any) {
    await this.findOne(id, userId);
    return this.prisma.payment.update({
      where: { id },
      data,
      include: { vendor: true, invoice: true },
    });
  }

  async remove(id: string, userId: string) {
    await this.findOne(id, userId);
    return this.prisma.payment.delete({ where: { id } });
  }

  async getStats(userId: string) {
    const [total, byStatus, byMethod] = await Promise.all([
      this.prisma.payment.aggregate({
        where: { userId },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.payment.groupBy({
        by: ['status'],
        where: { userId },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.payment.groupBy({
        by: ['method'],
        where: { userId },
        _sum: { amount: true },
        _count: true,
      }),
    ]);
    return { total, byStatus, byMethod };
  }
}
