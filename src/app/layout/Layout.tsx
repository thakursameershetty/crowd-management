import { BrandMark } from '@/shared/ui/BrandMark';
import { DashboardSkeleton, EntriesSkeleton } from '@/shared/ui/PageSkeleton';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/modules/auth';
import { SitePicker, useSite } from '@/modules/sites';
import { formatDayLabel } from '@/shared/lib/format';
import { AlertsPanel, useAlertPrefs, useRealtime } from '@/modules/realtime';
import {
  BellIcon,
  BookTextIcon,
  LayoutGridIcon,
  LogoutIcon,
  MenuIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  type AnimatedIcon,
} from '@/shared/icons/animated';
import { AnimatedIconButton } from '@/shared/icons/AnimatedIconButton';
import { useIconAnimation } from '@/shared/icons/useIconAnimation';
import { useMediaQuery } from '@/shared/hooks/useMediaQuery';
import { ErrorState } from '@/shared/ui/StateViews';
import { DatePicker } from '@/shared/ui/DatePicker';
import { DATA_SOURCE } from '@/core/config';
import { useSavedDataUpdating } from '@/shared/hooks/useAsync';

const COLLAPSE_KEY = 'cms.sidebarCollapsed';

/**
 * Publishes the sticky top bar's real height as --topbar-h, so things that
 * stick under it (the visitor log's column headers) sit flush against it
 * even when its controls wrap onto a second line.
 */
function trackTopbarHeight(el: HTMLElement | null) {
  if (!el) return;
  const set = () => document.documentElement.style.setProperty('--topbar-h', `${el.offsetHeight}px`);
  set();
  const ro = new ResizeObserver(set);
  ro.observe(el);
  return () => ro.disconnect(); // React 19: a callback ref's cleanup
}

const NAV: { to: string; label: string; icon: AnimatedIcon }[] = [
  { to: '/dashboard', label: 'Overview', icon: LayoutGridIcon },
  { to: '/entries', label: 'Visitor log', icon: BookTextIcon },
  { to: '/alerts', label: 'Alerts', icon: BellIcon },
];

/** A nav link whose animated icon plays while the whole link is hovered or focused. */
function NavItem({ to, label, icon: Icon, collapsed, onNavigate, badge }: (typeof NAV)[number] & { collapsed: boolean; onNavigate: () => void; badge?: number }) {
  const anim = useIconAnimation();
  return (
    <NavLink
      to={to}
      className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
      onClick={onNavigate}
      aria-label={collapsed ? label : undefined}
      data-tooltip={label}
      {...anim.trigger}
    >
      <Icon {...anim.icon} size={20} />
      <span>{label}</span>
      {badge ? <span className="nav-link__badge" aria-label={`${badge} unread`}>{badge > 99 ? '99+' : badge}</span> : null}
    </NavLink>
  );
}

const TITLES: Record<string, string> = {
  '/dashboard': 'Overview',
  '/entries': 'Visitor log',
  '/alerts': 'Alerts',
  '/profile': 'Profile',
};

export function Layout() {
  const { user, logout } = useAuth();
  const isProfile = useLocation().pathname === '/profile';
  // a visitor's history is per site and per period of its own: no site or date pickers
  const isPerson = useLocation().pathname.startsWith('/entries/person/');
  const noPickers = isProfile || isPerson;
  // alerts are live, not per day: the site picker stays (for "this site only"), the date goes
  const savedUpdating = useSavedDataUpdating();
  const isAlerts = useLocation().pathname === '/alerts';
  const { unread } = useRealtime();
  // the header's "pocket" shadow shows once the page has scrolled under it
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      setScrolled(window.scrollY > 4);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  // alerts can be turned off in Profile: then there is no Alerts page to link to
  const { enabled: alertsOn } = useAlertPrefs();
  const nav = alertsOn ? NAV : NAV.filter((n) => n.to !== '/alerts');
  const { sites, site, date, setDate, today, loading, error, reload } = useSite();
  const { pathname } = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const [collapsedPref, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  // Phones use a full-width slide-out drawer, so "collapsed" only applies on larger screens.
  const isPhone = useMediaQuery('(max-width: 900px)');
  const collapsed = collapsedPref && !isPhone;
  const brandToggle = useIconAnimation();

  const toggleCollapsed = () =>
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      return !c;
    });

  // "[" toggles the sidebar (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey || el.closest('input, textarea, [contenteditable="true"]')) return;
      setCollapsed((c) => {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
        return !c;
      });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={`shell ${navOpen ? 'shell--nav-open' : ''} ${collapsed ? 'shell--collapsed' : ''}`}>
      <aside className="sidebar" aria-label="Main navigation">
        <div className="sidebar__top">
          {collapsed ? (
            /* Collapsed: the logo is the expand button — on hover or focus the
               mark gives way to the "open panel" icon in the same spot. */
            <button
              type="button"
              className="brand-toggle"
              onClick={toggleCollapsed}
              aria-label="Expand sidebar"
              aria-expanded={false}
              data-tooltip="Expand  ["
              {...brandToggle.trigger}
            >
              <span className="brand__mark brand-toggle__mark" aria-hidden>
                <BrandMark />
              </span>
              <span className="brand-toggle__icon" aria-hidden>
                <PanelLeftOpenIcon {...brandToggle.icon} size={20} />
              </span>
            </button>
          ) : (
            <>
              <div className="brand">
                <span className="brand__mark" aria-hidden>
                  <BrandMark />
                </span>
                <span className="brand__name">
                  Crowd<span>Management</span>
                </span>
              </div>
              {/* quiet until the sidebar is hovered or the button is focused */}
              <AnimatedIconButton
                icon={PanelLeftCloseIcon}
                className="icon-btn icon-btn--sm icon-btn--ghost sidebar__toggle"
                onClick={toggleCollapsed}
                aria-label="Collapse sidebar"
                aria-expanded
                data-tooltip="Collapse  ["
              />
            </>
          )}
        </div>
        <p className="sidebar__section">
          <span>Monitor</span>
        </p>
        <nav>
          {nav.map((n) => (
            <NavItem key={n.to} {...n} collapsed={collapsed} onNavigate={() => setNavOpen(false)} badge={n.to === '/alerts' ? unread : undefined} />
          ))}
        </nav>
        <div className="sidebar__foot">
          <div className="user">
            {/* name and avatar open the Profile page; sign-out stays one click away */}
            <NavLink to="/profile" className="user__link" onClick={() => setNavOpen(false)} aria-label="Profile and data source" title="Profile">
              <span className="user__avatar" aria-hidden>{(user?.name || user?.email || '?')[0].toUpperCase()}</span>
              <div className="user__meta">
                <strong>{user?.name || 'User'}</strong>
                <span>{user?.email}</span>
              </div>
            </NavLink>
            <AnimatedIconButton
              icon={LogoutIcon}
              className="icon-btn icon-btn--sm icon-btn--ghost user__logout"
              onClick={() => logout()}
              aria-label="Log out"
              data-tooltip="Log out"
            />
          </div>
        </div>
      </aside>
      {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} aria-hidden />}

      <div className="main">
        <header className="topbar" ref={trackTopbarHeight} data-scrolled={scrolled || undefined}>
          <AnimatedIconButton
            icon={MenuIcon}
            size={20}
            className="icon-btn topbar__menu"
            aria-label="Open navigation"
            onClick={() => setNavOpen(true)}
          />
          <div className="topbar__titles">
            <div className="topbar__title-row">
              <h1 className="topbar__title">{isPerson ? 'Visit history' : (TITLES[pathname] ?? 'Crowd Management')}</h1>
              {/* simulated numbers must never pass for live ones: say so on every page */}
              {DATA_SOURCE === 'mock' && (
                <NavLink
                  to="/profile"
                  className="demo-chip"
                  title="You're viewing simulated demo data, not the live venue feed. Switch to the live API in Profile."
                  aria-label="Demo data is on: simulated, not live. Open Profile to switch to the live API."
                >
                  <span>Demo<span className="demo-chip__more"> data</span></span>
                </NavLink>
              )}
              {/* saved numbers from the last visit are showing while fresh ones load */}
              {savedUpdating && (
                <NavLink
                  to="/profile"
                  className="saved-chip"
                  role="status"
                  title="Showing the numbers saved from your last visit while the latest ones load. Turn this off in Profile."
                  aria-label="Showing saved data while the latest loads. Open Profile to change this."
                >
                  <span className="spinner spinner--xs" aria-hidden />
                  <span>Updating<span className="demo-chip__more"> saved data</span></span>
                </NavLink>
              )}
            </div>
            {isAlerts ? (
              <p className="topbar__subtitle">Needs attention · live</p>
            ) : site && !isProfile && (
              <p className="topbar__subtitle">
                {site.city}, {site.country}
                {isPerson ? ` · ${site.name}` : ` · ${formatDayLabel(date, today)}`}
              </p>
            )}
          </div>

          {/* the bell keeps the top-right corner; on phones the pickers wrap below the title */}
          <div className="topbar__alerts">
            <AlertsPanel />
            {/* phones: profile and settings one tap away (on larger screens the sidebar's account card does this) */}
            <NavLink to="/profile" className="topbar__me" aria-label="Profile and settings" title="Profile and settings">
              {(user?.name || user?.email || '?')[0].toUpperCase()}
            </NavLink>
          </div>
          {!noPickers && site && (
            <div className="topbar__controls">
              {sites.length > 0 && <SitePicker />}
              {!isAlerts && <DatePicker value={date} onChange={setDate} max={today} today={today} timezone={site.timezone} placeLabel={site.city} />}
            </div>
          )}
        </header>

        <main className="content">
          {/* the profile needs no site: never hold it behind the site list */}
          {isProfile ? (
            <Outlet />
          ) : loading ? (
            // the page's own outline while the site list loads
            pathname.startsWith('/entries') ? <EntriesSkeleton /> : <DashboardSkeleton />
          ) : error ? (
            <ErrorState message={`Could not load sites: ${error}`} onRetry={reload} />
          ) : !site ? (
            <ErrorState message="No sites are available for this account." />
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}
