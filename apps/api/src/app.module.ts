import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { User, UserSchema } from './user.schema';
import { HealthController } from './health.controller';
import { ProductController } from './products/product.controller';
import { ProductService } from './products/product.service';
import { Product, ProductSchema } from './products/product.schema';
import { PatientController } from './modules/patients/patient.controller';
import { PatientService } from './modules/patients/patient.service';
import { Patient, PatientSchema } from './modules/patients/patient.schema';
import { FinanceController } from './modules/finance/finance.controller';
import { FinanceService } from './modules/finance/finance.service';
import { FinanceTransaction, FinanceTransactionSchema } from './modules/finance/finance.schema';
import { DashboardController } from './modules/dashboard/dashboard.controller';
import { DashboardService } from './modules/dashboard/dashboard.service';
import { AssistantController } from './modules/assistant/assistant.controller';
import { AssistantService } from './modules/assistant/assistant.service';
import { OpenAiService } from './modules/assistant/openai.service';
import { SupplierController } from './modules/suppliers/supplier.controller';
import { SupplierService } from './modules/suppliers/supplier.service';
import { Supplier, SupplierSchema } from './modules/suppliers/supplier.schema';
import { DebtController } from './modules/debts/debt.controller';
import { DebtService } from './modules/debts/debt.service';
import { SupplierDebt, SupplierDebtSchema } from './modules/debts/debt.schema';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    JwtModule.registerAsync({
      global: true,
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_ACCESS_SECRET') || 'dev-access-secret',
        signOptions: { expiresIn: config.get<string>('JWT_ACCESS_EXPIRES_IN') || '15m' },
      }),
      inject: [ConfigService],
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('MONGODB_URI') || 'mongodb://localhost:27017/ktn-management',
      }),
      inject: [ConfigService],
    }),
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Product.name, schema: ProductSchema },
      { name: Patient.name, schema: PatientSchema },
      { name: FinanceTransaction.name, schema: FinanceTransactionSchema },
      { name: Supplier.name, schema: SupplierSchema },
      { name: SupplierDebt.name, schema: SupplierDebtSchema },
    ]),
  ],
  controllers: [
    HealthController,
    ProductController,
    PatientController,
    FinanceController,
    DashboardController,
    AuthController,
    AssistantController,
    SupplierController,
    DebtController,
  ],
  providers: [AuthService, AuthGuard, ProductService, PatientService, FinanceService, DashboardService, AssistantService, OpenAiService, SupplierService, DebtService],
})
export class AppModule {}
