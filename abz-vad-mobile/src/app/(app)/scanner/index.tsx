import { useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Keyboard as KeyboardIcon, Plus, RotateCcw, X } from 'lucide-react-native';

import { ApiError } from '@/api/client';
import { productsApi } from '@/api/products.api';
import { AppText, Button, ScreenContainer } from '@/components/common';
import { InlineError, LoadingState } from '@/components/feedback/States';
import { TextInput } from '@/components/forms/TextInput';
import { BottomSheet } from '@/components/modals/BottomSheet';
import { can } from '@/constants/permissions';
import { useRole } from '@/store/auth.store';
import { useScanStore } from '@/store/scan.store';
import { radius, spacing, useTheme } from '@/theme';

/** Повторное считывание того же кода игнорируется в течение этого окна (мс). */
const DUPLICATE_WINDOW = 3000;

export default function ScannerScreen() {
  const { returnTo, mode } = useLocalSearchParams<{ returnTo?: string; mode?: 'raw' }>();
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const last = useRef<{ code: string; at: number } | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const role = useRole();
  const setLastScan = useScanStore((s) => s.setLastScan);

  const lookup = async (raw: string) => {
    const code = raw.trim();
    if (!code || busy) return;
    const now = Date.now();
    if (last.current && last.current.code === code && now - last.current.at < DUPLICATE_WINDOW) return;
    last.current = { code, at: now };

    // Режим «только код»: для заполнения поля в карточке нового товара.
    if (mode === 'raw' && returnTo) {
      setManualOpen(false);
      setLastScan({ code, target: returnTo });
      router.back();
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const product = await productsApi.byCode(code);
      setManualOpen(false);
      if (returnTo) {
        setLastScan({ productId: product.id, code: product.abkhCode, target: returnTo });
        router.back();
      } else {
        router.replace({ pathname: '/inventory/[id]', params: { id: product.id } });
      }
    } catch (e) {
      const notFound = e instanceof ApiError && e.status === 404;
      setNotFoundCode(notFound ? code : null);
      setError(notFound ? `Товар с кодом «${code}» не найден в справочнике` : e instanceof Error ? e.message : 'Ошибка поиска');
    } finally {
      setBusy(false);
    }
  };

  const onScanned = (result: BarcodeScanningResult) => {
    if (!error) void lookup(result.data);
  };

  const createFromCode =
    notFoundCode && !returnTo && can(role, 'product.edit') ? (
      <Button
        title="Создать товар с этим кодом"
        icon={Plus}
        variant="secondary"
        onPress={() => {
          setManualOpen(false);
          router.replace({ pathname: '/admin/product-form', params: { code: notFoundCode } });
        }}
      />
    ) : null;

  const manualSheet = (
    <BottomSheet visible={manualOpen} onClose={() => setManualOpen(false)} title="Ввод кода вручную">
      <TextInput
        label="Код АБПХ или штрихкод"
        autoFocus
        autoCapitalize="characters"
        value={manualCode}
        onChangeText={setManualCode}
        onSubmitEditing={() => void lookup(manualCode)}
      />
      <InlineError message={error} />
      {createFromCode}
      <Button title="Найти" loading={busy} onPress={() => void lookup(manualCode)} />
    </BottomSheet>
  );

  if (!permission) return <LoadingState />;

  if (!permission.granted) {
    return (
      <ScreenContainer edges={['top', 'bottom']} contentStyle={{ justifyContent: 'center' }}>
        <AppText variant="subtitle" style={{ textAlign: 'center' }}>
          Нужен доступ к камере
        </AppText>
        <AppText secondary style={{ textAlign: 'center' }}>
          Камера используется для сканирования кода АБПХ, QR-кода или штрихкода товара.
        </AppText>
        {permission.canAskAgain ? (
          <Button title="Разрешить доступ" onPress={() => void requestPermission()} />
        ) : (
          <Button title="Открыть настройки" onPress={() => void Linking.openSettings()} />
        )}
        <Button title="Ввести код вручную" variant="secondary" icon={KeyboardIcon} onPress={() => setManualOpen(true)} />
        <Button title="Закрыть" variant="ghost" onPress={() => router.back()} />
        {manualSheet}
      </ScreenContainer>
    );
  }

  return (
    <View style={styles.root}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr', 'ean13', 'ean8', 'code128', 'code39', 'datamatrix'] }}
        onBarcodeScanned={busy || manualOpen ? undefined : onScanned}
      />
      <View style={styles.overlay} pointerEvents="box-none">
        <View style={styles.top}>
          <Button title="" icon={X} variant="secondary" compact onPress={() => router.back()} />
        </View>
        <View style={[styles.frame, { borderColor: colors.primary }]} />
        <View style={[styles.panel, { backgroundColor: colors.card }]}>
          {busy ? (
            <AppText>Поиск товара…</AppText>
          ) : error && !manualOpen ? (
            <>
              <InlineError message={error} />
              {createFromCode}
              <Button
                title="Сканировать снова"
                icon={RotateCcw}
                onPress={() => {
                  setError(null);
                  setNotFoundCode(null);
                  last.current = null;
                }}
              />
            </>
          ) : (
            <AppText secondary style={{ textAlign: 'center' }}>
              Наведите камеру на код АБПХ, QR-код или штрихкод
            </AppText>
          )}
          <Button title="Ввести код вручную" variant="secondary" icon={KeyboardIcon} onPress={() => { setError(null); setManualOpen(true); }} />
        </View>
      </View>
      {manualSheet}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  overlay: { flex: 1, justifyContent: 'space-between', padding: spacing.lg, paddingTop: spacing.xxl * 1.5 },
  top: { flexDirection: 'row', justifyContent: 'flex-end' },
  frame: { alignSelf: 'center', width: 260, height: 260, borderWidth: 3, borderRadius: radius.lg },
  panel: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
});
