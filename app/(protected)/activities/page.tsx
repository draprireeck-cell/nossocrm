import type { Metadata } from 'next';
import { ActivitiesPage } from '@/features/activities/ActivitiesPage'

export const metadata: Metadata = { title: 'Atividades | CRM TAG' };

export default function Activities() {
    return <ActivitiesPage />
}
