import { router } from 'expo-router';
import { Package, ShieldCheck, Users, Warehouse } from 'lucide-react-native';

import { MenuItem, ScreenContainer } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';

export default function AdminIndexScreen() {
  return (
    <RoleGuard permission="admin.access">
      <ScreenContainer>
        <MenuItem title="Пользователи" subtitle="Создание, роли, блокировка, склады" icon={Users} onPress={() => router.push('/admin/users')} />
        <MenuItem title="Площадки и склады" subtitle="Справочник складов" icon={Warehouse} onPress={() => router.push('/admin/warehouses')} />
        <MenuItem title="Номенклатура" subtitle="Товары, категории, коды АБПХ" icon={Package} onPress={() => router.push('/admin/products')} />
        <MenuItem title="Журнал аудита" subtitle="Все действия пользователей" icon={ShieldCheck} onPress={() => router.push('/admin/audit')} />
      </ScreenContainer>
    </RoleGuard>
  );
}
