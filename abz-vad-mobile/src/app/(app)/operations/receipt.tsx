import { useLocalSearchParams } from 'expo-router';

import { RoleGuard } from '@/components/common/RoleGuard';
import { ReceiptForm } from '@/features/operations/StockOperationForm';

export default function ReceiptScreen() {
  const { productId } = useLocalSearchParams<{ productId?: string }>();
  return (
    <RoleGuard permission="operation.receipt">
      <ReceiptForm initialProductId={productId ? Number(productId) : undefined} />
    </RoleGuard>
  );
}
