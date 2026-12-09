'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, FilePlus2, LayoutDashboard, LogOut, PackageCheck, Shield, Sparkles, } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { ThemeToggle } from '@/components/ThemeProvider';
import { createClientOrNull } from '@/lib/supabase/client';
import { cn } from '@/components/ui/primitives';

export function AppChrome({ children }) {
    const pathname = usePathname();
    const router = useRouter();
    const isPublicPage = pathname === '/' || pathname === '/login';
    const [userEmail, setUserEmail] = useState(null);
    const [userName, setUserName] = useState(null);
    const [avatarUrl, setAvatarUrl] = useState(null);
    const [role, setRole] = useState('user');
    const [unreadCount, setUnreadCount] = useState(0);
    useEffect(() => {
        const supabase = createClientOrNull();
        if (!supabase)
            return;
        let active = true;
        let latestRun = 0;
        let activeChannel = null;
        async function loadUser() {
            if (!supabase)
                return;
            const myRun = ++latestRun;
            if (activeChannel) {
                const channelToRemove = activeChannel;
                activeChannel = null;
                await supabase.removeChannel(channelToRemove);
            }
            const { data, error } = await supabase.auth.getUser();
            if (!active || myRun !== latestRun)
                return;
            if (error || !data.user) {
                setUserEmail(null);
                setUserName(null);
                setAvatarUrl(null);
                setRole('user');
                setUnreadCount(0);
                return;
            }
            const currentUser = data.user;
            setUserEmail(currentUser.email ?? 'User');
            const [{ data: profile }, { count }] = await Promise.all([
                supabase
                    .from('profiles')
                    .select('role, full_name, avatar_url')
                    .eq('id', currentUser.id)
                    .maybeSingle(),
                supabase
                    .from('notifications')
                    .select('id', { count: 'exact', head: true })
                    .eq('user_id', currentUser.id)
                    .eq('is_read', false),
            ]);
            if (!active || myRun !== latestRun)
                return;
            setRole(profile?.role === 'admin' ? 'admin' : 'user');
            setUserName(profile?.full_name ?? currentUser.email?.split('@')[0] ?? 'User');
            setAvatarUrl(profile?.avatar_url ?? null);
            setUnreadCount(count ?? 0);
            const channelTopic = `chrome-notifs-${currentUser.id}-${crypto.randomUUID()}`;
            activeChannel = supabase
                .channel(channelTopic)
                .on('postgres_changes', {
                event: '*',
                schema: 'public',
                table: 'notifications',
                filter: `user_id=eq.${currentUser.id}`,
            }, () => {
                supabase
                    .from('notifications')
                    .select('id', { count: 'exact', head: true })
                    .eq('user_id', currentUser.id)
                    .eq('is_read', false)
                    .then(({ count: nextCount }) => {
                    if (active)
                        setUnreadCount(nextCount ?? 0);
                });
            })
                .subscribe();
        }
        loadUser();
        const { data: authSub } = supabase.auth.onAuthStateChange(() => {
            loadUser();
        });
        return () => {
            active = false;
            latestRun++;
            authSub.subscription.unsubscribe();
            if (activeChannel) {
                const channelToRemove = activeChannel;
                activeChannel = null;
                supabase.removeChannel(channelToRemove);
            }
        };
    }, []);
    const handleSignOut = async () => {
        const supabase = createClientOrNull();
        if (supabase)
            await supabase.auth.signOut();
        setUserEmail(null);
        router.push('/login');
        router.refresh();
    };
    const navLinks = [
        { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { href: '/report/lost', label: 'Report Lost', icon: FilePlus2 },
        { href: '/report/found', label: 'Report Found', icon: PackageCheck },
        { href: '/matches', label: 'My Matches', icon: Sparkles },
        { href: '/notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
        ...(role === 'admin' ? [{ href: '/admin', label: 'Admin', icon: Shield }] : []),
    ];
    const initials = (userName || userEmail || 'U').slice(0, 2).toUpperCase();

    // 1. Before Sign-In Navbar (public visitor shell on `/` or `/login` when logged out)
    if (isPublicPage && !userEmail) {
        const beforeSignInLinks = [
            { href: '/', label: 'Home' },
            { href: '/#how-it-works', label: 'How It Works' },
            { href: '/#agents', label: 'AI Agents' },
        ];
        return (<div className="flex min-h-screen flex-col bg-surface-canvas text-ink-primary">
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-brand-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white">
          Skip to main content
        </a>
        <header className="sticky top-0 z-40 border-b border-line-subtle bg-surface-card/90 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <BrandLogo href="/"/>

            <nav aria-label="Before sign-in navigation" className="hidden items-center gap-1 md:flex">
              {beforeSignInLinks.map((item) => (<Link key={item.href} href={item.href} className={cn('rounded-control px-3 py-2 text-sm font-medium transition-colors', pathname === item.href
                    ? 'bg-brand-primary/10 text-brand-primary'
                    : 'text-ink-secondary hover:bg-surface-muted hover:text-ink-primary')}>
                  {item.label}
                </Link>))}
            </nav>

            <div className="flex items-center gap-2 sm:gap-3">
              <ThemeToggle />
              <Link href="/login" className="hidden h-10 items-center rounded-control border border-line-subtle bg-surface-card px-4 text-sm font-medium text-ink-primary transition hover:bg-surface-muted sm:inline-flex">
                Sign In
              </Link>
              <Link href="/login" className="inline-flex h-10 items-center rounded-control bg-brand-primary px-3.5 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-primaryHover sm:px-4">
                Get Started
              </Link>
            </div>
          </div>

          <nav aria-label="Mobile before sign-in navigation" className="flex items-center gap-1 overflow-x-auto border-t border-line-subtle px-4 py-2 md:hidden">
            {beforeSignInLinks.map((item) => (<Link key={item.href} href={item.href} className="shrink-0 rounded-control px-2.5 py-1 text-xs font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink-primary">
                {item.label}
              </Link>))}
            <Link href="/login" className="shrink-0 rounded-control px-2.5 py-1 text-xs font-medium text-brand-primary hover:bg-surface-muted sm:hidden">
              Sign In
            </Link>
          </nav>
        </header>
        <main id="main-content" className="flex-1">{children}</main>
        <footer className="border-t border-line-subtle bg-surface-card py-8">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-ink-muted sm:flex-row sm:px-6 lg:px-8">
            <p>© {new Date().getFullYear()} FindIt AI — Lost Items. Found Connections.</p>
            <p>Supabase PostgreSQL + pgvector · Google Gemini · Next.js</p>
          </div>
        </footer>
      </div>);
    }

    // 2. After Sign-In Top Navbar on public landing page (`/`) when authenticated
    if (isPublicPage && userEmail) {
        return (<div className="flex min-h-screen flex-col bg-surface-canvas text-ink-primary">
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-brand-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white">
          Skip to main content
        </a>
        <header className="sticky top-0 z-40 border-b border-line-subtle bg-surface-card/90 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <BrandLogo href="/dashboard"/>

            <nav aria-label="After sign-in navigation" className="hidden items-center gap-1 lg:flex">
              {navLinks.map((item) => {
                const active = pathname === item.href;
                return (<Link key={item.href} href={item.href} className={cn('rounded-control px-3 py-2 text-sm font-medium transition-colors', active
                        ? 'bg-brand-primary/10 text-brand-primary'
                        : 'text-ink-secondary hover:bg-surface-muted hover:text-ink-primary')}>
                    {item.label}
                  </Link>);
            })}
            </nav>

            <div className="flex items-center gap-2.5 sm:gap-3">
              <ThemeToggle />

              <Link href="/notifications" className="relative inline-flex h-9 w-9 items-center justify-center rounded-control border border-line-subtle bg-surface-card text-ink-secondary hover:bg-surface-muted hover:text-ink-primary" aria-label="Notifications">
                <Bell className="h-4 w-4"/>
                {unreadCount > 0 && (<span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-brand-primary text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>)}
              </Link>

              <Link href="/dashboard" className="flex items-center gap-2 rounded-full border border-line-subtle bg-surface-card py-1 pl-1 pr-3">
                {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUrl} alt={userName ?? 'User avatar'} className="h-7 w-7 rounded-full object-cover"/>) : (<div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-primary text-xs font-bold text-white">
                    {initials}
                  </div>)}
                <span className="hidden max-w-[120px] truncate text-xs font-medium text-ink-primary sm:block">
                  {userName}
                </span>
              </Link>

              <button type="button" onClick={handleSignOut} className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line-subtle bg-surface-card px-3 text-xs font-medium text-ink-secondary transition hover:bg-status-error/10 hover:text-status-error">
                <LogOut className="h-3.5 w-3.5"/>
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>

          <nav aria-label="Mobile after sign-in navigation" className="flex items-center gap-1 overflow-x-auto border-t border-line-subtle px-4 py-2 lg:hidden">
            {navLinks.map((item) => (<Link key={item.href} href={item.href} className="shrink-0 rounded-control px-2.5 py-1 text-xs font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink-primary">
                {item.label}
              </Link>))}
          </nav>
        </header>
        <main id="main-content" className="flex-1">{children}</main>
        <footer className="border-t border-line-subtle bg-surface-card py-8">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-ink-muted sm:flex-row sm:px-6 lg:px-8">
            <p>© {new Date().getFullYear()} FindIt AI — Lost Items. Found Connections.</p>
            <p>Supabase PostgreSQL + pgvector · Google Gemini · Next.js</p>
          </div>
        </footer>
      </div>);
    }
    return (<div className="flex min-h-screen bg-surface-canvas text-ink-primary">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-line-subtle bg-surface-card md:flex md:flex-col md:justify-between">
        <div className="sticky top-0 flex h-screen flex-col justify-between p-4">
          <div>
            <div className="mb-8 px-2 pt-1">
              <BrandLogo href="/dashboard"/>
            </div>

            <nav className="space-y-1" aria-label="Workspace navigation">
              {navLinks.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href ||
                (item.href !== '/dashboard' && pathname.startsWith(item.href));
            return (<Link key={item.href} href={item.href} className={cn('flex items-center justify-between rounded-control px-3 py-2.5 text-sm font-medium transition-colors', active
                    ? 'bg-brand-primary text-white shadow-soft'
                    : 'text-ink-secondary hover:bg-surface-muted hover:text-ink-primary')}>
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0"/>
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (<span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', active ? 'bg-white/20 text-white' : 'bg-brand-primary text-white')}>
                        {item.badge}
                      </span>)}
                  </Link>);
        })}
            </nav>
          </div>

          {userEmail && (<div className="border-t border-line-subtle pt-4">
              <button type="button" onClick={handleSignOut} className="flex w-full items-center gap-2.5 rounded-control px-3 py-2.5 text-sm font-medium text-ink-secondary transition hover:bg-status-error/10 hover:text-status-error">
                <LogOut className="h-4 w-4"/>
                Sign Out
              </button>
            </div>)}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line-subtle bg-surface-card/90 px-4 backdrop-blur-md sm:px-6">
          <div className="md:hidden">
            <BrandLogo href="/dashboard"/>
          </div>
          <div className="hidden text-sm font-medium text-ink-muted md:block lg:hidden">
            FindIt AI Workspace
          </div>
          <nav aria-label="Workspace top navigation" className="hidden items-center gap-1 lg:flex">
            {navLinks.map((item) => {
            const active = pathname === item.href ||
                (item.href !== '/dashboard' && pathname.startsWith(item.href));
            return (<Link key={item.href} href={item.href} className={cn('rounded-control px-3 py-1.5 text-sm font-medium transition-colors', active
                    ? 'bg-brand-primary/10 text-brand-primary'
                    : 'text-ink-secondary hover:bg-surface-muted hover:text-ink-primary')}>
                  {item.label}
                </Link>);
        })}
          </nav>

          <div className="flex items-center gap-3">
            <ThemeToggle />

            <Link href="/notifications" className="relative inline-flex h-9 w-9 items-center justify-center rounded-control border border-line-subtle bg-surface-card text-ink-secondary hover:bg-surface-muted hover:text-ink-primary" aria-label="Notifications">
              <Bell className="h-4 w-4"/>
              {unreadCount > 0 && (<span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-brand-primary text-[10px] font-bold text-white">
                  {unreadCount}
                </span>)}
            </Link>

            {userEmail ? (<div className="flex items-center gap-2.5 rounded-full border border-line-subtle bg-surface-card py-1 pl-1 pr-3">
                {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt={userName ?? 'User avatar'} className="h-7 w-7 rounded-full object-cover"/>) : (<div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-primary text-xs font-bold text-white">
                    {initials}
                  </div>)}
                <span className="hidden max-w-[140px] truncate text-xs font-medium text-ink-primary sm:block">
                  {userName}
                </span>
              </div>) : (<Link href="/login" className="inline-flex h-9 items-center rounded-control bg-brand-primary px-3.5 text-xs font-semibold text-white">
                Sign In
              </Link>)}
          </div>
        </header>

        <main id="main-content" className="flex-1">{children}</main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav aria-label="Mobile navigation" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line-subtle bg-surface-card/95 px-1 py-1.5 backdrop-blur-md md:hidden">
        {navLinks.slice(0, 5).map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href ||
                (item.href !== '/dashboard' && pathname.startsWith(item.href));
            return (<Link key={item.href} href={item.href} className={cn('relative flex flex-col items-center justify-center gap-0.5 rounded-control py-1 text-[10px] font-medium', active ? 'text-brand-primary' : 'text-ink-muted')}>
              <Icon className="h-4 w-4"/>
              <span className="truncate">{item.label.replace('Report ', '').replace('My ', '')}</span>
              {typeof item.badge === 'number' && item.badge > 0 && (<span className="absolute right-3 top-0.5 h-2 w-2 rounded-full bg-brand-primary"/>)}
            </Link>);
        })}
      </nav>
    </div>);
}
