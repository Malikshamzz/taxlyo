import { z } from 'zod';
import {
  businessEntityProfileSchema,
  deductionRecordSchema,
  incomeRecordSchema,
  residencyPeriodSchema,
  stateCodeSchema,
  taxYearSchema,
} from '@/shared/schemas/domain';
import {
  dependentProfileSchema,
  retirementAccountProfileSchema,
  taxProfileEntitySchema,
} from '@/entities/tax-profile/schema';

export const taxProfileListQuerySchema = z.object({
  taxYear: taxYearSchema.optional(),
  organizationId: z.string().uuid().optional(),
  status: z.enum(['draft', 'active', 'archived', 'locked']).optional(),
});

export const createTaxProfileRequestSchema = taxProfileEntitySchema
  .pick({
    taxYear: true,
    filingStatus: true,
    primaryStateCode: true,
    residencies: true,
    incomeRecords: true,
    deductionRecords: true,
    businesses: true,
    retirementAccounts: true,
    dependents: true,
  })
  .extend({
    organizationId: z.string().uuid().optional(),
  });

export const updateTaxProfileRequestSchema = createTaxProfileRequestSchema.partial();

export const createBusinessEntityRequestSchema = businessEntityProfileSchema.extend({
  organizationId: z.string().uuid().optional(),
});

export const createResidencyRequestSchema = residencyPeriodSchema.extend({
  taxProfileId: z.string().uuid(),
});

export const createIncomeRecordRequestSchema = incomeRecordSchema.extend({
  taxProfileId: z.string().uuid(),
  businessEntityId: z.string().uuid().optional(),
});

export const createDeductionRecordRequestSchema = deductionRecordSchema.extend({
  taxProfileId: z.string().uuid(),
  businessEntityId: z.string().uuid().optional(),
});

export const createRetirementAccountRequestSchema = retirementAccountProfileSchema.extend({
  taxProfileId: z.string().uuid(),
  businessEntityId: z.string().uuid().optional(),
});

export const createQuarterlyPaymentRequestSchema = z.object({
  taxProfileId: z.string().uuid(),
  jurisdictionLevel: z.enum(['federal', 'state', 'local']),
  stateCode: stateCodeSchema.optional(),
  locality: z.string().trim().min(1).max(120).optional(),
  quarter: z.number().int().min(1).max(4),
  dueDate: z.string().date(),
  paidDate: z.string().date().optional(),
  amountCents: z.number().int().nonnegative(),
  currency: z.literal('USD').default('USD'),
  status: z.enum(['planned', 'paid', 'missed', 'canceled']).default('planned'),
});

export const createSimulationScenarioRequestSchema = z.object({
  taxProfileId: z.string().uuid(),
  name: z.string().trim().min(1).max(140),
  scenarioType: z.enum([
    'baseline',
    'forecast',
    'relocation',
    'entity_comparison',
    'deduction_optimization',
    'retirement',
    'quarterly',
    'business_structure',
    'custom',
  ]),
  inputSnapshot: z.record(z.string(), z.unknown()).default({}),
});

export const calculationRunResponseSchema = z.object({
  id: z.string().uuid(),
  taxProfileId: z.string().uuid(),
  simulationScenarioId: z.string().uuid().nullable(),
  taxYear: taxYearSchema,
  engineVersion: z.string(),
  ruleManifest: z.record(z.string(), z.unknown()),
  inputHash: z.string(),
  resultSnapshot: z.record(z.string(), z.unknown()),
  trace: z.record(z.string(), z.unknown()),
  warnings: z.array(z.string()),
  durationMs: z.number().int().nonnegative().nullable(),
  createdAt: z.string().datetime(),
});

export const aiRecommendationResponseSchema = z.object({
  id: z.string().uuid(),
  taxProfileId: z.string().uuid(),
  recommendationType: z.enum(['deduction', 'optimization', 'audit_risk', 'quarterly', 'state', 'business', 'retirement']),
  severity: z.enum(['info', 'opportunity', 'warning', 'critical']),
  status: z.enum(['open', 'accepted', 'dismissed', 'applied', 'expired']),
  confidence: z.number().min(0).max(1).nullable(),
  title: z.string(),
  rationale: z.string(),
  evidence: z.record(z.string(), z.unknown()),
  actionPayload: z.record(z.string(), z.unknown()),
  createdAt: z.string().datetime(),
});

export const taxProfileResponseSchema = taxProfileEntitySchema.extend({
  organizationId: z.string().uuid().nullable(),
  quarterlyPayments: z.array(createQuarterlyPaymentRequestSchema),
  calculationRuns: z.array(calculationRunResponseSchema),
  recommendations: z.array(aiRecommendationResponseSchema),
  dependentProfiles: z.array(dependentProfileSchema).optional(),
});

export type CreateTaxProfileRequest = z.infer<typeof createTaxProfileRequestSchema>;
export type UpdateTaxProfileRequest = z.infer<typeof updateTaxProfileRequestSchema>;
export type CreateIncomeRecordRequest = z.infer<typeof createIncomeRecordRequestSchema>;
export type CreateDeductionRecordRequest = z.infer<typeof createDeductionRecordRequestSchema>;
export type CreateQuarterlyPaymentRequest = z.infer<typeof createQuarterlyPaymentRequestSchema>;
export type TaxProfileResponse = z.infer<typeof taxProfileResponseSchema>;
