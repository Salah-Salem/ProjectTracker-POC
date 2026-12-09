'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, bffPost, unwrap } from 'lib/api/client';
import { qk } from 'lib/api/query-keys';
import type { User } from 'lib/api/types';

// The caller's own account: PUT /api/users/me/profile, POST /api/users/me/email,
// PUT|DELETE /api/users/me/photo, POST /api/auth/change-password/code, POST /api/auth/change-password.

export type ProfileBody = {
  firstName: string;
  lastName: string;
  firstNameAr: string | null;
  lastNameAr: string | null;
  displayName: string;
  jobTitle: string | null;
  phoneNumber: string | null;
  preferredLanguage: string | null;
  notificationPreferences?: Record<string, boolean>;
};

/** The full update body from the current user, so each section can change only its own part. */
export const profileBody = (u: User, over: Partial<ProfileBody> = {}): ProfileBody => ({
  firstName: u.firstName,
  lastName: u.lastName,
  firstNameAr: u.firstNameAr ?? null,
  lastNameAr: u.lastNameAr ?? null,
  displayName: u.displayName,
  jobTitle: u.jobTitle ?? null,
  phoneNumber: u.phoneNumber ?? null,
  preferredLanguage: u.preferredLanguage ?? null,
  ...over,
});

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ProfileBody) => unwrap(api.PUT('/api/users/me/profile', { body })),
    onSuccess: (user) => {
      qc.setQueryData(qk.me(), user);
      // The name appears in lists, members and history.
      return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'user-photo' });
    },
  });
}

export function useRequestEmailChange() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (newEmail: string) => unwrap(api.POST('/api/users/me/email', { body: { newEmail } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.me() }),
  });
}

/** Step 1 of a password change: checks the current password and emails a 6-digit security code (valid 5 minutes). */
export function useRequestPasswordChangeCode() {
  return useMutation({
    mutationFn: (currentPassword: string) => unwrap(api.POST('/api/auth/change-password/code', { body: { currentPassword } })),
  });
}

/**
 * Step 2: changes the password with the emailed security code. A password change rotates the security stamp, so the
 * current refresh token stops working; signing in again with the new password keeps the user signed in on this device.
 */
export function useChangePassword() {
  return useMutation({
    mutationFn: async ({
      email,
      currentPassword,
      newPassword,
      code,
    }: {
      email: string;
      currentPassword: string;
      newPassword: string;
      code: string;
    }) => {
      await unwrap(api.POST('/api/auth/change-password', { body: { currentPassword, newPassword, code } }));
      return bffPost('/auth/login', { email, password: newPassword }).then(
        () => ({ signedIn: true }),
        () => ({ signedIn: false }),
      );
    },
  });
}

/** A user's photo as a data URL (the BFF needs the client header, so `<img src>` can't load it directly). */
export function usePhoto(user: Pick<User, 'id' | 'hasPhoto'> | undefined) {
  return useQuery({
    queryKey: qk.userPhoto(user?.id ?? ''),
    enabled: !!user?.hasPhoto,
    staleTime: Infinity,
    queryFn: async () => {
      const blob = await unwrap(api.GET('/api/users/{id}/photo', { params: { path: { id: user!.id } }, parseAs: 'blob' }));
      return toDataUrl(blob as Blob);
    },
  });
}

async function toDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(binary)}`;
}

function usePhotoDone() {
  const qc = useQueryClient();
  return async (id: string) => {
    qc.removeQueries({ queryKey: qk.userPhoto(id) });
    await qc.invalidateQueries({ queryKey: qk.me() });
  };
}

export function useUploadPhoto(id: string) {
  const done = usePhotoDone();
  return useMutation({
    mutationFn: (file: File) =>
      unwrap(
        api.PUT('/api/users/me/photo', {
          body: { file: '' },
          bodySerializer: () => {
            const form = new FormData();
            form.append('file', file);
            return form;
          },
        }),
      ),
    onSuccess: () => done(id),
  });
}

export function useRemovePhoto(id: string) {
  const done = usePhotoDone();
  return useMutation({ mutationFn: () => unwrap(api.DELETE('/api/users/me/photo')), onSuccess: () => done(id) });
}
