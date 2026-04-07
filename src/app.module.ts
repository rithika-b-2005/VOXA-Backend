import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ExpensesModule } from './expenses/expenses.module';
import { CategoriesModule } from './categories/categories.module';
import { ClaimsModule } from './claims/claims.module';
import { VendorsModule } from './vendors/vendors.module';
import { PaymentsModule } from './payments/payments.module';
import { UploadsModule } from './uploads/uploads.module';
import { StripeModule } from './stripe/stripe.module';
// import { RazorpayModule } from './razorpay/razorpay.module'; // Disabled - using Stripe

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'uploads'),
      serveRoot: '/api/uploads',
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    ExpensesModule,
    CategoriesModule,
    ClaimsModule,
    VendorsModule,
    PaymentsModule,
    UploadsModule,
    StripeModule,
    // RazorpayModule, // Disabled - using Stripe
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
