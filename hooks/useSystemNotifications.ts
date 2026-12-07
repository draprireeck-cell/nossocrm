import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useMemo } from 'react';

export type NotificationSource = 'system' | 'tag';

export interface SystemNotification {
    id: string;
    source?: NotificationSource;
    type: string; // 'SYSTEM_ALERT' | 'SYSTEM_INFO' | 'SYSTEM_WARNING' | 'SYSTEM_SUCCESS' etc
    title: string;
    message: string;
    timestamp: Date;
    actionLink?: string;
    severity: 'high' | 'medium' | 'low';
    readAt?: string | null;
}

/**
 * Hook React `useSystemNotifications` que encapsula uma lógica reutilizável.
 * @returns {{ notifications: { id: string; type: string; title: string; message: string; timestamp: Date; actionLink: string | undefined; severity: "low" | "medium" | "high"; readAt: string | null | undefined; }[]; count: number; hasHighSeverity: boolean; markAsRead: UseMutateFunction<...>; markAllAsRead: UseMutateFunction<...>...} Retorna um valor do tipo `{ notifications: { id: string; type: string; title: string; message: string; timestamp: Date; actionLink: string | undefined; severity: "low" | "medium" | "high"; readAt: string | null | undefined; }[]; count: number; hasHighSeverity: boolean; markAsRead: UseMutateFunction<...>; markAllAsRead: UseMutateFunction<...>...`.
 */
export const useSystemNotifications = () => {
    const { user } = useAuth();
    const queryClient = useQueryClient();

    const sb = supabase;

    const { data: notifications = [] } = useQuery({
        queryKey: ['system_notifications'],
        queryFn: async () => {
            if (!sb) return [];
            // Alertas do sistema + alertas da régua TAG (por destinatário, P11).
            const [sys, tag] = await Promise.all([
                sb.from('system_notifications').select('*').order('created_at', { ascending: false }).limit(20),
                sb.from('tag_notifications')
                    .select('id, alert_key, title, message, link, severity, read_at, created_at')
                    .order('created_at', { ascending: false })
                    .limit(30),
            ]);

            if (sys.error) throw sys.error;

            type NotificationRow = {
                id: string;
                type?: string;
                alert_key?: string;
                title: string;
                message: string;
                created_at: string;
                link?: string | null;
                severity: string;
                read_at?: string | null;
            };

            const toNotification = (n: NotificationRow, source: NotificationSource): SystemNotification => ({
                id: n.id,
                source,
                type: source === 'tag' ? `TAG_${(n.alert_key ?? 'ALERTA').toUpperCase()}` : (n.type ?? 'SYSTEM_INFO'),
                title: n.title,
                message: n.message,
                timestamp: new Date(n.created_at),
                actionLink: n.link ?? undefined,
                severity: n.severity as 'high' | 'medium' | 'low',
                readAt: n.read_at
            });

            // Se a migração de alertas ainda não foi aplicada, segue só com os do sistema.
            const tagRows = tag.error ? [] : (tag.data as NotificationRow[]);
            return [
                ...(sys.data as NotificationRow[]).map((n) => toNotification(n, 'system')),
                ...tagRows.map((n) => toNotification(n, 'tag')),
            ].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
        },
        enabled: !!user && !!sb,
        staleTime: 1000 * 60 * 5, // 5 minutes
        refetchInterval: 1000 * 60 * 5,
    });

    // Derived state
    const unreadCount = useMemo(() =>
        notifications.filter(n => !n.readAt).length
        , [notifications]);

    const hasHighSeverity = useMemo(() =>
        notifications.some(n => n.severity === 'high' && !n.readAt)
        , [notifications]);

    const tableFor = (id: string) =>
        notifications.find((n) => n.id === id)?.source === 'tag' ? 'tag_notifications' : 'system_notifications';

    // Mutation to mark as read
    const markAsRead = useMutation({
        mutationFn: async (id: string) => {
            if (!sb) throw new Error('Supabase não está configurado');
            const { error } = await sb
                .from(tableFor(id))
                .update({ read_at: new Date().toISOString() })
                .eq('id', id);
            if (error) throw error;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['system_notifications'] });
        }
    });

    const markAllAsRead = useMutation({
        mutationFn: async () => {
            if (!sb) throw new Error('Supabase não está configurado');
            const now = new Date().toISOString();
            const { error } = await sb
                .from('system_notifications')
                .update({ read_at: now })
                .is('read_at', null);
            if (error) throw error;
            if (notifications.some((n) => n.source === 'tag' && !n.readAt)) {
                const tag = await sb.from('tag_notifications').update({ read_at: now }).is('read_at', null);
                if (tag.error) throw tag.error;
            }
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['system_notifications'] });
        }
    });

    return {
        notifications,
        count: unreadCount,
        hasHighSeverity,
        markAsRead: markAsRead.mutate,
        markAllAsRead: markAllAsRead.mutate
    };
};
