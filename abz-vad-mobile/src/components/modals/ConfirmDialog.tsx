import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import { Button } from '@/components/common/Button';
import { TextInput } from '@/components/forms/TextInput';
import { spacing } from '@/theme';

import { BottomSheet } from './BottomSheet';

interface Props {
  visible: boolean;
  title: string;
  message?: string;
  confirmText?: string;
  destructive?: boolean;
  loading?: boolean;
  /** Если задано — требуется ввод причины (отклонение, возврат на доработку). */
  reasonLabel?: string;
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
  /** Дополнительное содержимое: например, сводка позиций перед проведением. */
  children?: ReactNode;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmText = 'Подтвердить',
  destructive,
  loading,
  reasonLabel,
  onConfirm,
  onCancel,
  children,
}: Props) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();

  // Сброс поля причины при каждом открытии диалога.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setReason('');
      setError(undefined);
    }
  }

  const handleConfirm = () => {
    if (reasonLabel) {
      if (reason.trim().length < 3) {
        setError('Укажите причину (не менее 3 символов)');
        return;
      }
      onConfirm(reason.trim());
    } else {
      onConfirm();
    }
  };

  return (
    <BottomSheet visible={visible} onClose={onCancel} title={title}>
      {message ? <AppText secondary>{message}</AppText> : null}
      {children}
      {reasonLabel ? (
        <TextInput label={reasonLabel} value={reason} onChangeText={setReason} multiline error={error} />
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <Button
          title={confirmText}
          variant={destructive ? 'danger' : 'primary'}
          onPress={handleConfirm}
          loading={loading}
        />
        <Button title="Отмена" variant="secondary" onPress={onCancel} disabled={loading} />
      </View>
    </BottomSheet>
  );
}
