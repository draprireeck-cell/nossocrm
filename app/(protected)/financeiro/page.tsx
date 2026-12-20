import type { Metadata } from 'next';
import FinancePage from '@/features/tag/finance/FinancePage';

export const metadata: Metadata = { title: 'Financeiro | CRM Tag Saúde' };

export default function Financeiro() {
  return <FinancePage />;
}
