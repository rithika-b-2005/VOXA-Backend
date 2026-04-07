import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class VendorsService {
  constructor(private prisma: PrismaService) {}

  async create(data: { name: string; email?: string; phone?: string; address?: string }) {
    return this.prisma.vendor.create({ data });
  }

  async findAll() {
    return this.prisma.vendor.findMany({
      include: { _count: { select: { invoices: true, expenses: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string) {
    const vendor = await this.prisma.vendor.findUnique({
      where: { id },
      include: { invoices: true, contracts: true },
    });
    if (!vendor) throw new NotFoundException('Vendor not found');
    return vendor;
  }

  async update(id: string, data: any) {
    return this.prisma.vendor.update({ where: { id }, data });
  }

  async remove(id: string) {
    return this.prisma.vendor.delete({ where: { id } });
  }
}
