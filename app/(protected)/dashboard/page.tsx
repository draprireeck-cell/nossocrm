import type { Metadata } from 'next';
import DashboardHome from '@/features/tag/dashboard/DashboardHome';

export const metadata: Metadata = { title: 'Dashboard | CRM Tag Saúde' };

export default function Dashboard() {
  return <DashboardHome />;
}
