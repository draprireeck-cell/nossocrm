import type { Metadata } from 'next';
import MaterialsPage from '@/features/tag/materials/MaterialsPage';

export const metadata: Metadata = { title: 'Materiais | CRM TAG' };

export default function Materiais() {
  return <MaterialsPage />;
}
