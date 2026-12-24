import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Product, ProductDocument } from '../../products/product.schema';
import { Patient, PatientDocument } from '../patients/patient.schema';
import { FinanceTransaction, FinanceTransactionDocument } from '../finance/finance.schema';
import { SupplierDebt, SupplierDebtDocument } from '../debts/debt.schema';

@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(Product.name) private readonly products: Model<ProductDocument>,
    @InjectModel(Patient.name) private readonly patients: Model<PatientDocument>,
    @InjectModel(FinanceTransaction.name) private readonly finance: Model<FinanceTransactionDocument>,
    @InjectModel(SupplierDebt.name) private readonly debts: Model<SupplierDebtDocument>,
  ) {}

  async getKpis() {
    const [totalProducts, totalPatients, txns, productDocs, debtDocs] = await Promise.all([
      this.products.countDocuments({ active: true }),
      this.patients.countDocuments({ status: true }),
      this.finance.find({ status: true }).lean(),
      this.products.find({ active: true }).lean(),
      this.debts.find({}).lean(),
    ]);
    const incomeAmount = txns.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const expenseAmount = txns.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
    const totalStockGrams = productDocs.reduce((s, p) => s + Number(p.stock), 0);
    const pendingDebts = debtDocs.filter((d) => Number(d.amount) - Number(d.paidAmount || 0) > 0);
    const pendingDebtAmount = pendingDebts.reduce((s, d) => s + (Number(d.amount) - Number(d.paidAmount || 0)), 0);
    const suppliersWithDebt = new Set(pendingDebts.map((d) => d.supplierId)).size;
    const bySupplier = new Map<string, { supplierId: string; supplierName: string; pendingAmount: number }>();
    for (const d of pendingDebts) {
      const pending = Number(d.amount) - Number(d.paidAmount || 0);
      const row = bySupplier.get(d.supplierId) || { supplierId: d.supplierId, supplierName: d.supplierName, pendingAmount: 0 };
      row.pendingAmount += pending;
      bySupplier.set(d.supplierId, row);
    }
    const debtsBySupplier = [...bySupplier.values()].sort((a, b) => b.pendingAmount - a.pendingAmount);
    return { totalProducts, totalPatients, totalTransactions: txns.length, incomeAmount, expenseAmount, totalStockGrams, pendingDebtAmount, suppliersWithDebt, debtsBySupplier };
  }

  /** Stock actual por producto (gramos) — reemplaza al viejo chart por categoría. */
  async getProductsChartData() {
    const docs = await this.products.find({ active: true }).sort({ stock: -1 }).lean();
    return { labels: docs.map((d) => d.name), data: docs.map((d) => Number(d.stock)) };
  }

  async getPatientsChartData() {
    const docs = await this.patients.find({ status: true }).lean();
    return { labels: this.lastMonths().labels, data: this.bucketByMonth(docs.map((d) => d.registrationDate)) };
  }

  async getFinanceChartData() {
    const docs = await this.finance.find({ status: true }).lean();
    const months = this.lastMonths();
    const income = months.keys.map(() => 0);
    const expense = months.keys.map(() => 0);
    for (const d of docs) {
      const i = months.keys.indexOf(this.monthKey(new Date(d.date)));
      if (i >= 0) {
        if (d.type === 'income') income[i] += Number(d.amount);
        else expense[i] += Number(d.amount);
      }
    }
    return { labels: months.labels, income, expense };
  }

  private monthKey(d: Date) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  private lastMonths(n = 6) {
    const keys: string[] = [];
    const labels: string[] = [];
    const now = new Date();
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      keys.push(this.monthKey(d));
      labels.push(d.toLocaleDateString('es-AR', { month: 'short', year: 'numeric' }));
    }
    return { keys, labels };
  }

  private bucketByMonth(dates: any[]) {
    const months = this.lastMonths();
    const data = months.keys.map(() => 0);
    for (const raw of dates) {
      const i = months.keys.indexOf(this.monthKey(new Date(raw)));
      if (i >= 0) data[i] += 1;
    }
    return data;
  }
}
