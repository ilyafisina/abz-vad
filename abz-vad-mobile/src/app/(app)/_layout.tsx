import { Pressable } from 'react-native';
import { Stack, router } from 'expo-router';
import { Bell } from 'lucide-react-native';

import { usePushNotifications } from '@/features/notifications/usePushNotifications';
import { useTheme } from '@/theme';

function NotificationsButton() {
  const { colors } = useTheme();
  return (
    <Pressable onPress={() => router.push('/notifications')} hitSlop={12} accessibilityLabel="Уведомления">
      <Bell size={22} color={colors.text} />
    </Pressable>
  );
}

/** Защищённая часть приложения. Доступ сюда закрыт Stack.Protected в корневом layout. */
export default function AppLayout() {
  const { colors } = useTheme();
  usePushNotifications();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.card },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: colors.background },
        headerBackButtonDisplayMode: 'minimal',
      }}
    >
      <Stack.Screen name="dashboard" options={{ title: 'АБЗ-ВАД', headerRight: () => <NotificationsButton /> }} />
      <Stack.Screen name="inventory/index" options={{ title: 'Остатки' }} />
      <Stack.Screen name="inventory/[id]" options={{ title: 'Карточка товара' }} />
      <Stack.Screen name="inventory/movements/[id]" options={{ title: 'Движение товара' }} />
      <Stack.Screen name="operations/index" options={{ title: 'История операций' }} />
      <Stack.Screen name="operations/receipt" options={{ title: 'Приход' }} />
      <Stack.Screen name="operations/expense" options={{ title: 'Расход' }} />
      <Stack.Screen name="operations/details/[id]" options={{ title: 'Операция' }} />
      <Stack.Screen name="transfers/index" options={{ title: 'Перемещения' }} />
      <Stack.Screen name="transfers/create" options={{ title: 'Новое перемещение' }} />
      <Stack.Screen name="transfers/[id]" options={{ title: 'Перемещение' }} />
      <Stack.Screen name="requests/index" options={{ title: 'Заявки' }} />
      <Stack.Screen name="requests/create" options={{ title: 'Новая заявка' }} />
      <Stack.Screen name="requests/[id]" options={{ title: 'Заявка' }} />
      <Stack.Screen name="requests/receive/[id]" options={{ title: 'Поступление по накладной' }} />
      <Stack.Screen name="inventory-check/index" options={{ title: 'Инвентаризация' }} />
      <Stack.Screen name="inventory-check/create" options={{ title: 'Новая инвентаризация' }} />
      <Stack.Screen name="inventory-check/[id]" options={{ title: 'Инвентаризация' }} />
      <Stack.Screen name="scanner/index" options={{ title: 'Сканер', presentation: 'fullScreenModal' }} />
      <Stack.Screen name="reports/index" options={{ title: 'Отчёты' }} />
      <Stack.Screen name="notifications/index" options={{ title: 'Уведомления' }} />
      <Stack.Screen name="admin/index" options={{ title: 'Администрирование' }} />
      <Stack.Screen name="admin/users" options={{ title: 'Пользователи' }} />
      <Stack.Screen name="admin/warehouses" options={{ title: 'Площадки и склады' }} />
      <Stack.Screen name="admin/products" options={{ title: 'Номенклатура' }} />
      <Stack.Screen name="admin/product-form" options={{ title: 'Карточка товара' }} />
      <Stack.Screen name="admin/audit" options={{ title: 'Журнал аудита' }} />
      <Stack.Screen name="profile" options={{ title: 'Профиль' }} />
      <Stack.Screen name="help" options={{ title: 'Справка' }} />
      <Stack.Screen name="help-view" options={{ title: 'Справка' }} />
    </Stack>
  );
}
