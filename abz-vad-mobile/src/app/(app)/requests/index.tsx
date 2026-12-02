import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Plus } from 'lucide-react-native';

import { requestsApi, type RequestListParams } from '@/api/requests.api';
import { RequestCard } from '@/components/cards';
import { AppText, Button, ChipGroup } from '@/components/common';
import { DataList } from '@/components/lists/DataList';
import { can } from '@/constants/permissions';
import { REQUEST_STATUS } from '@/constants/statuses';
import { queryKeys } from '@/hooks/queries';
import { usePagedList } from '@/hooks/usePagedList';
import { useRole } from '@/store/auth.store';
import type { RequestStatus, Role } from '@/types';

const STATUS_OPTIONS = (Object.keys(REQUEST_STATUS) as RequestStatus[]).map((s) => ({ value: s, label: REQUEST_STATUS[s].label }));
const TABS = [
  { value: 'inbox' as const, label: 'Требуют действия' },
  { value: 'all' as const, label: 'Все заявки' },
];

const INBOX_HINT: Record<Role, string> = {
  WAREHOUSEMAN: 'Ваши черновики и заказанные поставки, которые нужно принять по накладной.',
  MANAGER: 'Заявки складов, ожидающие вашего согласования.',
  ADMIN: 'Согласованные заявки, по которым нужно оформить закупку.',
};

export default function RequestsScreen() {
  const role = useRole();
  const params = useLocalSearchParams<{ tab?: 'inbox' | 'all' }>();
  const [tab, setTab] = useState<'inbox' | 'all'>(params.tab ?? 'inbox');
  const [status, setStatus] = useState<RequestStatus | null>(null);
  const filters: RequestListParams = tab === 'inbox' ? { inbox: true } : { status: status ?? undefined };
  const list = usePagedList(queryKeys.requests(filters), (p) => requestsApi.list({ ...filters, ...p }));

  return (
    <DataList
      {...list}
      data={list.items}
      onEndReached={list.loadMore}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => (
        <RequestCard request={item} onPress={() => router.push({ pathname: '/requests/[id]', params: { id: item.id } })} />
      )}
      emptyTitle={tab === 'inbox' ? 'Нет заявок, требующих действия' : 'Заявок нет'}
      header={
        <>
          {can(role, 'request.create') ? (
            <Button title="Новая заявка" icon={Plus} onPress={() => router.push('/requests/create')} />
          ) : null}
          <ChipGroup options={TABS} value={tab} onChange={(v) => v && setTab(v)} allowEmpty={false} />
          {tab === 'inbox' && role ? (
            <AppText variant="caption" secondary>
              {INBOX_HINT[role]}
            </AppText>
          ) : (
            <ChipGroup options={STATUS_OPTIONS} value={status} onChange={setStatus} emptyLabel="Все статусы" />
          )}
        </>
      }
    />
  );
}
