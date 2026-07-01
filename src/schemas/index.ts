export { loginSchema, registerSchema, forgotPasswordSchema } from './auth.schema';
export type { LoginInput, RegisterInput, ForgotPasswordInput } from './auth.schema';

export { taxReturnSchema, taxReturnUpdateSchema } from './tax-return.schema';
export type { TaxReturnInput, TaxReturnUpdateInput } from './tax-return.schema';

export * from './profile.schemas';
