import { useState } from 'react';
import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';

import { transfersApi, type TransferListParams } from '@/api/transfers.api';
import { TransferCard } from '@/components/cards';
import { Button, ChipGroup } from '@/components/common';
import { DataList } from '@/components/lists/DataList';
import { can } from '@/constants/permissions';
import { TRANSFER_STATUS } from '@/constants/statuses';
import { queryKeys } from '@/hooks/queries';
import { usePagedList } from '@/hooks/usePagedList';
import { useRole } from '@/store/auth.store';
import type { TransferStatus } from '@/types';

const STATUS_OPTIONS = (Object.keys(TRANSFER_STATUS) as TransferStatus[]).map((s) => ({ value: s, label: TRANSFER_STATUS[s].label }));

export default function TransfersScreen() {
  const role = useRole();
  const [status, setStatus] = useState<TransferStatus | null>(null);
  const filters: TransferListParams = { status: status ?? undefined };
  const list = usePagedList(queryKeys.transfers(filters), (p) => transfersApi.list({ ...filters, ...p }));

  return (
    <DataList
      {...list}
      data={list.items}
      onEndReached={list.loadMore}
      keyExtractor={(t) => String(t.id)}
      renderItem={({ item }) => (
        <TransferCard transfer={item} onPress={() => router.push({ pathname: '/transfers/[id]', params: { id: item.id } })} />
      )}
      emptyTitle="Перемещений нет"
      header={
        <>
          {can(role, 'transfer.create') ? (
            <Button title="Новое перемещение" icon={Plus} onPress={() => router.push('/transfers/create')} />
          ) : null}
          <ChipGroup options={STATUS_OPTIONS} value={status} onChange={setStatus} />
        </>
      }
    />
  );
}
