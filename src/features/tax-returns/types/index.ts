import type { Database } from '@/types/database';

export type TaxReturn = Database['public']['Tables']['tax_returns']['Row'];
export type TaxReturnInsert = Database['public']['Tables']['tax_returns']['Insert'];
export type TaxReturnUpdate = Database['public']['Tables']['tax_returns']['Update'];
export type TaxReturnFilingStatus = TaxReturn['filing_status'];
