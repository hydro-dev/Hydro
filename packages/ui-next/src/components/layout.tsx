import { useEffect, useMemo, useState } from 'react';
import { usePageData, useUserContext } from '../context/page-data';
import { brandName } from '../globals';
import { useBuildUrl } from '../hooks/use-build-url';
import { t } from '../i18n';
import { rootUserClass } from '../utils/user';
import {
  BookIcon, ChevronLeftIcon, FlagIcon, HomeIcon,
  LoginIcon, MenuIcon, SettingsIcon, TrophyIcon, UserIcon,
} from './icons';
import { Link } from './link';
import { Avatar } from './ui';

interface NavItem {
  key: string;
  route: string;
  label: string;
  icon: React.FC<React.SVGProps<SVGSVGElement>>;
  match: (pageName: string, template: string) => boolean;
}

const NAV: NavItem[] = [
  {
    key: 'home',
    route: 'homepage',
    label: t('Home'),
    icon: HomeIcon,
    match: (name, template) => name === 'homepage' || template === 'home_domain.html',
  },
  {
    key: 'problems',
    route: 'problem_main',
    label: t('Problems'),
    icon: BookIcon,
    match: (name, template) => name.startsWith('problem_') || template.startsWith('problem_'),
  },
  {
    key: 'contests',
    route: 'contest_main',
    label: t('Contests'),
    icon: TrophyIcon,
    match: (name, template) => name.startsWith('contest_') || template.startsWith('contest_'),
  },
  {
    key: 'records',
    route: 'record_main',
    label: t('Records'),
    icon: FlagIcon,
    match: (name, template) => name.startsWith('record_') || template.startsWith('record_'),
  },
];

const COLLAPSE_KEY = 'ui-next/sidebar-collapsed';

export default function DefaultLayout({ children }: React.PropsWithChildren) {
  const { name, template, url, args } = usePageData();
  const user = useUserContext() as any;
  const buildUrl = useBuildUrl();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      // ignore
    }
  }, [collapsed]);

  const active = useMemo(() => NAV.find((item) => item.match(name || '', template || ''))?.key, [name, template]);
  const legacyHref = useMemo(() => {
    try {
      const target = new URL(url || (window.location.pathname + window.location.search), window.location.origin);
      target.searchParams.set('ui', 'legacy');
      return `${target.pathname}${target.search}`;
    } catch {
      return '#';
    }
  }, [url]);
  const loggedIn = !!user?._id;
  const displayName = user?.displayName || user?.uname || '';

  return (
    <div className="hx-app">
      <header className="hx-topbar">
        <button
          type="button"
          className="hx-icon-btn hx-topbar-menu"
          onClick={() => setMobileOpen((value) => !value)}
          aria-label="menu"
        >
          <MenuIcon />
        </button>
        <Link to="homepage" className="hx-brand">
          <span className="hx-brand-mark" />
          <span>{brandName}</span>
        </Link>
        <div className="hx-topbar-right">
          {loggedIn ? (
            <>
              <Link to="home_messages" className="hx-top-link" title={t('Messages')}>消息</Link>
              <Link to="user_detail" params={{ uid: user._id }} className={`hx-top-user${rootUserClass(user)}`}>{displayName}</Link>
              <Link to="user_detail" params={{ uid: user._id }} className="hx-top-avatar" title={t('My Profile')}>
                <Avatar user={user} size={34} />
              </Link>
              <form method="post" action={buildUrl('user_logout')} className="hx-inline-form">
                <button type="submit" className="hx-top-link hx-top-logout">{t('Logout')}</button>
              </form>
            </>
          ) : (
            <>
              <Link to="user_login" className="hx-top-link">
                <LoginIcon className="hx-top-link-icon" />
                {t('Login')}
              </Link>
              <Link to="user_register" className="hx-btn hx-btn--primary hx-btn--sm">{t('Sign Up')}</Link>
            </>
          )}
        </div>
      </header>

      <div className={`hx-layout${mobileOpen ? ' is-mobile-open' : ''}`}>
        <aside className={`hx-sidebar${collapsed ? ' is-collapsed' : ''}`}>
          <button
            type="button"
            className="hx-sb-toggle"
            onClick={() => setCollapsed((value) => !value)}
            title={collapsed ? '展开侧栏' : '收起侧栏'}
          >
            <ChevronLeftIcon />
          </button>
          <nav className="hx-sidebar-nav">
            {NAV.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.key}
                  to={item.route}
                  className={`hx-sidebar-link${active === item.key ? ' is-active' : ''}`}
                  onClick={() => setMobileOpen(false)}
                  title={item.label}
                >
                  <Icon className="hx-sidebar-icon" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="hx-sidebar-bottom">
            {args.uiHints?.canManageUsers ? (
              <a
                href={buildUrl('manage_user_priv')}
                className={`hx-sidebar-link${name === 'manage_user_priv' ? ' is-active' : ''}`}
                title={t('User Management')}
              >
                <SettingsIcon className="hx-sidebar-icon" />
                <span>{t('User Management')}</span>
              </a>
            ) : null}
            {loggedIn ? (
              <Link to="user_detail" params={{ uid: user._id }} className="hx-sidebar-link" title={t('My Profile')}>
                <UserIcon className="hx-sidebar-icon" />
                <span>{t('My Profile')}</span>
              </Link>
            ) : null}
          </div>
        </aside>

        <main className="hx-main">
          {children}
          <footer className="hx-footer">
            <span className="hx-footer-copy">
              Powered by <a href="https://hydro.js.org" target="_blank" rel="noreferrer">Hydro</a>, Modified by {brandName}
            </span>
            <a href={legacyHref}>{t('Open classic UI')}</a>
          </footer>
        </main>
      </div>
    </div>
  );
}
