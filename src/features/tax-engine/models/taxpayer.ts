import { FilingStatus } from '../constants/federal-brackets';

export interface TaxpayerProps {
  id: string;
  email: string;
  fullName: string | null;
  state: string;
  businessType: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other';
  filingStatus: FilingStatus;
  onboardingStatus: 'pending' | 'in_progress' | 'completed';
}

export class Taxpayer {
  public readonly id: string;
  public readonly email: string;
  public readonly fullName: string | null;
  public readonly state: string;
  public readonly businessType: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other';
  public readonly filingStatus: FilingStatus;
  public readonly onboardingStatus: 'pending' | 'in_progress' | 'completed';

  constructor(props: TaxpayerProps) {
    this.id = props.id;
    this.email = props.email;
    this.fullName = props.fullName;
    this.state = props.state;
    this.businessType = props.businessType;
    this.filingStatus = props.filingStatus;
    this.onboardingStatus = props.onboardingStatus;
  }

  public getDisplayName(): string {
    return this.fullName || this.email;
  }

  public toJSON(): TaxpayerProps {
    return {
      id: this.id,
      email: this.email,
      fullName: this.fullName,
      state: this.state,
      businessType: this.businessType,
      filingStatus: this.filingStatus,
      onboardingStatus: this.onboardingStatus
    };
  }
}
