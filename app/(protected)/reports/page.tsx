import type { Metadata } from 'next';
import ReportsPage from '@/features/reports/ReportsPage'

export const metadata: Metadata = { title: 'Relatórios | CRM TAG' };

export default function Reports() {
    return <ReportsPage />
}
