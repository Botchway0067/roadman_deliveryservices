import type { UserRole } from '@/types/api';

export function homeHrefForRole(role: UserRole | string | null | undefined): string {
  if (role === 'rider') return '/(rider)/home';
  if (role === 'vendor') return '/(vendor)/home';
  if (role === 'customer') return '/(customer)/home';
  return '/';
}
