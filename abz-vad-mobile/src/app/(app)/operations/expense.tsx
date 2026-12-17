import { useLocalSearchParams } from 'expo-router';

import { RoleGuard } from '@/components/common/RoleGuard';
import { ExpenseForm } from '@/features/operations/StockOperationForm';

export default function ExpenseScreen() {
  const { productId, kind } = useLocalSearchParams<{ productId?: string; kind?: 'writeoff' }>();
  return (
    <RoleGuard permission="operation.expense">
      <ExpenseForm initialProductId={productId ? Number(productId) : undefined} writeOff={kind === 'writeoff'} />
    </RoleGuard>
  );
}
