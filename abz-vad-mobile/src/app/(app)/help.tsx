import { useMemo, useState, type ComponentType } from 'react';
import { Linking } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import {
  ArrowLeftRight,
  ArrowUpFromLine,
  Bell,
  BookOpen,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  CircleHelp,
  ExternalLink,
  FileBarChart,
  LogIn,
  PackageCheck,
  ScanLine,
  UserRound,
  type LucideProps,
} from 'lucide-react-native';

import { docsApi } from '@/api/docs.api';
import { AppText, Button, Card, MenuItem, ScreenContainer, Section } from '@/components/common';
import { InlineError } from '@/components/feedback/States';
import { DOCS_BASE_URL, type DocSection } from '@/config/docs';
import { ROLE_LABELS } from '@/constants/statuses';
import { useRole } from '@/store/auth.store';
import { useTheme } from '@/theme';

/** Иконка для раздела документации по его id. */
const ICONS: Record<string, ComponentType<LucideProps>> = {
  'role-warehouseman': UserRound,
  'role-manager': UserRound,
  'role-admin': UserRound,
  start: LogIn,
  stock: Boxes,
  scanner: ScanLine,
  requests: ClipboardList,
  receipt: PackageCheck,
  expense: ArrowUpFromLine,
  transfers: ArrowLeftRight,
  inventory: ClipboardCheck,
  reports: FileBarChart,
  notifications: Bell,
  faq: CircleHelp,
};

/**
 * Справка: руководство пользователя с GitHub Pages.
 * Каждый пользователь видит разделы для своей роли — список приходит из app-index.json.
 */
export default function HelpScreen() {
  const role = useRole();
  const { colors } = useTheme();
  const [openError, setOpenError] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['docs-index'], queryFn: docsApi.index, staleTime: 60 * 60_000 });

  const { roleGuide, general, guides } = useMemo(() => {
    const mine = (q.data?.index.sections ?? []).filter((s) => !role || s.roles.includes(role));
    return {
      roleGuide: mine.filter((s) => s.group === 'role'),
      general: mine.filter((s) => s.group === 'general'),
      guides: mine.filter((s) => s.group === 'guide'),
    };
  }, [q.data, role]);

  /** Страница открывается внутри приложения (экран help-view с WebView). */
  const open = (path: string, title: string) => router.push({ pathname: '/help-view', params: { path, title } });

  const openInBrowser = async () => {
    setOpenError(null);
    try {
      await Linking.openURL(DOCS_BASE_URL);
    } catch {
      setOpenError(`Не удалось открыть ${DOCS_BASE_URL}. Проверьте, что на телефоне есть браузер.`);
    }
  };

  const item = (s: DocSection) => (
    <MenuItem key={s.id} title={s.title} subtitle={s.description} icon={ICONS[s.id] ?? BookOpen} onPress={() => open(s.path, s.title)} />
  );

  return (
    <ScreenContainer refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Card>
        <AppText variant="subtitle">Руководство пользователя</AppText>
        <AppText variant="caption" secondary>
          {role ? `Подобрано для роли «${ROLE_LABELS[role]}». ` : ''}Страницы открываются прямо в приложении и обновляются без его обновления.
        </AppText>
        {q.data && !q.data.online ? (
          <AppText variant="caption" color={colors.warning}>
            Сайт справки сейчас недоступен — показан сохранённый список разделов. Для открытия страниц нужен интернет.
          </AppText>
        ) : null}
      </Card>

      {roleGuide.length ? <Section title="Ваше руководство">{roleGuide.map(item)}</Section> : null}
      {general.length ? <Section title="Общее">{general.map(item)}</Section> : null}
      {guides.length ? <Section title="Инструкции по разделам">{guides.map(item)}</Section> : null}

      <Button title="Вся документация" icon={BookOpen} variant="secondary" onPress={() => open('README.md', 'Документация')} />
      <InlineError message={openError} />
      <Button title="Открыть в браузере" icon={ExternalLink} variant="secondary" onPress={() => void openInBrowser()} />
    </ScreenContainer>
  );
}
