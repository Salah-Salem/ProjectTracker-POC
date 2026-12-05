// Shared by the server page and the client form (a 'use client' module can't export plain values
// to server components: they arrive as client references).
export type SignInReason = 'session-ended' | 'activated' | 'password-reset';
export const SIGN_IN_REASONS: readonly SignInReason[] = ['session-ended', 'activated', 'password-reset'];
export const isSignInReason = (v: string | null | undefined): v is SignInReason => !!v && (SIGN_IN_REASONS as readonly string[]).includes(v);
