import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import Stripe from 'stripe';

@Injectable()
export class StripeService {
  private stripe: Stripe;

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {
    const secretKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    if (!secretKey || secretKey.includes('your_stripe')) {
      console.warn('STRIPE_SECRET_KEY not configured - Stripe payments disabled (using Razorpay instead)');
      // Use a dummy key to prevent initialization error - Stripe won't actually work
      this.stripe = new Stripe('sk_test_dummy_key_stripe_disabled', {
        apiVersion: '2025-11-17.clover',
      });
    } else {
      this.stripe = new Stripe(secretKey, {
        apiVersion: '2025-11-17.clover',
      });
    }
  }

  async createCustomer(userId: string, email: string): Promise<Stripe.Customer> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } }) as any;

    if (user?.stripeCustomerId) {
      const customer = await this.stripe.customers.retrieve(user.stripeCustomerId);
      if (!customer.deleted) {
        return customer as Stripe.Customer;
      }
    }

    const customer = await this.stripe.customers.create({
      email,
      metadata: { userId },
    });

    await this.prisma.user.update({
      where: { id: userId },
      data: { stripeCustomerId: customer.id } as any,
    });

    return customer;
  }

  async createPaymentIntent(
    userId: string,
    amount: number,
    currency: string = 'usd',
    metadata: Record<string, string> = {},
  ): Promise<{ clientSecret: string; paymentIntentId: string }> {
    // Check if Stripe is properly configured
    const secretKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    if (!secretKey || secretKey.includes('your_stripe_secret_key_here')) {
      throw new BadRequestException(
        'Stripe is not configured. Please add your STRIPE_SECRET_KEY to the .env file. ' +
        'Get your keys from https://dashboard.stripe.com/apikeys'
      );
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } }) as any;

    if (!user) {
      throw new BadRequestException('User not found');
    }

    try {
      let customerId = user.stripeCustomerId;
      if (!customerId) {
        const customer = await this.createCustomer(userId, user.email);
        customerId = customer.id;
      }

      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: Math.round(amount * 100), // Convert to cents/paise
        currency,
        customer: customerId,
        metadata: {
          userId,
          ...metadata,
        },
        automatic_payment_methods: {
          enabled: true,
        },
      });

      return {
        clientSecret: paymentIntent.client_secret!,
        paymentIntentId: paymentIntent.id,
      };
    } catch (error: any) {
      console.error('Stripe createPaymentIntent error:', error);
      throw new BadRequestException(
        error.message || 'Failed to create payment intent. Please check your Stripe configuration.'
      );
    }
  }

  async confirmPayment(paymentIntentId: string): Promise<Stripe.PaymentIntent> {
    const paymentIntent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
    return paymentIntent;
  }

  async createSubscription(
    userId: string,
    priceId: string,
  ): Promise<{ clientSecret: string; subscriptionId: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } }) as any;

    if (!user) {
      throw new BadRequestException('User not found');
    }

    let customerId = user.stripeCustomerId;
    if (!customerId) {
      const customer = await this.createCustomer(userId, user.email);
      customerId = customer.id;
    }

    const subscription = await this.stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: priceId }],
      payment_behavior: 'default_incomplete',
      payment_settings: { save_default_payment_method: 'on_subscription' },
      expand: ['latest_invoice.payment_intent'],
      metadata: { userId },
    });

    const invoice = subscription.latest_invoice as Stripe.Invoice;
    const paymentIntent = (invoice as any).payment_intent as Stripe.PaymentIntent;

    return {
      clientSecret: paymentIntent.client_secret!,
      subscriptionId: subscription.id,
    };
  }

  async cancelSubscription(subscriptionId: string): Promise<Stripe.Subscription> {
    return this.stripe.subscriptions.cancel(subscriptionId);
  }

  async handleWebhook(payload: Buffer, signature: string): Promise<void> {
    const webhookSecret = this.configService.get<string>('STRIPE_WEBHOOK_SECRET');

    if (!webhookSecret) {
      throw new BadRequestException('Webhook secret not configured');
    }

    let event: Stripe.Event;

    try {
      event = this.stripe.webhooks.constructEvent(payload, signature, webhookSecret);
    } catch (err: any) {
      throw new BadRequestException(`Webhook signature verification failed: ${err.message}`);
    }

    switch (event.type) {
      case 'payment_intent.succeeded':
        await this.handlePaymentIntentSucceeded(event.data.object as Stripe.PaymentIntent);
        break;

      case 'payment_intent.payment_failed':
        await this.handlePaymentIntentFailed(event.data.object as Stripe.PaymentIntent);
        break;

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        await this.handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
        break;

      case 'customer.subscription.deleted':
        await this.handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
        break;

      case 'invoice.paid':
        await this.handleInvoicePaid(event.data.object as Stripe.Invoice);
        break;

      default:
        console.log(`Unhandled event type: ${event.type}`);
    }
  }

  private async handlePaymentIntentSucceeded(paymentIntent: Stripe.PaymentIntent): Promise<void> {
    const { userId, paymentId } = paymentIntent.metadata;

    if (paymentId) {
      await this.prisma.payment.update({
        where: { id: paymentId },
        data: {
          status: 'COMPLETED',
          reference: paymentIntent.id,
          paidAt: new Date(),
        },
      });
    }

    console.log(`Payment succeeded for user ${userId}: ${paymentIntent.id}`);
  }

  private async handlePaymentIntentFailed(paymentIntent: Stripe.PaymentIntent): Promise<void> {
    const { userId, paymentId } = paymentIntent.metadata;

    if (paymentId) {
      await this.prisma.payment.update({
        where: { id: paymentId },
        data: {
          status: 'FAILED',
          reference: paymentIntent.id,
        },
      });
    }

    console.log(`Payment failed for user ${userId}: ${paymentIntent.id}`);
  }

  private async handleSubscriptionUpdated(subscription: Stripe.Subscription): Promise<void> {
    const userId = subscription.metadata.userId;

    if (!userId) return;

    // Cast to any to handle Stripe API version differences
    const sub = subscription as any;
    const currentPeriodStart = sub.current_period_start || sub.billing_cycle_anchor;
    const currentPeriodEnd = sub.current_period_end || (currentPeriodStart + 30 * 24 * 60 * 60);

    // Use raw query or any type to handle subscription table
    try {
      const existingSubscription = await (this.prisma as any).subscription?.findUnique({
        where: { stripeSubscriptionId: subscription.id },
      });

      if (existingSubscription) {
        await (this.prisma as any).subscription.update({
          where: { stripeSubscriptionId: subscription.id },
          data: {
            status: subscription.status,
            currentPeriodStart: new Date(currentPeriodStart * 1000),
            currentPeriodEnd: new Date(currentPeriodEnd * 1000),
            cancelAtPeriodEnd: sub.cancel_at_period_end || false,
          },
        });
      } else {
        await (this.prisma as any).subscription.create({
          data: {
            stripeSubscriptionId: subscription.id,
            stripePriceId: subscription.items.data[0].price.id,
            stripeCustomerId: subscription.customer as string,
            userId,
            status: subscription.status,
            currentPeriodStart: new Date(currentPeriodStart * 1000),
            currentPeriodEnd: new Date(currentPeriodEnd * 1000),
            cancelAtPeriodEnd: sub.cancel_at_period_end || false,
          },
        });
      }

      // Update user premium status
      const isPremium = subscription.status === 'active' || subscription.status === 'trialing';
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          isPremium,
          stripeSubscriptionId: subscription.id,
          premiumExpiresAt: new Date(currentPeriodEnd * 1000),
        } as any,
      });
    } catch (error) {
      console.error('Error handling subscription update:', error);
    }
  }

  private async handleSubscriptionDeleted(subscription: Stripe.Subscription): Promise<void> {
    const userId = subscription.metadata.userId;

    try {
      await (this.prisma as any).subscription?.updateMany({
        where: { stripeSubscriptionId: subscription.id },
        data: { status: 'canceled' },
      });

      if (userId) {
        await this.prisma.user.update({
          where: { id: userId },
          data: {
            isPremium: false,
            stripeSubscriptionId: null,
          } as any,
        });
      }
    } catch (error) {
      console.error('Error handling subscription deletion:', error);
    }
  }

  private async handleInvoicePaid(invoice: Stripe.Invoice): Promise<void> {
    const subscription = (invoice as any).subscription;
    if (!subscription) return;

    const sub = await this.stripe.subscriptions.retrieve(subscription as string);
    await this.handleSubscriptionUpdated(sub);
  }

  async getPaymentMethods(userId: string): Promise<Stripe.PaymentMethod[]> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } }) as any;

    if (!user?.stripeCustomerId) {
      return [];
    }

    const paymentMethods = await this.stripe.paymentMethods.list({
      customer: user.stripeCustomerId,
      type: 'card',
    });

    return paymentMethods.data;
  }

  async detachPaymentMethod(paymentMethodId: string): Promise<void> {
    await this.stripe.paymentMethods.detach(paymentMethodId);
  }
}
