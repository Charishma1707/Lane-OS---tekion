'use client';

import { LogOut, Settings } from 'lucide-react';
import Link from 'next/link';
import { useT } from '@/lib/i18n/I18nProvider';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAuthStore } from '@/store/auth';
import { humanize } from '@/utils/format';

export function UserMenu({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const router = useRouter();
  const client = useQueryClient();
  const { user, logout } = useAuthStore();
  const t = useT();
  if (!user) return null;
  const initials = user.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-full focus-visible:outline-2" aria-label="Account menu">
        <Avatar className="size-9">
          <AvatarFallback className={tone === 'dark' ? 'bg-sidebar-border text-sidebar-foreground' : 'bg-primary text-primary-foreground'}>{initials}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <p className="font-medium">{user.name}</p>
          <p className="text-xs font-normal text-muted-foreground">{humanize(user.role)}, {user.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {user.role === 'CUSTOMER' && (
          <DropdownMenuItem asChild><Link href="/portal/settings"><Settings className="size-4" aria-hidden /> {t('portal.settings')}</Link></DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={() => {
            logout();
            client.clear();
            router.replace('/login');
          }}
        >
          <LogOut className="size-4" aria-hidden /> {t('common.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
