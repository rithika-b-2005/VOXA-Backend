import {
  Controller,
  Post,
  Body,
  Get,
  Delete,
  Param,
  UseGuards,
  Request,
  Headers,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { StripeService } from './stripe.service';

@Controller('stripe')
export class StripeController {
  constructor(private readonly stripeService: StripeService) {}

  @Post('create-payment-intent')
  @UseGuards(AuthGuard('jwt'))
  async createPaymentIntent(
    @Request() req: any,
    @Body() body: { amount: number; currency?: string; metadata?: Record<string, string> },
  ) {
    const { amount, currency = 'usd', metadata = {} } = body;
    return this.stripeService.createPaymentIntent(req.user.id, amount, currency, metadata);
  }

  @Post('confirm-payment')
  @UseGuards(AuthGuard('jwt'))
  async confirmPayment(@Body() body: { paymentIntentId: string }) {
    return this.stripeService.confirmPayment(body.paymentIntentId);
  }

  @Post('create-subscription')
  @UseGuards(AuthGuard('jwt'))
  async createSubscription(@Request() req: any, @Body() body: { priceId: string }) {
    return this.stripeService.createSubscription(req.user.id, body.priceId);
  }

  @Post('cancel-subscription')
  @UseGuards(AuthGuard('jwt'))
  async cancelSubscription(@Body() body: { subscriptionId: string }) {
    return this.stripeService.cancelSubscription(body.subscriptionId);
  }

  @Get('payment-methods')
  @UseGuards(AuthGuard('jwt'))
  async getPaymentMethods(@Request() req: any) {
    return this.stripeService.getPaymentMethods(req.user.id);
  }

  @Delete('payment-methods/:id')
  @UseGuards(AuthGuard('jwt'))
  async detachPaymentMethod(@Param('id') id: string) {
    await this.stripeService.detachPaymentMethod(id);
    return { success: true };
  }

  @Post('webhook')
  async handleWebhook(
    @Req() req: RawBodyRequest<any>,
    @Headers('stripe-signature') signature: string,
  ) {
    const rawBody = req.rawBody;
    if (!rawBody) {
      throw new Error('Raw body is required for webhook verification');
    }
    await this.stripeService.handleWebhook(rawBody, signature);
    return { received: true };
  }
}
