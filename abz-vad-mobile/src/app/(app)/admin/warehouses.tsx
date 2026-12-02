import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react-native';

import { warehousesApi } from '@/api/warehouses.api';
import { AppText, Button, Card, ScreenContainer, Section, StatusBadge } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { ErrorState, InlineError, LoadingState } from '@/components/feedback/States';
import { SelectInput } from '@/components/forms/SelectInput';
import { TextInput } from '@/components/forms/TextInput';
import { BottomSheet } from '@/components/modals/BottomSheet';
import { queryKeys, useWarehouses } from '@/hooks/queries';
import type { Warehouse } from '@/types';

export default function WarehousesAdminScreen() {
  const warehouses = useWarehouses();
  const sites = useQuery({ queryKey: queryKeys.sites, queryFn: warehousesApi.sites });
  const [editing, setEditing] = useState<Warehouse | 'new' | null>(null);

  const grouped = useMemo(() => {
    const map = new Map<number, Warehouse[]>();
    for (const w of warehouses.data ?? []) map.set(w.siteId, [...(map.get(w.siteId) ?? []), w]);
    return map;
  }, [warehouses.data]);

  if (warehouses.isLoading || sites.isLoading) return <LoadingState />;
  if (warehouses.error) return <ErrorState error={warehouses.error} onRetry={() => void warehouses.refetch()} />;

  return (
    <RoleGuard permission="admin.access">
      <ScreenContainer refreshing={warehouses.isRefetching} onRefresh={() => { void warehouses.refetch(); void sites.refetch(); }}>
        <Button title="Новый склад" icon={Plus} onPress={() => setEditing('new')} />
        {(sites.data ?? []).map((site) => (
          <Section key={site.id} title={site.name}>
            {site.address ? <AppText variant="caption" secondary>{site.address}</AppText> : null}
            {(grouped.get(site.id) ?? []).map((w) => (
              <Card key={w.id} onPress={() => setEditing(w)}>
                <AppText bold>{w.name}</AppText>
                {w.description ? <AppText variant="caption" secondary>{w.description}</AppText> : null}
                <StatusBadge label={w.isActive ? 'Активен' : 'Неактивен'} tone={w.isActive ? 'success' : 'neutral'} />
              </Card>
            ))}
          </Section>
        ))}
      </ScreenContainer>
      {editing ? (
        <WarehouseSheet
          warehouse={editing === 'new' ? null : editing}
          siteOptions={(sites.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </RoleGuard>
  );
}

function WarehouseSheet({ warehouse, siteOptions, onClose }: { warehouse: Warehouse | null; siteOptions: { value: number; label: string }[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [siteId, setSiteId] = useState<number | null>(warehouse?.siteId ?? null);
  const [name, setName] = useState(warehouse?.name ?? '');
  const [description, setDescription] = useState(warehouse?.description ?? '');

  const save = useMutation({
    mutationFn: async (patch?: { isActive: boolean }) => {
      if (patch && warehouse) return warehousesApi.update(warehouse.id, patch);
      if (!siteId || !name.trim()) throw new Error('Укажите площадку и название');
      return warehouse
        ? warehousesApi.update(warehouse.id, { name, description })
        : warehousesApi.create({ siteId, name, description });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.warehouses });
      onClose();
    },
  });

  return (
    <BottomSheet visible onClose={onClose} title={warehouse ? 'Склад' : 'Новый склад'}>
      <SelectInput label="Площадка" options={siteOptions} value={siteId} onChange={setSiteId} disabled={!!warehouse} />
      <TextInput label="Название" value={name} onChangeText={setName} />
      <TextInput label="Описание" value={description} onChangeText={setDescription} multiline />
      <InlineError message={save.error?.message} />
      <Button title="Сохранить" loading={save.isPending} onPress={() => save.mutate(undefined)} />
      {warehouse ? (
        <Button
          title={warehouse.isActive ? 'Деактивировать' : 'Активировать'}
          variant="secondary"
          onPress={() => save.mutate({ isActive: !warehouse.isActive })}
        />
      ) : null}
    </BottomSheet>
  );
}
