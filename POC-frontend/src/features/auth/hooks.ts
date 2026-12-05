'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api, bffPost, unwrap } from 'lib/api/client';
import { qk } from 'lib/api/query-keys';
import { useStoreApis } from 'stores/StoreProvider';
import type { ForgotPasswordValues, RegisterValues, SignInValues } from './schemas';

/** The signed-in user (data-model.md §2), loaded by the shell and refetched on focus. */
export function useMe() {
  return useQuery({
    queryKey: qk.me(),
    queryFn: () => unwrap(api.GET('/api/auth/me')),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useSignIn() {
  const qc = useQueryClient();
  const { session } = useStoreApis();
  return useMutation({
    mutationFn: (values: SignInValues) => bffPost('/auth/login', values),
    onSuccess: () => {
      qc.clear();
      session.getState().reset();
    },
  });
}

/** BFF logout (always succeeds), drop every cached response, then go to sign-in (FR-005). */
export function useSignOut() {
  const qc = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => bffPost('/auth/logout').catch(() => undefined),
    onSettled: () => {
      qc.clear();
      router.replace('/sign-in');
      router.refresh();
    },
  });
}

// US6 public account-access calls (no session; the BFF forwards them anonymously).
type TokenPassword = { email: string; token: string; newPassword: string };

export const useRegister = () =>
  useMutation({ mutationFn: (body: RegisterValues) => unwrap(api.POST('/api/auth/register', { body })) });

export const useForgotPassword = () =>
  useMutation({ mutationFn: (body: ForgotPasswordValues) => unwrap(api.POST('/api/auth/forgot-password', { body })) });

/** `/activate` serves both activation and invitation links (research R8). */
export const useSetPassword = (mode: 'activate' | 'reset') =>
  useMutation({
    mutationFn: (body: TokenPassword) =>
      unwrap(mode === 'activate' ? api.POST('/api/auth/activate', { body }) : api.POST('/api/auth/reset-password', { body })),
  });

export const useConfirmEmail = () =>
  useMutation({
    mutationFn: (body: { userId: string; email: string; token: string }) => unwrap(api.POST('/api/auth/confirm-email', { body })),
  });
