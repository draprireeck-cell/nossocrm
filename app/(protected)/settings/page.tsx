import type { Metadata } from 'next';
import SettingsPage from '@/features/settings/SettingsPage'

export const metadata: Metadata = { title: 'Configurações | CRM TAG' };

export default function Settings() {
    return <SettingsPage />
}
