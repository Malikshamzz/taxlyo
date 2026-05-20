import { IncomeSourceInput } from '../schemas/income-schema';

export class IncomeSource {
  public readonly id: string;
  public readonly type: 'w2' | '1099_misc' | '1099_nec' | 'dividend' | 'interest' | 'capital_gains' | 'rental' | 'other';
  public readonly amount: number;
  public readonly description: string;
  public readonly metadata: Record<string, string | number | boolean | null>;
  public readonly createdAt: Date;

  constructor(props: IncomeSourceInput) {
    this.id = props.id;
    this.type = props.type;
    this.amount = props.amount;
    this.description = props.description;
    this.metadata = (props.metadata as Record<string, string | number | boolean | null>) ?? {};
    this.createdAt = props.createdAt ? new Date(props.createdAt) : new Date();
  }

  public toJSON(): IncomeSourceInput {
    return {
      id: this.id,
      type: this.type,
      amount: this.amount,
      description: this.description,
      metadata: this.metadata,
      createdAt: this.createdAt.toISOString()
    };
  }
}
