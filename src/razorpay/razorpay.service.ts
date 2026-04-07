import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import Razorpay from 'razorpay';
import * as crypto from 'crypto';

@Injectable()
export class RazorpayService {
  private razorpay: Razorpay;

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {
    const keyId = this.configService.get<string>('RAZORPAY_KEY_ID');
    const keySecret = this.configService.get<string>('RAZORPAY_KEY_SECRET');

    if (!keyId || !keySecret) {
      console.warn('Razorpay keys not configured - payments will not work');
    }

    this.razorpay = new Razorpay({
      key_id: keyId || '',
      key_secret: keySecret || '',
    });
  }

  async createOrder(
    userId: string,
    amount: number,
    plan: 'monthly' | 'yearly',
  ): Promise<{ orderId: string; amount: number; currency: string; keyId: string }> {
    const keyId = this.configService.get<string>('RAZORPAY_KEY_ID');
    const keySecret = this.configService.get<string>('RAZORPAY_KEY_SECRET');

    if (!keyId || !keySecret || keyId.includes('your_')) {
      throw new BadRequestException(
        'Razorpay is not configured. Please add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to .env file. ' +
        'Get your keys from https://dashboard.razorpay.com/app/keys'
      );
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    try {
      const order = await this.razorpay.orders.create({
        amount: amount * 100, // Razorpay expects amount in paise
        currency: 'INR',
        receipt: `premium_${plan}_${userId}_${Date.now()}`,
        notes: {
          userId,
          plan,
          userEmail: user.email,
        },
      });

      return {
        orderId: order.id,
        amount: amount,
        currency: 'INR',
        keyId: keyId,
      };
    } catch (error: any) {
      console.error('Razorpay createOrder error:', error);
      throw new BadRequestException(
        error.error?.description || 'Failed to create payment order'
      );
    }
  }

  async verifyPayment(
    userId: string,
    orderId: string,
    paymentId: string,
    signature: string,
    plan: 'monthly' | 'yearly',
  ): Promise<{ success: boolean; message: string }> {
    const keySecret = this.configService.get<string>('RAZORPAY_KEY_SECRET');

    if (!keySecret) {
      throw new BadRequestException('Razorpay secret not configured');
    }

    // Verify signature
    const body = orderId + '|' + paymentId;
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(body)
      .digest('hex');

    if (expectedSignature !== signature) {
      throw new BadRequestException('Invalid payment signature');
    }

    // Payment is verified, update user to premium
    try {
      const premiumDuration = plan === 'monthly' ? 30 : 365;
      const premiumExpiresAt = new Date();
      premiumExpiresAt.setDate(premiumExpiresAt.getDate() + premiumDuration);

      await this.prisma.user.update({
        where: { id: userId },
        data: {
          isPremium: true,
          premiumExpiresAt,
        } as any,
      });

      // Store payment record
      await this.prisma.payment.create({
        data: {
          amount: plan === 'monthly' ? 10 : 90,
          method: 'RAZORPAY',
          reference: paymentId,
          status: 'COMPLETED',
          paidAt: new Date(),
          userId,
        },
      });

      return {
        success: true,
        message: 'Payment verified successfully. Premium activated!',
      };
    } catch (error: any) {
      console.error('Error updating user premium status:', error);
      throw new BadRequestException('Payment verified but failed to activate premium');
    }
  }

  async handleWebhook(payload: any, signature: string): Promise<void> {
    const webhookSecret = this.configService.get<string>('RAZORPAY_WEBHOOK_SECRET');

    if (!webhookSecret) {
      console.warn('Razorpay webhook secret not configured');
      return;
    }

    // Verify webhook signature
    const expectedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(JSON.stringify(payload))
      .digest('hex');

    if (expectedSignature !== signature) {
      throw new BadRequestException('Invalid webhook signature');
    }

    const event = payload.event;

    if (event === 'payment.captured') {
      const payment = payload.payload.payment.entity;
      const { userId, plan } = payment.notes;

      if (userId && plan) {
        const premiumDuration = plan === 'monthly' ? 30 : 365;
        const premiumExpiresAt = new Date();
        premiumExpiresAt.setDate(premiumExpiresAt.getDate() + premiumDuration);

        await this.prisma.user.update({
          where: { id: userId },
          data: {
            isPremium: true,
            premiumExpiresAt,
          } as any,
        });
      }
    }
  }
}
