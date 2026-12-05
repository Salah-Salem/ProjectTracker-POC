import { z } from 'zod';
import { PASSWORD_RULES } from 'features/auth/schemas';

// Contract UpdateProfileRequest / users/me/email / auth/change-password. Schemas emit message keys (research R15).
export const PROFILE_MAX = { name: 100, phone: 30, email: 256 } as const;
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Values of the preferred-language select; '' means "not set". */
export const LANGUAGES = ['', 'en', 'ar'] as const;

const required = (max: number) => z.string().trim().min(1, 'validation.required').max(max, 'validation.maxLength');
const optional = (max: number) => z.string().trim().max(max, 'validation.maxLength');

export const detailsSchema = z.object({
  firstName: required(PROFILE_MAX.name),
  lastName: required(PROFILE_MAX.name),
  displayName: required(PROFILE_MAX.name),
  jobTitle: optional(PROFILE_MAX.name),
  phoneNumber: optional(PROFILE_MAX.phone).refine((v) => v === '' || /^[+\d][\d\s().-]*$/.test(v), 'validation.phone'),
  preferredLanguage: z.enum(LANGUAGES),
});
export type DetailsValues = z.infer<typeof detailsSchema>;

export const emailSchema = z.object({
  newEmail: z.string().trim().min(1, 'validation.required').max(PROFILE_MAX.email, 'validation.maxLength').pipe(z.email('validation.email')),
});
export type EmailValues = z.infer<typeof emailSchema>;

export const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'validation.required'),
    newPassword: z
      .string()
      .min(1, 'validation.required')
      .refine((v) => PASSWORD_RULES.every((r) => r.test(v)), 'validation.passwordRules'),
    confirm: z.string().min(1, 'validation.required'),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'validation.passwordMismatch' });
export type PasswordValues = z.infer<typeof passwordSchema>;

/** Client-side check before upload; the service still checks the content signature. */
export function photoProblem(file: File): 'profile.photo.errors.type' | 'profile.photo.errors.size' | null {
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) return 'profile.photo.errors.type';
  if (file.size > PHOTO_MAX_BYTES) return 'profile.photo.errors.size';
  return null;
}
