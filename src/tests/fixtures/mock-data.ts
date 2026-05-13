import type { AuthUser, UserProfile } from '@/types/auth';
import type { TaxReturn, Document, Payment } from '@/types/database';

export const mockUser: AuthUser = {
  id: 'user-001',
  email: 'test@taxlayer.com',
  app_metadata: {},
  user_metadata: { full_name: 'Test User' },
  aud: 'authenticated',
  created_at: '2025-01-01T00:00:00Z',
} as AuthUser;

export const mockProfile: UserProfile = {
  id: 'user-001',
  email: 'test@taxlayer.com',
  full_name: 'Test User',
  avatar_url: null,
  role: 'user',
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-01T00:00:00Z',
};

export const mockTaxReturn: TaxReturn = {
  id: 'tr-001',
  user_id: 'user-001',
  tax_year: 2025,
  filing_status: 'single',
  status: 'draft',
  total_income: 75000,
  total_deductions: 12000,
  total_tax: 9500,
  refund_amount: 2300,
  created_at: '2025-03-01T00:00:00Z',
  updated_at: '2025-03-01T00:00:00Z',
};

export const mockDocument: Document = {
  id: 'doc-001',
  user_id: 'user-001',
  tax_return_id: 'tr-001',
  name: 'W2-2025.pdf',
  type: 'application/pdf',
  storage_path: 'documents/user-001/w2-2025.pdf',
  size_bytes: 102400,
  created_at: '2025-03-01T00:00:00Z',
};

export const mockPayment: Payment = {
  id: 'pay-001',
  user_id: 'user-001',
  amount: 4999,
  currency: 'USD',
  status: 'completed',
  provider: 'stripe',
  provider_id: 'pi_test123',
  created_at: '2025-03-15T00:00:00Z',
};
