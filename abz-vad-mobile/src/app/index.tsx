import { Redirect } from 'expo-router';

import { LoadingState } from '@/components/feedback/States';
import { ScreenContainer } from '@/components/common';
import { useAuthStore } from '@/store/auth.store';

/** Точка входа: ждём восстановления сессии и направляем на нужный экран. */
export default function Index() {
  const status = useAuthStore((s) => s.status);

  if (status === 'idle' || status === 'loading') {
    return (
      <ScreenContainer scroll={false} edges={['top', 'bottom']}>
        <LoadingState message="Проверка сессии…" />
      </ScreenContainer>
    );
  }
  return <Redirect href={status === 'authenticated' ? '/dashboard' : '/login'} />;
}
