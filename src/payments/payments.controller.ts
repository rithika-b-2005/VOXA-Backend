import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, Request } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PaymentsService } from './payments.service';

@Controller('payments')
@UseGuards(AuthGuard('jwt'))
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post()
  create(@Request() req, @Body() data: { amount: number; method: string; vendorId?: string; invoiceId?: string }) {
    return this.paymentsService.create(req.user.id, data);
  }

  @Get()
  findAll(@Request() req) {
    return this.paymentsService.findAll(req.user.id);
  }

  @Get('stats')
  getStats(@Request() req) {
    return this.paymentsService.getStats(req.user.id);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Request() req) {
    return this.paymentsService.findOne(id, req.user.id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Request() req, @Body() data: any) {
    return this.paymentsService.update(id, req.user.id, data);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Request() req) {
    return this.paymentsService.remove(id, req.user.id);
  }
}
