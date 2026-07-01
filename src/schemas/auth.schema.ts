import { z } from 'zod';

const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(
    passwordRegex,
    'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'
  );

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, 'Enter a phone number in international format, for example +14155552671');

export const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'), // Login only needs to check it's not empty to prevent lockout from regex changes
});

export const registerSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  full_name: z.string().min(2, 'Name must be at least 2 characters').max(100, 'Name is too long'),
  password: passwordSchema,
  confirm_password: z.string(),
}).refine((data) => data.password === data.confirm_password, {
  message: 'Passwords do not match',
  path: ['confirm_password'],
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

export const phoneRecoveryRequestSchema = z.object({
  phone: phoneSchema,
});

export const phoneRecoveryVerifySchema = z.object({
  phone: phoneSchema,
  token: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export const emailRecoveryVerifySchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  token: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export const resetPasswordSchema = z.object({
  password: passwordSchema,
  confirm_password: z.string(),
}).refine((data) => data.password === data.confirm_password, {
  message: 'Passwords do not match',
  path: ['confirm_password'],
});

export const onboardingSchema = z.object({
  business_type: z.enum(['freelance', 'sole_proprietorship', 'llc', 'corporation']),
  industry: z.string().min(2, 'Please specify your industry'),
  estimated_annual_revenue: z.coerce.number().positive('Must be a positive number').optional(),
  tax_id: z.string().optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type PhoneRecoveryRequestInput = z.infer<typeof phoneRecoveryRequestSchema>;
export type PhoneRecoveryVerifyInput = z.infer<typeof phoneRecoveryVerifySchema>;
export type EmailRecoveryVerifyInput = z.infer<typeof emailRecoveryVerifySchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type OnboardingInput = z.infer<typeof onboardingSchema>;
