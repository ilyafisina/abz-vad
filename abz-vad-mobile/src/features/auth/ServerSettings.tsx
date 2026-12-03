import { useState } from 'react';
import { Pressable } from 'react-native';
import { Server } from 'lucide-react-native';

import { AppText, Button } from '@/components/common';
import { TextInput } from '@/components/forms/TextInput';
import { BottomSheet } from '@/components/modals/BottomSheet';
import { getApiUrl, getDefaultApiUrl, normalizeServerUrl, saveServerUrl } from '@/config/server';
import { spacing, useTheme } from '@/theme';

/** Строка «Сервер: …» на экране входа и окно смены адреса сервера. */
export function ServerSettings() {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState(getApiUrl());
  const [shown, setShown] = useState(getApiUrl());
  const [error, setError] = useState<string | undefined>();

  const apply = async (value: string | null) => {
    const normalized = value === null ? null : normalizeServerUrl(value);
    if (value !== null && !normalized) {
      setError('Введите адрес вида 192.168.1.10:3000 или https://server.example.ru');
      return;
    }
    const saved = await saveServerUrl(normalized);
    setShown(saved);
    setUrl(saved);
    setError(undefined);
    setOpen(false);
  };

  return (
    <>
      <Pressable
        onPress={() => {
          setUrl(getApiUrl());
          setOpen(true);
        }}
        accessibilityRole="button"
        hitSlop={8}
        style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'center', justifyContent: 'center' }}
      >
        <Server size={14} color={colors.primary} />
        <AppText variant="caption" color={colors.primary} numberOfLines={1} style={{ flexShrink: 1 }}>
          Сервер: {shown.replace(/^https?:\/\//, '')}
        </AppText>
      </Pressable>

      <BottomSheet visible={open} onClose={() => setOpen(false)} title="Адрес сервера">
        <AppText variant="caption" secondary>
          Укажите адрес компьютера, на котором запущен сервер АБЗ-ВАД. Телефон и компьютер должны быть в одной сети.
        </AppText>
        <TextInput
          label="Адрес"
          placeholder="192.168.1.10:3000"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          value={url}
          onChangeText={setUrl}
          error={error}
          hint={`По умолчанию: ${getDefaultApiUrl()}`}
        />
        <Button title="Сохранить" onPress={() => void apply(url)} />
        <Button title="Сбросить на адрес по умолчанию" variant="secondary" onPress={() => void apply(null)} />
      </BottomSheet>
    </>
  );
}
