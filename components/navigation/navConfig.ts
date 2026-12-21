import type { ComponentType } from 'react';
import {
  Inbox,
  MessageSquare,
  KanbanSquare,
  Users,
  CheckSquare,
  MoreHorizontal,
  LayoutDashboard,
  Settings,
  User,
  UserSquare,
  Wallet,
  FolderOpen,
  ClipboardList,
} from 'lucide-react';

export type PrimaryNavId = 'boards' | 'contacts' | 'painel' | 'meus-leads' | 'activities' | 'more';

/** Perfis do CRM Tag Saúde (gestor = admin). Itens sem `roles` aparecem para todos. */
export type NavRole = 'admin' | 'secretaria' | 'vendedor';

export interface PrimaryNavItem {
  id: PrimaryNavId;
  label: string;
  /** Route to navigate. For "more", this is omitted because it opens a menu/sheet. */
  href?: string;
  icon: ComponentType<{ className?: string }>;
  roles?: NavRole[];
}

export const PRIMARY_NAV: PrimaryNavItem[] = [
  { id: 'contacts', label: 'Leads', href: '/contacts', icon: Users, roles: ['admin', 'secretaria'] },
  { id: 'boards', label: 'Régua', href: '/boards', icon: KanbanSquare, roles: ['admin', 'secretaria'] },
  { id: 'painel', label: 'Painel', href: '/painel', icon: UserSquare, roles: ['admin', 'vendedor'] },
  { id: 'meus-leads', label: 'Meus leads', href: '/meus-leads', icon: ClipboardList, roles: ['vendedor'] },
  { id: 'activities', label: 'Atividades', href: '/activities', icon: CheckSquare, roles: ['admin', 'secretaria'] },
  { id: 'more', label: 'Mais', icon: MoreHorizontal },
];

export type SecondaryNavId = 'meus-leads' | 'dashboard' | 'financeiro' | 'materiais' | 'inbox' | 'messaging' | 'settings' | 'profile';

export interface SecondaryNavItem {
  id: SecondaryNavId;
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  roles?: NavRole[];
}

/** Mirrors non-primary destinations available in the desktop sidebar/user menu. */
export const SECONDARY_NAV: SecondaryNavItem[] = [
  { id: 'meus-leads', label: 'Meus leads', href: '/meus-leads', icon: ClipboardList, roles: ['admin', 'secretaria'] },
  { id: 'dashboard', label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, roles: ['admin'] },
  { id: 'financeiro', label: 'Financeiro', href: '/financeiro', icon: Wallet, roles: ['admin'] },
  { id: 'materiais', label: 'Materiais', href: '/materiais', icon: FolderOpen, roles: ['admin', 'secretaria'] },
  { id: 'inbox', label: 'Inbox', href: '/inbox', icon: Inbox, roles: ['admin'] },
  { id: 'messaging', label: 'Mensagens', href: '/messaging', icon: MessageSquare, roles: ['admin'] },
  { id: 'settings', label: 'Configurações', href: '/settings', icon: Settings, roles: ['admin'] },
  { id: 'profile', label: 'Perfil', href: '/profile', icon: User },
];

/** Filtra itens de navegação pelo perfil (a proteção real está no banco). */
export function navForRole<T extends { roles?: NavRole[] }>(items: T[], role: string | null | undefined): T[] {
  const r = (role ?? 'vendedor') as NavRole;
  return items.filter((i) => !i.roles || i.roles.includes(r));
}
