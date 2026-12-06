import type { Metadata } from 'next';
import SettingsPage from '@/features/settings/SettingsPage'

export const metadata: Metadata = { title: 'IA – Configurações | TAG Klinik' };

export default function SettingsAI() {
  return <SettingsPage tab="ai" />
}
