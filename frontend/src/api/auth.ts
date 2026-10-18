import { apiClient } from './client';
import type { CurrentUser } from './types';

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  displayName: string;
  telephone?: string;
}

export interface RegisterResponse {
  id: string;
  email: string;
  displayName: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export const authApi = {
  me: () => apiClient.get<CurrentUser>('/auth/me'),
  login: (credentials: LoginRequest) => apiClient.post<CurrentUser>('/auth/login', credentials),
  logout: () => apiClient.post<void>('/auth/logout'),
  register: (request: RegisterRequest) => apiClient.post<RegisterResponse>('/auth/register', request),
  verifyEmail: (token: string) => apiClient.post<void>('/auth/verify-email', { token }),
  resendVerification: (email: string) => apiClient.post<void>('/auth/resend-verification', { email }),
  forgotPassword: (email: string) => apiClient.post<void>('/auth/forgot-password', { email }),
  resetPassword: (token: string, newPassword: string) =>
    apiClient.post<void>('/auth/reset-password', { token, newPassword }),
  changePassword: (request: ChangePasswordRequest) => apiClient.post<void>('/auth/change-password', request),
};
