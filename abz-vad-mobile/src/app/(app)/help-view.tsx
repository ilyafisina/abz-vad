import { useCallback, useRef, useState, type ComponentType, type ReactElement, type Ref } from 'react';
import { ActivityIndicator, BackHandler, Linking, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { WebView as RNWebView, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest, WebViewHttpErrorEvent } from 'react-native-webview/lib/WebViewTypes';

import { ErrorState } from '@/components/feedback/States';
import { docViewUrl, isDocsUrl } from '@/config/docs';
import { useTheme } from '@/theme';

/**
 * Объявления типов react-native-webview 14 несовместимы с типами React Native SDK 58
 * (пересечение iOS/Android/Windows-пропсов схлопывается в never). Описываем только используемые пропсы.
 */
interface WebViewHandle {
  goBack: () => void;
}
interface DocsWebViewProps {
  ref?: Ref<WebViewHandle>;
  source: { uri: string };
  style?: StyleProp<ViewStyle>;
  startInLoadingState?: boolean;
  renderLoading?: () => ReactElement;
  onNavigationStateChange?: (nav: WebViewNavigation) => void;
  onShouldStartLoadWithRequest?: (req: ShouldStartLoadRequest) => boolean;
  setSupportMultipleWindows?: boolean;
  onError?: () => void;
  onHttpError?: (e: WebViewHttpErrorEvent) => void;
  allowsBackForwardNavigationGestures?: boolean;
  pullToRefreshEnabled?: boolean;
}
const WebView = RNWebView as unknown as ComponentType<DocsWebViewProps>;

/**
 * Просмотр страницы документации (Docsify, GitHub Pages) внутри приложения.
 * Сайт открывается в режиме встраивания ?app=1 — без боковой панели.
 * Переходы по ссылкам документации остаются здесь, внешние ссылки открываются в браузере.
 * Кнопка «Назад» Android сначала листает историю страниц справки.
 */
export default function HelpViewScreen() {
  const { path, title } = useLocalSearchParams<{ path?: string; title?: string }>();
  const { colors } = useTheme();
  const webRef = useRef<WebViewHandle>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (canGoBack && webRef.current) {
          webRef.current.goBack();
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [canGoBack]),
  );

  const onNavigation = (nav: WebViewNavigation) => setCanGoBack(nav.canGoBack);

  const onShouldStart = (req: ShouldStartLoadRequest) => {
    if (req.isTopFrame === false || isDocsUrl(req.url)) return true;
    void Linking.openURL(req.url).catch(() => undefined);
    return false;
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: title || 'Справка' }} />
      {error ? (
        <ErrorState
          error={new Error(error)}
          onRetry={() => {
            setError(null);
            setReloadKey((k) => k + 1);
          }}
        />
      ) : (
        <WebView
          key={reloadKey}
          ref={webRef}
          source={{ uri: docViewUrl(path) }}
          style={styles.root}
          startInLoadingState
          renderLoading={() => (
            <View style={[styles.loading, { backgroundColor: colors.background }]}>
              <ActivityIndicator color={colors.primary} size="large" />
            </View>
          )}
          onNavigationStateChange={onNavigation}
          onShouldStartLoadWithRequest={onShouldStart}
          setSupportMultipleWindows={false}
          onError={() => setError('Не удалось открыть справку. Проверьте подключение к интернету.')}
          onHttpError={(e) => {
            if (e.nativeEvent.statusCode >= 400) setError(`Сайт справки ответил ошибкой ${e.nativeEvent.statusCode}.`);
          }}
          allowsBackForwardNavigationGestures
          pullToRefreshEnabled
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loading: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
});
