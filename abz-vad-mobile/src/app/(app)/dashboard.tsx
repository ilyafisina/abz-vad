import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  BookOpen,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  FileBarChart,
  History,
  MapPin,
  Package,
  PackageCheck,
  ScanLine,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  Truck,
  UserRound,
  Users,
  Warehouse,
} from 'lucide-react-native';

import { notificationsApi } from '@/api/notifications.api';
import { operationsApi } from '@/api/operations.api';
import { auditApi, reportsApi } from '@/api/reports.api';
import { NotificationItem, OperationCard } from '@/components/cards';
import { AppText, Button, MenuItem, ScreenContainer, Section, StatTile } from '@/components/common';
import { ErrorState } from '@/components/feedback/States';
import { ROLE_LABELS } from '@/constants/statuses';
import { entityRoute } from '@/features/notifications/usePushNotifications';
import { queryKeys, useWarehouses } from '@/hooks/queries';
import { useCurrentUser } from '@/store/auth.store';
import { spacing } from '@/theme';
import type { Role } from '@/types';
import { formatDateTime } from '@/utils/format';

export default function DashboardScreen() {
  const user = useCurrentUser();
  const summary = useQuery({ queryKey: queryKeys.dashboard, queryFn: reportsApi.dashboard });

  if (!user) return null;

  return (
    <ScreenContainer refreshing={summary.isRefetching} onRefresh={() => void summary.refetch()}>
      <View style={styles.greeting}>
        <View style={{ flex: 1 }}>
          <AppText variant="title">{user.fullName}</AppText>
          <AppText secondary>{ROLE_LABELS[user.role]}</AppText>
        </View>
        <Button title="" icon={UserRound} variant="secondary" compact onPress={() => router.push('/profile')} />
      </View>

      {summary.error ? <ErrorState error={summary.error} onRetry={() => void summary.refetch()} /> : null}

      <RoleDashboard role={user.role} summary={summary.data} />

      <Section title="Помощь">
        <MenuItem title="Справка" subtitle="Руководство пользователя для вашей роли" icon={BookOpen} onPress={() => router.push('/help')} />
      </Section>
    </ScreenContainer>
  );
}

type Summary = Awaited<ReturnType<typeof reportsApi.dashboard>> | undefined;

function RoleDashboard({ role, summary }: { role: Role; summary: Summary }) {
  switch (role) {
    case 'WAREHOUSEMAN':
      return <WarehousemanDashboard summary={summary} />;
    case 'MANAGER':
      return <ManagerDashboard summary={summary} />;
    case 'ADMIN':
      return <AdminDashboard summary={summary} />;
  }
}

function WarehousemanDashboard({ summary }: { summary: Summary }) {
  const { data: warehouses } = useWarehouses();
  return (
    <>
      <View style={styles.tiles}>
        <StatTile
          label={warehouses?.length === 1 ? warehouses[0].name : `Складов: ${warehouses?.length ?? '—'}`}
          value={summary?.productsCount}
          icon={Warehouse}
          onPress={() => router.push('/inventory')}
        />
        <StatTile
          label="Поставки к приёмке"
          value={summary?.awaitingDelivery}
          icon={PackageCheck}
          tone={summary?.awaitingDelivery ? 'warning' : 'default'}
          onPress={() => router.push({ pathname: '/requests', params: { tab: 'inbox' } })}
        />
        <StatTile
          label="Перемещения к отправке / приёмке"
          value={summary?.transfersToAct}
          icon={Truck}
          tone={summary?.transfersToAct ? 'warning' : 'default'}
          onPress={() => router.push('/transfers')}
        />
        {summary?.lowStockCount ? (
          <StatTile
            label="Ниже минимума"
            value={summary.lowStockCount}
            icon={Package}
            tone="danger"
            onPress={() => router.push({ pathname: '/inventory', params: { lowStock: '1' } })}
          />
        ) : null}
      </View>

      <Section title="Быстрые действия">
        <View style={styles.quick}>
          <QuickAction title="Выдача" icon={ArrowUpFromLine} onPress={() => router.push('/operations/expense')} />
          <QuickAction title="Приход" icon={ArrowDownToLine} onPress={() => router.push('/operations/receipt')} />
          <QuickAction title="Заявка" icon={ClipboardList} onPress={() => router.push('/requests/create')} />
          <QuickAction title="Сканер" icon={ScanLine} onPress={() => router.push('/scanner')} />
        </View>
      </Section>

      <Section title="Разделы">
        <MenuItem title="Заявки" subtitle="Потребность, ожидаемые поставки" icon={ClipboardList} badge={summary?.requestsInbox} onPress={() => router.push('/requests')} />
        <MenuItem title="Остатки" icon={Boxes} onPress={() => router.push('/inventory')} />
        <MenuItem title="Перемещения" icon={Truck} badge={summary?.transfersToAct} onPress={() => router.push('/transfers')} />
        <MenuItem title="Списание" subtitle="Брак, порча — на согласование" icon={Trash2} onPress={() => router.push({ pathname: '/operations/expense', params: { kind: 'writeoff' } })} />
        <MenuItem title="Инвентаризация" icon={ClipboardCheck} onPress={() => router.push('/inventory-check')} />
        <MenuItem title="История операций" icon={History} onPress={() => router.push('/operations')} />
      </Section>

      <RecentOperations />
      <RecentNotifications />
    </>
  );
}

function ManagerDashboard({ summary }: { summary: Summary }) {
  const { data: warehouses } = useWarehouses();
  const sites = [...new Map((warehouses ?? []).map((w) => [w.siteId, w.site?.name ?? `Площадка #${w.siteId}`])).values()];
  return (
    <>
      <View style={styles.tiles}>
        <StatTile label="Заявки на согласование" value={summary?.requestsInbox} icon={ClipboardList} tone={summary?.requestsInbox ? 'warning' : 'default'} onPress={() => router.push({ pathname: '/requests', params: { tab: 'inbox' } })} />
        <StatTile label="Списания на согласование" value={summary?.writeOffsToApprove} icon={Trash2} tone={summary?.writeOffsToApprove ? 'warning' : 'default'} onPress={() => router.push({ pathname: '/operations', params: { status: 'PENDING_APPROVAL' } })} />
        <StatTile label="Перемещения на согласовании" value={summary?.transfersToAct} icon={Truck} tone={summary?.transfersToAct ? 'warning' : 'default'} onPress={() => router.push('/transfers')} />
        <StatTile label="Позиции ниже минимума" value={summary?.lowStockCount} icon={Package} tone="danger" onPress={() => router.push({ pathname: '/inventory', params: { lowStock: '1' } })} />
        <StatTile label="Ожидается поставок" value={summary?.awaitingDelivery} icon={PackageCheck} onPress={() => router.push({ pathname: '/requests', params: { tab: 'all' } })} />
        <StatTile label="Операций сегодня" value={summary?.operationsToday} icon={History} onPress={() => router.push('/operations')} />
      </View>
      <Button title="Новая заявка" icon={ClipboardList} variant="secondary" onPress={() => router.push('/requests/create')} />

      <Section title="Доступные площадки">
        {sites.length ? (
          sites.map((name) => <MenuItem key={name} title={name} icon={MapPin} onPress={() => router.push('/inventory')} />)
        ) : (
          <AppText secondary>Площадки не назначены</AppText>
        )}
      </Section>

      <Section title="Разделы">
        <MenuItem title="Заявки" icon={ClipboardList} onPress={() => router.push('/requests')} badge={summary?.requestsInbox} />
        <MenuItem title="Перемещения" icon={Truck} onPress={() => router.push('/transfers')} />
        <MenuItem title="Остатки" icon={Boxes} onPress={() => router.push('/inventory')} />
        <MenuItem title="Отчёты" icon={FileBarChart} onPress={() => router.push('/reports')} />
        <MenuItem title="История операций" icon={History} onPress={() => router.push('/operations')} />
      </Section>

      <RecentOperations />
      <RecentNotifications />
    </>
  );
}

function AdminDashboard({ summary }: { summary: Summary }) {
  const audit = useQuery({ queryKey: queryKeys.audit({ preview: true }), queryFn: () => auditApi.list({ pageSize: 5 }) });
  return (
    <>
      <Section title="Снабжение">
        <View style={styles.tiles}>
          <StatTile label="Заявки к закупке" value={summary?.requestsInbox} icon={ShoppingCart} tone={summary?.requestsInbox ? 'warning' : 'default'} onPress={() => router.push({ pathname: '/requests', params: { tab: 'inbox' } })} />
          <StatTile label="Заказано, ждёт поставки" value={summary?.awaitingDelivery} icon={PackageCheck} onPress={() => router.push({ pathname: '/requests', params: { tab: 'all' } })} />
          {summary?.writeOffsToApprove ? (
            <StatTile label="Списания на согласовании" value={summary.writeOffsToApprove} icon={Trash2} tone="warning" onPress={() => router.push({ pathname: '/operations', params: { status: 'PENDING_APPROVAL' } })} />
          ) : null}
          {summary?.lowStockCount ? (
            <StatTile label="Ниже минимума" value={summary.lowStockCount} icon={Package} tone="danger" onPress={() => router.push({ pathname: '/inventory', params: { lowStock: '1' } })} />
          ) : null}
        </View>
      </Section>
      <View style={styles.tiles}>
        <StatTile label="Пользователи" value={summary?.usersCount} icon={Users} onPress={() => router.push('/admin/users')} />
        <StatTile label="Площадки / склады" value={summary ? `${summary.sitesCount ?? 0} / ${summary.warehousesCount ?? 0}` : undefined} icon={Warehouse} onPress={() => router.push('/admin/warehouses')} />
        <StatTile label="Товарные позиции" value={summary?.productsCount} icon={Package} onPress={() => router.push('/admin/products')} />
        <StatTile label="Операций сегодня" value={summary?.operationsToday} icon={History} onPress={() => router.push('/operations')} />
      </View>

      <Section title="Управление">
        <MenuItem title="Администрирование" subtitle="Пользователи, склады, номенклатура" icon={Settings} onPress={() => router.push('/admin')} />
        <MenuItem title="Остатки" icon={Boxes} onPress={() => router.push('/inventory')} />
        <MenuItem title="Отчёты и экспорт" icon={FileBarChart} onPress={() => router.push('/reports')} />
        <MenuItem title="Все операции" icon={History} onPress={() => router.push('/operations')} />
      </Section>

      <Section title="Последние события аудита" action={<Button title="Все" variant="ghost" compact onPress={() => router.push('/admin/audit')} />}>
        {(audit.data?.items ?? []).map((a) => (
          <MenuItem
            key={a.id}
            icon={ShieldCheck}
            title={a.action}
            subtitle={`${a.user?.fullName ?? 'Система'} · ${a.entityType} · ${formatDateTime(a.createdAt)}`}
            onPress={() => router.push('/admin/audit')}
          />
        ))}
        {audit.data && !audit.data.items.length ? <AppText secondary>Событий нет</AppText> : null}
      </Section>
    </>
  );
}

function RecentOperations() {
  const { data } = useQuery({
    queryKey: queryKeys.operations({ preview: true }),
    queryFn: () => operationsApi.list({ pageSize: 5 }),
  });
  return (
    <Section title="Последние операции" action={<Button title="Все" variant="ghost" compact onPress={() => router.push('/operations')} />}>
      {(data?.items ?? []).map((op) => (
        <OperationCard key={op.id} operation={op} onPress={() => router.push({ pathname: '/operations/details/[id]', params: { id: op.id } })} />
      ))}
      {data && !data.items.length ? <AppText secondary>Операций пока нет</AppText> : null}
    </Section>
  );
}

function RecentNotifications() {
  const { data } = useQuery({
    queryKey: [...queryKeys.notifications, 'preview'],
    queryFn: () => notificationsApi.list({ pageSize: 3, unreadOnly: true }),
  });
  if (!data?.items.length) return null;
  return (
    <Section title="Новые уведомления" action={<Button title="Все" variant="ghost" icon={Bell} compact onPress={() => router.push('/notifications')} />}>
      {data.items.map((n) => (
        <NotificationItem
          key={n.id}
          notification={n}
          onPress={() => {
            const href = entityRoute(n.entityType, n.entityId);
            router.push(href ?? '/notifications');
          }}
        />
      ))}
    </Section>
  );
}

function QuickAction(props: { title: string; icon: typeof Truck; onPress: () => void }) {
  return (
    <View style={styles.quickItem}>
      <Button title={props.title} icon={props.icon} onPress={props.onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  greeting: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  quickItem: { flexGrow: 1, flexBasis: '45%' },
});
