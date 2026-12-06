import type { Metadata } from 'next';
import SettingsPage from '@/features/settings/SettingsPage'

export const metadata: Metadata = { title: 'Integrações | TAG Klinik' };

export default function SettingsIntegracoes() {
  return <SettingsPage tab="integrations" />
}
