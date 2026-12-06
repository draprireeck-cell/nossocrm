import type { Metadata } from 'next';
import DashboardPage from '@/features/dashboard/DashboardPage'

export const metadata: Metadata = { title: 'Dashboard | TAG Klinik' };

export default function Dashboard() {
    return <DashboardPage />
}
