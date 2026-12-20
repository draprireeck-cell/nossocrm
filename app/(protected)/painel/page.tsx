import type { Metadata } from 'next';
import { Suspense } from 'react';
import SellerPanelPage from '@/features/tag/seller-panel/SellerPanelPage';

export const metadata: Metadata = { title: 'Painel do vendedor | CRM Tag Saúde' };

export default function Painel() {
  return (
    <Suspense fallback={null}>
      <SellerPanelPage />
    </Suspense>
  );
}
