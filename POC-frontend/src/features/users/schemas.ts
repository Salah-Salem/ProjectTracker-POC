import { z } from 'zod';
import { ROLES } from 'lib/api/types';

// Field limits mirror the service's CreateUserRequest / AdminUpdateUserRequest (AppUser.NameMaxLength = 100).
export const USER_MAX = { name: 100, email: 256 } as const;
const name = z.string().trim().min(1, 'validation.required').max(USER_MAX.name, 'validation.maxLength');
const optionalName = z.string().trim().max(USER_MAX.name, 'validation.maxLength');
const role = z.enum(ROLES as [string, ...string[]], { message: 'validation.required' });

export const inviteSchema = z.object({
  email: z.string().trim().min(1, 'validation.required').max(USER_MAX.email, 'validation.maxLength').pipe(z.email('validation.email')),
  firstName: name,
  lastName: name,
  jobTitle: optionalName,
  role,
});
export type InviteForm = z.infer<typeof inviteSchema>;

export const editSchema = z.object({ firstName: name, lastName: name, displayName: name, jobTitle: optionalName, role });
export type EditForm = z.infer<typeof editSchema>;
