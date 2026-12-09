import { z } from 'zod';
import { PASSWORD_RULES } from 'features/auth/schemas';

// Contract UpdateProfileRequest / users/me/email / auth/change-password. Schemas emit message keys (research R15).
export const PROFILE_MAX = { name: 100, phone: 30, email: 256 } as const;
// Photo rules mirror the service's PhotoRules: an allowed extension, ≤ 2 MB; the service also checks the content.
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTO_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'] as const;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** For `<input accept>`: extensions and MIME types, so every browser's picker filters to the allowed files. */
export const PHOTO_ACCEPT = [...PHOTO_EXTENSIONS, ...PHOTO_TYPES].join(',');
/** Values of the preferred-language select; '' means "not set". */
export const LANGUAGES = ['', 'en', 'ar'] as const;

const required = (max: number) => z.string().trim().min(1, 'validation.required').max(max, 'validation.maxLength');
const optional = (max: number) => z.string().trim().max(max, 'validation.maxLength');

export const detailsSchema = z.object({
  firstName: required(PROFILE_MAX.name),
  lastName: required(PROFILE_MAX.name),
  firstNameAr: optional(PROFILE_MAX.name),
  lastNameAr: optional(PROFILE_MAX.name),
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

/** The emailed security code for a password change: 6 digits, valid for 5 minutes (mirrors the service). */
export const PASSWORD_CODE_LENGTH = 6;
export const PASSWORD_CODE_TTL_MS = 5 * 60 * 1000;
export const codeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'validation.required')
    .regex(/^\d{6}$/, 'profile.password.code.format'),
});
export type CodeValues = z.infer<typeof codeSchema>;

/** The file name's last extension, lower-cased ("Me.PNG" → ".png"); '' when there is none. */
export const fileExtension = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : '';
};

/**
 * Client-side check before upload, for quick feedback only: the service enforces the same rules and also checks
 * that the content really is that image type. The extension decides; a reported MIME type must also fit, but some
 * systems report none, so an empty one is allowed.
 */
export function photoProblem(file: File): 'profile.photo.errors.type' | 'profile.photo.errors.size' | null {
  if (!(PHOTO_EXTENSIONS as readonly string[]).includes(fileExtension(file.name))) return 'profile.photo.errors.type';
  if (file.type && !(PHOTO_TYPES as readonly string[]).includes(file.type)) return 'profile.photo.errors.type';
  if (file.size > PHOTO_MAX_BYTES) return 'profile.photo.errors.size';
  return null;
}
