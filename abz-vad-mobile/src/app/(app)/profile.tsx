import { useState } from 'react';
import { View } from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { BookOpen, KeyRound, LogOut } from 'lucide-react-native';

import { authApi } from '@/api/auth.api';
import { AppText, Button, Card, InfoRow, ScreenContainer, Section } from '@/components/common';
import { InlineError } from '@/components/feedback/States';
import { TextInput } from '@/components/forms/TextInput';
import { BottomSheet } from '@/components/modals/BottomSheet';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { env } from '@/config/env';
import { ROLE_LABELS } from '@/constants/statuses';
import { changePasswordSchema, type ChangePasswordForm } from '@/schemas/auth.schema';
import { useAuthStore, useCurrentUser } from '@/store/auth.store';
import { spacing } from '@/theme';

export default function ProfileScreen() {
  const user = useCurrentUser();
  const logout = useAuthStore((s) => s.logout);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);

  if (!user) return null;
  const sites = [...new Set(user.warehouses.map((w) => w.site?.name).filter(Boolean))];

  return (
    <ScreenContainer>
      <Card>
        <AppText variant="title">{user.fullName}</AppText>
        <InfoRow label="Логин" value={user.username} />
        <InfoRow label="Роль" value={ROLE_LABELS[user.role]} />
        <InfoRow label="Площадка" value={user.role === 'ADMIN' ? 'Все площадки' : sites.join(', ')} />
        {user.phone ? <InfoRow label="Телефон" value={user.phone} /> : null}
        {user.email ? <InfoRow label="E-mail" value={user.email} /> : null}
      </Card>

      <Section title="Разрешённые склады">
        <Card>
          {user.role === 'ADMIN' ? (
            <AppText secondary>Глобальный доступ ко всем складам</AppText>
          ) : user.warehouses.length ? (
            user.warehouses.map((w) => <InfoRow key={w.id} label={w.site?.name ?? ''} value={w.name} />)
          ) : (
            <AppText secondary>Склады не назначены. Обратитесь к администратору.</AppText>
          )}
        </Card>
      </Section>

      <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
        <Button title="Справка" variant="secondary" icon={BookOpen} onPress={() => router.push('/help')} />
        <Button title="Сменить пароль" variant="secondary" icon={KeyRound} onPress={() => setPwdOpen(true)} />
        <Button title="Выйти из системы" variant="danger" icon={LogOut} onPress={() => setConfirmLogout(true)} />
      </View>

      <AppText variant="caption" secondary style={{ textAlign: 'center', marginTop: spacing.lg }}>
        АБЗ-ВАД · версия {env.appVersion}
      </AppText>

      <ConfirmDialog
        visible={confirmLogout}
        title="Выйти из системы?"
        confirmText="Выйти"
        destructive
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => {
          setConfirmLogout(false);
          void logout();
        }}
      />
      <ChangePasswordSheet visible={pwdOpen} onClose={() => setPwdOpen(false)} />
    </ScreenContainer>
  );
}

function ChangePasswordSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const logout = useAuthStore((s) => s.logout);
  const { control, handleSubmit, reset, formState: { errors } } = useForm<ChangePasswordForm>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  const mutation = useMutation({
    mutationFn: (v: ChangePasswordForm) => authApi.changePassword(v.currentPassword, v.newPassword),
    onSuccess: () => {
      reset();
      onClose();
      // После смены пароля сервер отзывает токены — выполняем вход заново.
      void logout();
    },
  });

  const fields: { name: keyof ChangePasswordForm; label: string }[] = [
    { name: 'currentPassword', label: 'Текущий пароль' },
    { name: 'newPassword', label: 'Новый пароль' },
    { name: 'confirmPassword', label: 'Повторите новый пароль' },
  ];

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Смена пароля">
      {fields.map((f) => (
        <Controller
          key={f.name}
          control={control}
          name={f.name}
          render={({ field }) => (
            <TextInput label={f.label} secure autoCapitalize="none" value={field.value} onChangeText={field.onChange} error={errors[f.name]?.message} />
          )}
        />
      ))}
      <InlineError message={mutation.error?.message} />
      <Button title="Сохранить" onPress={handleSubmit((v) => mutation.mutate(v))} loading={mutation.isPending} />
    </BottomSheet>
  );
}
