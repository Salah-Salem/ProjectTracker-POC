import { z } from 'zod';

// data-model.md §5 "Sign in".email, "Sign in".password — schemas emit message keys (research R15).
export const signInSchema = z.object({
  email: z.string().trim().min(1, 'validation.required').pipe(z.email('validation.email')),
  password: z.string().min(1, 'validation.required'),
});
export type SignInValues = z.infer<typeof signInSchema>;

// data-model.md §5 "Register".firstName, "Register".lastName, "Register".email.
export const REGISTER_MAX = { name: 100, email: 256 } as const;
const email = z.string().trim().min(1, 'validation.required').max(REGISTER_MAX.email, 'validation.maxLength').pipe(z.email('validation.email'));
const name = z.string().trim().min(1, 'validation.required').max(REGISTER_MAX.name, 'validation.maxLength');

export const registerSchema = z.object({ firstName: name, lastName: name, email });
export type RegisterValues = z.infer<typeof registerSchema>;

// data-model.md §5 "Forgot password".email.
export const forgotPasswordSchema = z.object({ email });
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

/**
 * research R6: the service's ASP.NET Identity rules, mirrored as guidance only (the service's 400
 * stays authoritative). Each rule has a message key under `auth.passwordRules`.
 */
export const PASSWORD_RULES = [
  { key: 'length', test: (v: string) => v.length >= 8 },
  { key: 'upper', test: (v: string) => /[A-Z]/.test(v) },
  { key: 'lower', test: (v: string) => /[a-z]/.test(v) },
  { key: 'digit', test: (v: string) => /\d/.test(v) },
  { key: 'symbol', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
] as const;

// data-model.md §5 "Set password".newPassword, "Set password".confirm; email and token come from the URL.
export const setPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(1, 'validation.required')
      .refine((v) => PASSWORD_RULES.every((r) => r.test(v)), 'validation.passwordRules'),
    confirm: z.string().min(1, 'validation.required'),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'validation.passwordMismatch' });
export type SetPasswordValues = z.infer<typeof setPasswordSchema>;
