import { useState } from 'react';

import { auditApi } from '@/api/reports.api';
import { AppText, Card } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { SearchInput } from '@/components/forms/TextInput';
import { DataList } from '@/components/lists/DataList';
import { queryKeys } from '@/hooks/queries';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagedList } from '@/hooks/usePagedList';
import { formatDateTime } from '@/utils/format';

export default function AuditScreen() {
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search);
  const list = usePagedList(queryKeys.audit({ search: debounced }), (p) => auditApi.list({ ...p, search: debounced || undefined }));

  return (
    <RoleGuard permission="admin.access">
      <DataList
        {...list}
        data={list.items}
        onEndReached={list.loadMore}
        keyExtractor={(a) => String(a.id)}
        renderItem={({ item }) => (
          <Card>
            <AppText bold>{item.action}</AppText>
            <AppText variant="caption">
              {item.entityType}
              {item.entityId ? ` #${item.entityId}` : ''}
            </AppText>
            <AppText variant="caption" secondary>
              {item.user?.fullName ?? 'Система'} · {formatDateTime(item.createdAt)}
              {item.ipAddress ? ` · ${item.ipAddress}` : ''}
            </AppText>
          </Card>
        )}
        emptyTitle="Записей нет"
        header={<SearchInput value={search} onChangeText={setSearch} placeholder="Действие, объект, пользователь" />}
      />
    </RoleGuard>
  );
}
