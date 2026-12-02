import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';

import { inventoryApi } from '@/api/reports.api';
import { AppText, Button, Card, StatusBadge } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { DataList } from '@/components/lists/DataList';
import { INVENTORY_STATUS } from '@/constants/statuses';
import { queryKeys } from '@/hooks/queries';
import { usePagedList } from '@/hooks/usePagedList';
import { formatDateTime } from '@/utils/format';

export default function InventoryChecksScreen() {
  const list = usePagedList(queryKeys.inventoryChecks(), (p) => inventoryApi.list(p));
  return (
    <RoleGuard permission="inventory.manage">
      <DataList
        {...list}
        data={list.items}
        onEndReached={list.loadMore}
        keyExtractor={(c) => String(c.id)}
        renderItem={({ item }) => {
          const s = INVENTORY_STATUS[item.status];
          return (
            <Card onPress={() => router.push({ pathname: '/inventory-check/[id]', params: { id: item.id } })}>
              <AppText bold>Инвентаризация #{item.id}</AppText>
              <StatusBadge label={s.label} tone={s.tone} />
              <AppText variant="caption" secondary>
                {item.warehouse?.name} · {item.createdBy.fullName} · {formatDateTime(item.createdAt)}
              </AppText>
            </Card>
          );
        }}
        emptyTitle="Инвентаризаций нет"
        header={<Button title="Начать инвентаризацию" icon={Plus} onPress={() => router.push('/inventory-check/create')} />}
      />
    </RoleGuard>
  );
}
