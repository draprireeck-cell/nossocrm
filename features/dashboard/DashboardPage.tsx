'use client'

import React, { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { appRole } from '@/lib/auth/roles';
import { PeriodFilterSelect } from '@/components/filters/PeriodFilterSelect';
import { GestorCockpit } from './cockpit/GestorCockpit';
import { MessagingMetricsSection } from './components/MessagingMetricsSection';
import { AIMetricsSection } from './components/AIMetricsSection';
import type { PeriodFilter } from './hooks/useDashboardMetrics';

/**
 * Dashboard (substitui a antiga "Visão Geral").
 * Painel em blocos para o gestor acompanhar tudo de uma vez; o vendedor e a
 * secretária veem a mesma tela, limitada ao que o RLS e o papel permitem.
 * Canais e IA ficam abaixo, só para o gestor.
 */
const DashboardPage: React.FC = () => {
  const { profile } = useAuth();
  const isGestor = appRole(profile?.role) === 'gestor';
  const [period, setPeriod] = useState<PeriodFilter>('this_month');

  return (
    <div className="max-w-[1500px] mx-auto">
      <GestorCockpit />
      {isGestor && (
        <div className="space-y-6 mt-2">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">Canais e IA</h2>
            <PeriodFilterSelect value={period} onChange={setPeriod} />
          </div>
          <MessagingMetricsSection period={period} />
          <AIMetricsSection />
        </div>
      )}
    </div>
  );
};

export default DashboardPage;
