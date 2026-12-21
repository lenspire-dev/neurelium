import type { UserId } from '../models/identifiers';

export interface AuthenticatedUser {
  readonly id: UserId;
  readonly email: string;
  readonly name: string | null;
  readonly labels: readonly string[];
  readonly emailVerification?: boolean;
}

export interface SignInInput {
  readonly email: string;
  readonly password: string;
}

export interface SignUpInput extends SignInInput {
  readonly name: string;
}

export interface UpdateEmailInput {
  readonly email: string;
  readonly password: string;
}

export interface UpdatePasswordInput {
  readonly password: string;
  readonly oldPassword: string;
}

export interface AuthPort {
  getCurrentUser(): Promise<AuthenticatedUser | null>;
  signIn(input: SignInInput): Promise<AuthenticatedUser>;
  signUp(input: SignUpInput): Promise<AuthenticatedUser>;
  signOut(): Promise<void>;
  updateName(name: string): Promise<AuthenticatedUser>;
  updateEmail(input: UpdateEmailInput): Promise<AuthenticatedUser>;
  updatePassword(input: UpdatePasswordInput): Promise<void>;
  requestPasswordReset(email: string, redirectUrl: string): Promise<void>;
  confirmPasswordReset(userId: string, secret: string, password: string): Promise<void>;
  requestEmailVerification(redirectUrl: string): Promise<void>;
  confirmEmailVerification(userId: string, secret: string): Promise<void>;
  deleteSessions(): Promise<void>;
}
