import { TaxSimulation } from './simulation';
import { IncomeSource } from './income';
import { Deduction } from './deduction';

export interface TaxProjectionProps {
  id: string;
  simulationId: string;
  targetYear: number;
  growthRate: number; // e.g. 0.05 for 5% growth
  adjustedIncomeSources?: IncomeSource[];
  adjustedDeductions?: Deduction[];
}

export class TaxProjection {
  public readonly id: string;
  public readonly simulationId: string;
  public readonly targetYear: number;
  public readonly growthRate: number;
  public readonly adjustedIncomeSources: IncomeSource[] | null;
  public readonly adjustedDeductions: Deduction[] | null;

  constructor(props: TaxProjectionProps) {
    this.id = props.id;
    this.simulationId = props.simulationId;
    this.targetYear = props.targetYear;
    this.growthRate = props.growthRate;
    this.adjustedIncomeSources = props.adjustedIncomeSources ?? null;
    this.adjustedDeductions = props.adjustedDeductions ?? null;
  }

  public getProjectedIncome(baseSimulation: TaxSimulation): number {
    if (this.adjustedIncomeSources) {
      return this.adjustedIncomeSources.reduce((sum, income) => sum + income.amount, 0);
    }
    const baseIncome = baseSimulation.getTotalGrossIncome();
    return baseIncome * (1 + this.growthRate);
  }

  public getProjectedDeductions(baseSimulation: TaxSimulation): number {
    if (this.adjustedDeductions) {
      return this.adjustedDeductions.reduce((sum, ded) => sum + ded.amount, 0);
    }
    const baseDeductions = baseSimulation.getTotalDeductionsClaimed();
    return baseDeductions * (1 + this.growthRate);
  }

  public toJSON() {
    return {
      id: this.id,
      simulationId: this.simulationId,
      targetYear: this.targetYear,
      growthRate: this.growthRate,
      adjustedIncomeSources: this.adjustedIncomeSources?.map(i => i.toJSON()) ?? null,
      adjustedDeductions: this.adjustedDeductions?.map(d => d.toJSON()) ?? null
    };
  }
}
