import { useState } from 'react';
import { View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react-native';

import { usersApi, type UserInput } from '@/api/reports.api';
import { AppText, Button, Card, Chip, ChipGroup, InfoRow, StatusBadge } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { InlineError } from '@/components/feedback/States';
import { SearchInput, TextInput } from '@/components/forms/TextInput';
import { DataList } from '@/components/lists/DataList';
import { BottomSheet } from '@/components/modals/BottomSheet';
import { ROLE_LABELS } from '@/constants/statuses';
import { queryKeys, useWarehouses } from '@/hooks/queries';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagedList } from '@/hooks/usePagedList';
import { spacing } from '@/theme';
import type { Role, User } from '@/types';

const ROLE_OPTIONS = (Object.keys(ROLE_LABELS) as Role[]).map((r) => ({ value: r, label: ROLE_LABELS[r] }));

export default function UsersScreen() {
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search);
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const list = usePagedList(queryKeys.users({ search: debounced }), (p) => usersApi.list({ ...p, search: debounced || undefined }));

  return (
    <RoleGuard permission="admin.access">
      <DataList
        {...list}
        data={list.items}
        onEndReached={list.loadMore}
        keyExtractor={(u) => String(u.id)}
        renderItem={({ item }) => (
          <Card onPress={() => setEditing(item)}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
              <AppText bold style={{ flex: 1 }}>{item.fullName}</AppText>
              <StatusBadge label={item.isActive ? 'Активен' : 'Заблокирован'} tone={item.isActive ? 'success' : 'danger'} />
            </View>
            <AppText variant="caption" secondary>
              {item.username} · {ROLE_LABELS[item.role]} · складов: {item.warehouses.length}
            </AppText>
          </Card>
        )}
        header={
          <>
            <Button title="Новый пользователь" icon={Plus} onPress={() => setEditing('new')} />
            <SearchInput value={search} onChangeText={setSearch} placeholder="ФИО или логин" />
          </>
        }
      />
      {editing ? <UserSheet user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </RoleGuard>
  );
}

function UserSheet({ user, onClose }: { user: User | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: warehouses } = useWarehouses();
  const [form, setForm] = useState<UserInput>({
    fullName: user?.fullName ?? '',
    username: user?.username ?? '',
    password: '',
    role: user?.role ?? 'WAREHOUSEMAN',
    phone: user?.phone ?? '',
    email: user?.email ?? '',
  });
  const [warehouseIds, setWarehouseIds] = useState<number[]>(user?.warehouses.map((w) => w.id) ?? []);

  const done = async () => {
    await qc.invalidateQueries({ queryKey: ['users'] });
    onClose();
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!form.fullName.trim() || !form.username.trim()) throw new Error('Заполните ФИО и логин');
      if (!user && (form.password ?? '').length < 8) throw new Error('Пароль — не менее 8 символов');
      const payload = { ...form, password: form.password || undefined };
      const saved = user
        ? await usersApi.update(user.id, { fullName: payload.fullName, phone: payload.phone, email: payload.email, password: payload.password })
        : await usersApi.create(payload);
      if (user && user.role !== form.role) await usersApi.setRole(user.id, form.role);
      if (form.role !== 'ADMIN') await usersApi.setWarehouses(saved.id, warehouseIds);
      return saved;
    },
    onSuccess: done,
  });
  const toggleStatus = useMutation({
    mutationFn: () => usersApi.setStatus(user!.id, !user!.isActive),
    onSuccess: done,
  });

  const set = (k: keyof UserInput) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <BottomSheet visible onClose={onClose} title={user ? 'Пользователь' : 'Новый пользователь'}>
      <View style={{ gap: spacing.sm }}>
        <TextInput label="ФИО" value={form.fullName} onChangeText={set('fullName')} />
        <TextInput label="Логин" autoCapitalize="none" value={form.username} onChangeText={set('username')} editable={!user} />
        <TextInput label={user ? 'Новый пароль (необязательно)' : 'Пароль'} secure autoCapitalize="none" value={form.password} onChangeText={set('password')} />
        <AppText variant="caption" secondary bold>Роль</AppText>
        <ChipGroup options={ROLE_OPTIONS} value={form.role} onChange={(r) => r && setForm((f) => ({ ...f, role: r }))} allowEmpty={false} />
        {form.role !== 'ADMIN' ? (
          <>
            <AppText variant="caption" secondary bold>Склады</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {(warehouses ?? []).map((w) => (
                <Chip
                  key={w.id}
                  label={w.name}
                  active={warehouseIds.includes(w.id)}
                  onPress={() => setWarehouseIds((ids) => (ids.includes(w.id) ? ids.filter((x) => x !== w.id) : [...ids, w.id]))}
                />
              ))}
            </View>
          </>
        ) : null}
        {user ? <InfoRow label="Статус" value={user.isActive ? 'Активен' : 'Заблокирован'} /> : null}
        <InlineError message={save.error?.message ?? toggleStatus.error?.message} />
        <Button title="Сохранить" loading={save.isPending} onPress={() => save.mutate()} />
        {user ? (
          <Button
            title={user.isActive ? 'Заблокировать' : 'Восстановить доступ'}
            variant={user.isActive ? 'danger' : 'secondary'}
            loading={toggleStatus.isPending}
            onPress={() => toggleStatus.mutate()}
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}
