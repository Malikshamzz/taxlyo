import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  loadFullProfile: vi.fn(),
  saveModule: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('@/services/supabase/server', () => ({ createClient: mocks.createClient }));
vi.mock('@/services/profile/profile.service', () => ({
  loadFullProfile: mocks.loadFullProfile,
  saveModule: mocks.saveModule,
}));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));

import { getIncomeEntries } from '@/features/income/server/queries';
import {
  addIncomeEntry,
  deleteIncomeEntry,
  updateIncomeEntry,
} from '@/features/income/server/mutations';

const userId = '86000000-0000-4000-8000-000000000101';

function makeForm(values: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  return form;
}

function source(id: string, taxYearEarned: number) {
  return {
    id,
    businessProfileId: null,
    incomeType: 'w2' as const,
    payerName: 'Example employer',
    amountCents: 10_000,
    federalTaxWithheldCents: 1_000,
    stateTaxWithheldCents: 500,
    currency: 'USD' as const,
    stateCode: 'CA',
    locality: null,
    isRecurring: false,
    recurringFrequency: null,
    taxYearEarned,
    description: null,
    dataSource: 'user_entered' as const,
    confidenceScore: 1,
    sortOrder: 0,
    metadata: { source: 'income_workspace' },
  };
}

describe('income source tax-year scope', () => {
  let supabase: { auth: { getUser: ReturnType<typeof vi.fn> } };

  beforeEach(() => {
    vi.clearAllMocks();
    supabase = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } } }) } };
    mocks.createClient.mockResolvedValue(supabase);
    mocks.loadFullProfile.mockResolvedValue({ income: { sources: [] } });
    mocks.saveModule.mockResolvedValue(undefined);
  });

  it.each([2024, 2025, 2026] as const)('loads only the selected %s profile', async (taxYear) => {
    const entries = [source(`income-${taxYear}`, taxYear)];
    mocks.loadFullProfile.mockResolvedValueOnce({ income: { sources: entries } });

    await expect(getIncomeEntries(taxYear)).resolves.toEqual(entries);
    expect(mocks.loadFullProfile).toHaveBeenCalledWith(supabase, userId, taxYear);
  });

  it('writes a new source to the selected profile and stamps the same earnings year', async () => {
    await addIncomeEntry(makeForm({
      tax_year: '2024',
      income_type: 'w2',
      payer_name: 'Example employer',
      amount: '100.00',
      federal_withheld: '10.00',
      state_withheld: '5.00',
      state_code: 'ca',
      description: '',
    }));

    expect(mocks.loadFullProfile).toHaveBeenCalledWith(supabase, userId, 2024);
    expect(mocks.saveModule).toHaveBeenCalledWith(supabase, userId, 2024, 'income', {
      sources: [expect.objectContaining({ taxYearEarned: 2024, amountCents: 10_000, federalTaxWithheldCents: 1_000 })],
    });
  });

  it('updates and deletes only within the selected tax-year profile', async () => {
    const current = source('income-2025', 2025);
    mocks.loadFullProfile.mockResolvedValue({ income: { sources: [current] } });
    await updateIncomeEntry(makeForm({
      tax_year: '2025', id: current.id, income_type: 'w2', payer_name: 'New employer',
      amount: '125.50', federal_withheld: '12.00', state_withheld: '6.00', state_code: 'CA', description: '',
    }));
    expect(mocks.saveModule).toHaveBeenLastCalledWith(supabase, userId, 2025, 'income', {
      sources: [expect.objectContaining({ id: current.id, taxYearEarned: 2025, amountCents: 12_550 })],
    });

    await deleteIncomeEntry(makeForm({ tax_year: '2025', id: current.id }));
    expect(mocks.loadFullProfile).toHaveBeenLastCalledWith(supabase, userId, 2025);
    expect(mocks.saveModule).toHaveBeenLastCalledWith(supabase, userId, 2025, 'income', { sources: [] });
  });

  it('rejects unsupported years before loading or mutating a profile', async () => {
    await expect(addIncomeEntry(makeForm({
      tax_year: '2023', income_type: 'w2', payer_name: 'Example', amount: '1',
      federal_withheld: '0', state_withheld: '0', state_code: 'CA',
    }))).rejects.toThrow('Select a supported tax year');
    expect(mocks.loadFullProfile).not.toHaveBeenCalled();
    expect(mocks.saveModule).not.toHaveBeenCalled();
  });
});
