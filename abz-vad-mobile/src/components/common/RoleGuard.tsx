import type { ReactNode } from 'react';
import { Redirect } from 'expo-router';

import { ErrorState } from '@/components/feedback/States';
import { can, type Permission } from '@/constants/permissions';
import { useRole } from '@/store/auth.store';

/**
 * Защита маршрута по роли (ТЗ, п. 8): наличие файла маршрута
 * не означает, что пользователь имеет право его открыть.
 */
export function RoleGuard({ permission, children }: { permission: Permission; children: ReactNode }) {
  const role = useRole();
  if (!role) return <Redirect href="/login" />;
  if (!can(role, permission)) {
    return <ErrorState error={new Error('Недостаточно прав для просмотра этого раздела')} />;
  }
  return <>{children}</>;
}
