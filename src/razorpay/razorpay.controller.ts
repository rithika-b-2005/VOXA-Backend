import {
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
  Headers,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RazorpayService } from './razorpay.service';

@Controller('razorpay')
export class RazorpayController {
  constructor(private readonly razorpayService: RazorpayService) {}

  @Post('create-order')
  @UseGuards(AuthGuard('jwt'))
  async createOrder(
    @Request() req: any,
    @Body() body: { amount: number; plan: 'monthly' | 'yearly' },
  ) {
    return this.razorpayService.createOrder(req.user.id, body.amount, body.plan);
  }

  @Post('verify-payment')
  @UseGuards(AuthGuard('jwt'))
  async verifyPayment(
    @Request() req: any,
    @Body() body: {
      orderId: string;
      paymentId: string;
      signature: string;
      plan: 'monthly' | 'yearly';
    },
  ) {
    return this.razorpayService.verifyPayment(
      req.user.id,
      body.orderId,
      body.paymentId,
      body.signature,
      body.plan,
    );
  }

  @Post('webhook')
  async handleWebhook(
    @Body() payload: any,
    @Headers('x-razorpay-signature') signature: string,
  ) {
    await this.razorpayService.handleWebhook(payload, signature);
    return { status: 'ok' };
  }
}
