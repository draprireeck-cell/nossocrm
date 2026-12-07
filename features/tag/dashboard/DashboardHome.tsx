'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import TagDashboardPage from './TagDashboardPage';
import { Loading } from '../components/ui';

/**
 * Tela inicial por perfil: gestor → Dashboard; vendedor → Painel do vendedor;
 * secretária → Leads.
 */
export default function DashboardHome() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const role = profile?.role;

  useEffect(() => {
    if (role === 'vendedor') router.replace('/painel');
    else if (role === 'secretaria') router.replace('/contacts');
  }, [role, router]);

  if (loading || !profile || role !== 'admin') return <Loading />;
  return <TagDashboardPage />;
}
