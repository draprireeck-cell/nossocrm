import type { Metadata } from 'next';
import MyLeadsPage from '@/features/tag/lead-queue/MyLeadsPage';

export const metadata: Metadata = { title: 'Meus leads | CRM Tag Saúde' };

export default function MeusLeads() {
  return <MyLeadsPage />;
}
