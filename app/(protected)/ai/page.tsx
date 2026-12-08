import type { Metadata } from 'next';
import { AIHubPage } from '@/features/ai-hub/AIHubPage'

export const metadata: Metadata = { title: 'AI Hub | CRM TAG' };

export default function AIHub() {
    return <AIHubPage />
}
