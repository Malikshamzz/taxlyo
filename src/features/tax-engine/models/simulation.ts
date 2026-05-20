import { SimulationInput } from '../schemas/simulation-schema';
import { IncomeSource } from './income';
import { Deduction } from './deduction';
import { FilingStatus } from '../constants/federal-brackets';

export class TaxSimulation {
  public readonly id: string;
  public readonly name: string;
  public readonly taxYear: number;
  public readonly filingStatus: FilingStatus;
  public readonly businessType: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other';
  public readonly state: string;
  public readonly incomeSources: IncomeSource[];
  public readonly deductions: Deduction[];
  public readonly isPrimary: boolean;
  public readonly growthRate: number;

  constructor(props: SimulationInput) {
    this.id = props.id;
    this.name = props.name;
    this.taxYear = props.taxYear;
    this.filingStatus = props.filingStatus as FilingStatus;
    this.businessType = props.businessType as any;
    this.state = props.state;
    this.incomeSources = props.incomeSources.map(i => new IncomeSource(i));
    this.deductions = props.deductions.map(d => new Deduction(d));
    this.isPrimary = props.isPrimary ?? false;
    this.growthRate = props.growthRate ?? 0;
  }

  public getTotalGrossIncome(): number {
    return this.incomeSources.reduce((sum, income) => sum + income.amount, 0);
  }

  public getTotalDeductionsClaimed(): number {
    return this.deductions.reduce((sum, deduction) => sum + deduction.amount, 0);
  }

  public getIncomeBySourceType(type: string): number {
    return this.incomeSources
      .filter(income => income.type === type)
      .reduce((sum, income) => sum + income.amount, 0);
  }

  public getDeductionsByCategory(category: string): number {
    return this.deductions
      .filter(ded => ded.category === category)
      .reduce((sum, ded) => sum + ded.amount, 0);
  }

  public toJSON(): SimulationInput {
    return {
      id: this.id,
      name: this.name,
      taxYear: this.taxYear,
      filingStatus: this.filingStatus,
      businessType: this.businessType,
      state: this.state,
      incomeSources: this.incomeSources.map(i => i.toJSON()),
      deductions: this.deductions.map(d => d.toJSON()),
      isPrimary: this.isPrimary,
      growthRate: this.growthRate
    };
  }
}
