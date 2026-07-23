import { z } from 'zod';

export const settingsSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']),
  currency: z.enum(['USD', 'EUR', 'GBP', 'CAD']),
  preferred_state: z.string().length(2).or(z.null()).or(z.literal('')),
  notifications: z.object({
    email: z.boolean(),
    push: z.boolean(),
  }),
});

export type SettingsInput = z.infer<typeof settingsSchema>;

const filingStatusSchema = z.enum([
  'single',
  'married_jointly',
  'married_separately',
  'head_of_household',
  'qualifying_surviving_spouse',
]);

export const profileSettingsSchema = z.object({
  first_name: z.string().trim().min(1, 'First name is required').max(120),
  last_name: z.string().trim().min(1, 'Last name is required').max(120),
  phone: z.string().trim().max(20).optional().nullable(),
  email: z.string().email('Please enter a valid email address').optional().nullable(),
  avatar_url: z.union([z.literal(''), z.string().url('Avatar must be a valid URL')]).optional(),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'Use a two-letter country code'),
  timezone: z.string().trim().min(1).max(100),
  language: z.string().trim().regex(/^[a-z]{2}(-[A-Z]{2})?$/, 'Use a locale such as en or en-US'),
  state: z.union([z.literal(''), z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/)]),
  tax_residency: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'Use a two-letter country code'),
  business_location: z.union([z.literal(''), z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/)]),
  business_type: z.enum(['sole_proprietorship', 'llc', 's_corp', 'c_corp', 'partnership', 'other']).nullable(),
  income_range: z.enum(['under_50k', '50k_100k', '100k_250k', '250k_500k', 'over_500k']).nullable(),
  filing_status: filingStatusSchema.nullable(),
});

export type ProfileSettingsInput = z.infer<typeof profileSettingsSchema>;
