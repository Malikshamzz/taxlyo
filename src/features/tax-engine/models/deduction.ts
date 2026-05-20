import { DeductionInput } from '../schemas/deduction-schema';

export class Deduction {
  public readonly id: string;
  public readonly category: 'business' | 'medical' | 'education' | 'charity' | 'home_office' | 'travel' | 'equipment' | 'other';
  public readonly amount: number;
  public readonly description: string;
  public readonly evidenceUrl: string | null;
  public readonly isAiGenerated: boolean;
  public readonly aiConfidence: number | null;
  public readonly createdAt: Date;

  constructor(props: DeductionInput) {
    this.id = props.id;
    this.category = props.category;
    this.amount = props.amount;
    this.description = props.description;
    this.evidenceUrl = props.evidenceUrl ?? null;
    this.isAiGenerated = props.isAiGenerated ?? false;
    this.aiConfidence = props.aiConfidence ?? null;
    this.createdAt = props.createdAt ? new Date(props.createdAt) : new Date();
  }

  public toJSON(): DeductionInput {
    return {
      id: this.id,
      category: this.category,
      amount: this.amount,
      description: this.description,
      evidenceUrl: this.evidenceUrl,
      isAiGenerated: this.isAiGenerated,
      aiConfidence: this.aiConfidence,
      createdAt: this.createdAt.toISOString()
    };
  }
}
