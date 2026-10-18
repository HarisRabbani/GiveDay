import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './client';

/**
 * Retrying a 4xx (bad request, forbidden, not found, validation error, ...) just
 * repeats the same failure, so only retry when the error is unknown/network/5xx.
 */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
    return false;
  }
  return failureCount < 2;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: shouldRetry,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: false,
    },
  },
});
