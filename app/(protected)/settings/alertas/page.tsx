import type { Metadata } from 'next';
import SettingsPage from '@/features/settings/SettingsPage'

export const metadata: Metadata = { title: 'Alertas | CRM TAG' };

export default function SettingsAlerts() {
  return <SettingsPage tab="alerts" />
}
