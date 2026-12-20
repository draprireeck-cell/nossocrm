import type { Metadata } from 'next';
import { ProfilePage } from '@/features/profile/ProfilePage'

export const metadata: Metadata = { title: 'Perfil | CRM Tag Saúde' };

export default function Profile() {
    return <ProfilePage />
}
