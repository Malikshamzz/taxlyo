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
