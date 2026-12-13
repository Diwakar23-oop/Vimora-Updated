import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { storefrontName } from './storefront-brand';
import { Link, router, usePage } from '@inertiajs/react';
import { Activity, BarChart3, Bell, ChevronDown, ExternalLink, Image, KeyRound, Layers, LayoutDashboard,
  LogOut, Mail, Menu, MessageSquare, Package, PanelLeftClose, PanelLeftOpen, Settings, Shield, ShoppingBag, Tags, Users, X } from 'lucide-react';
import type { Shared } from './types';
import './admin-workspace.css';

const sections = [
  { entries: [['/admin?tab=Overview', 'Dashboard', LayoutDashboard, 'dashboard.view']] },
  { name: 'Catalogue', entries: [
    ['/admin?tab=Products', 'Products', Package, 'products.view'], ['/system?tab=categories', 'Categories', Tags, 'system.manage'],
    ['/system?tab=reviews', 'Reviews', MessageSquare, 'system.manage'],
  ] },
  { name: 'Sales', entries: [
    ['/system?tab=users', 'Customers & users', Users, 'system.manage'],
    ['/system?tab=enquiries', 'Enquiries', MessageSquare, 'system.manage'],
    ['/admin?tab=Orders', 'Orders', ShoppingBag, 'orders.view'],
    ['/system?tab=coupons', 'Coupons', Tags, 'system.manage'],
  ] },
  { name: 'Insights', entries: [['/admin?tab=Analytics', 'Analytics', BarChart3, 'dashboard.view']] },
  { name: 'Storefront', entries: [
    ['/system?tab=banners', 'Hero Banners', Image, 'system.manage'], ['/system?tab=collections', 'Collections', Layers, 'system.manage'],
    ['/system?tab=settings', 'Store Settings', Settings, 'system.manage'],
  ] },
  { name: 'Administration', entries: [
    ['/system', 'System Health', Activity, 'system.manage'], ['/system?tab=roles', 'Roles', Shield, 'system.manage'],
    ['/system?tab=activity', 'Activity', Activity, 'system.manage'], ['/system?tab=sessions', 'Sessions', KeyRound, 'system.manage'],
    ['/system?tab=jobs', 'Email Jobs', Mail, 'system.manage'],
  ] },
  { entries: [['/account', 'My account', Users, null]] },
] as const;

interface Notification {
  id: string;
  name: string;
  subject: string;
  readAt: string | null;
}

function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return <Link href="/admin" className={`adm-brand${collapsed ? ' collapsed' : ''}`} aria-label={storefrontName + " dashboard"}>
    <span className="adm-brand-mark" aria-hidden="true">V</span>
    {!collapsed && <span><strong>{storefrontName}</strong><small>Store Manager</small></span>}
  </Link>;
}

export default function AdminWorkspace({ children }: { children: ReactNode }) {
  const { component, props: { auth, tab }, url } = usePage<Shared & { tab?: string }>();
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('vimora.admin.collapsed') === '1'; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menu, setMenu] = useState<'profile' | 'notifications' | null>(null);
  const [notifications, setNotifications] = useState<{ unread: number; recent: Notification[] }>();
  const [noticeError, setNoticeError] = useState('');
  const drawer = useRef<HTMLDialogElement>(null);
  const menus = useRef<HTMLDivElement>(null);
  const notificationsAt = useRef(0);
  const isSuper = auth?.permissions.includes('system.manage');
  const groups = sections.map(group => ({ ...group, entries: group.entries.filter(entry => entry[3] ? auth?.permissions.includes(entry[3]) : auth?.permissions.length) }));
  const activeHref = component === 'AdminAccount' ? '/account' : component === 'System' ? (tab === 'overview' ? '/system' : '/system?tab=' + tab) : '/admin?tab=' + tab;
  const title = groups.flatMap(group => group.entries).find(([href]) => href === activeHref)?.[1] || 'Dashboard';

  useEffect(() => {
    try { localStorage.setItem('vimora.admin.collapsed', collapsed ? '1' : '0'); } catch {}
  }, [collapsed]);

  useEffect(() => { setMobileOpen(false); setMenu(null); }, [url]);
  useEffect(() => router.on('before', ({ detail: { visit } }) => {
    if (visit.method !== 'get') router.flushByCacheTags('admin');
  }), []);
  useEffect(() => {
    if (mobileOpen && !drawer.current?.open) drawer.current?.showModal();
    if (!mobileOpen && drawer.current?.open) drawer.current.close();
  }, [mobileOpen]);

  useEffect(() => {
    if (!menu) return;
    const outside = (event: PointerEvent) => { if (!menus.current?.contains(event.target as Node)) setMenu(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [menu]);

  useEffect(() => {
    if (!isSuper || Date.now() - notificationsAt.current < (menu === 'notifications' ? 5_000 : 30_000)) return;
    const controller = new AbortController();
    fetch('/api/admin/owner/notifications', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Could not load notifications.');
        return response.json();
      })
      .then(data => { notificationsAt.current = Date.now(); setNotifications(data); setNoticeError(''); })
      .catch(error => { if (!controller.signal.aborted) setNoticeError(error.message); });
    return () => controller.abort();
  }, [isSuper, url, menu === 'notifications']);

  async function markAllRead() {
    try {
      const response = await fetch('/api/admin/owner/notifications/read-all', { method: 'POST' });
      if (!response.ok) throw new Error();
      setNotifications(await response.json());
      notificationsAt.current = Date.now();
      setNoticeError('');
    } catch {
      setNoticeError('Could not mark notifications as read.');
    }
  }

  function navigation(compact: boolean, mobile = false) {
    return <div className={`adm-sidebar-inner${compact ? ' collapsed' : ''}`}>
      <div className="adm-sidebar-head">
        <Brand collapsed={compact} />
        {mobile && <button type="button" className="adm-icon-btn" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={18} /></button>}
      </div>
      <nav className="adm-nav" aria-label="Admin navigation">
        {groups.filter(group => group.entries.length).map((group, index) => <div className="adm-nav-group" key={index}>
          {'name' in group && !compact && <span className="adm-nav-label">{group.name}</span>}
          {group.entries.map(([href, label, Icon]) => <Link key={href} href={href}
            prefetch={['Dashboard', 'Products', 'Analytics'].includes(label) ? 'hover' : false}
            cacheFor={['3s', '30s']} cacheTags="admin"
            className={'adm-nav-link' + (activeHref === href ? ' active' : '')}
            aria-current={activeHref === href ? 'page' : undefined} title={compact ? label : undefined} aria-label={compact ? label : undefined}>
            <Icon size={18} />{!compact && <span>{label}</span>}
            {label === 'Enquiries' && Boolean(notifications?.unread) && <b className="adm-nav-badge">{notifications.unread}</b>}
          </Link>)}
        </div>)}
      </nav>
      <div className="adm-sidebar-foot">
        <Link href="/" className="adm-nav-link" aria-label="View store"><ExternalLink size={18} />{!compact && 'View Store'}</Link>
        <button className="adm-nav-link danger" type="button" onClick={() => router.post('/account/logout')} aria-label="Sign out"><LogOut size={18} />{!compact && 'Sign out'}</button>
      </div>
    </div>;
  }

  if (!auth) return <div className="adm-shell adm-signed-out" id="admin-content">{children}</div>;

  return <div className={`adm-shell${collapsed ? ' sidebar-collapsed' : ''}`}>
    <a className="skip-to-content" href="#admin-content">Skip to content</a>
    <aside className="adm-sidebar desktop">{navigation(collapsed)}</aside>
    <dialog ref={drawer} className="adm-drawer" aria-label="Admin menu" onClose={() => setMobileOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) setMobileOpen(false); }}>
      <aside className="adm-sidebar mobile">{navigation(false, true)}</aside>
    </dialog>
    <div className="adm-main">
      <header className="adm-topbar">
        <div className="adm-topbar-left">
          <button type="button" className="adm-icon-btn mobile-menu" aria-label="Open menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu size={19} /></button>
          <button type="button" className="adm-icon-btn collapse-btn" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(value => !value)}>
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <nav className="adm-breadcrumbs" aria-label="Breadcrumb"><Link href="/admin">Admin</Link><span>/</span><strong>{title}</strong></nav>
        </div>
        <div className="adm-topbar-right" ref={menus}>
          <Link href="/" className="adm-top-link"><ExternalLink size={15} /><span>View store</span></Link>
          {isSuper && <div className="adm-dropdown">
            <button type="button" className="adm-icon-btn bell" aria-label="Enquiry notifications" aria-expanded={menu === 'notifications'}
              onClick={() => setMenu(menu === 'notifications' ? null : 'notifications')}>
              <Bell size={18} />{Boolean(notifications?.unread) && <b>{notifications.unread > 9 ? '9+' : notifications.unread}</b>}
            </button>
            {menu === 'notifications' && <div className="adm-popover notifications">
              <div className="adm-popover-head"><strong>Enquiry notifications</strong>
                {Boolean(notifications?.unread) && <button type="button" onClick={() => void markAllRead()}>Mark all read</button>}
              </div>
              {noticeError && <p className="adm-popover-empty" role="alert">{noticeError}</p>}
              <div className="adm-notif-list">{notifications?.recent.length ? notifications.recent.map(item =>
                <Link key={item.id} href={`/system?tab=enquiries&selected=${item.id}`} className={`adm-notif-item${item.readAt ? '' : ' unread'}`}>
                  <span className="adm-notif-dot" /><span><strong>{item.name}</strong><small>{item.subject}</small></span>
                </Link>) : <p className="adm-popover-empty">{notifications ? 'No enquiries yet.' : 'Loading…'}</p>}</div>
              <Link href="/system?tab=enquiries" className="adm-popover-foot">View all enquiries</Link>
            </div>}
          </div>}
          <div className="adm-dropdown">
            <button type="button" className="adm-profile" aria-label="Account menu" aria-expanded={menu === 'profile'}
              onClick={() => setMenu(menu === 'profile' ? null : 'profile')}>
              <span className="adm-avatar">{auth.name.slice(0, 2).toUpperCase()}</span>
              <span className="adm-profile-copy"><strong>{auth.name}</strong><small>{isSuper ? 'Super Admin' : 'Administrator'}</small></span>
              <ChevronDown size={15} />
            </button>
            {menu === 'profile' && <div className="adm-popover profile">
              <div className="adm-profile-head"><div><strong>{auth.email}</strong><small>{isSuper ? 'Super Admin' : 'Administrator'}</small></div></div>
              <Link href="/account"><Users size={16} /> My account</Link>
              {isSuper && <Link href="/system?tab=settings"><Settings size={16} /> Store settings</Link>}
              <button type="button" onClick={() => router.post('/account/logout')}><LogOut size={16} /> Sign out</button>
            </div>}
          </div>
        </div>
      </header>
      <div className="adm-content" id="admin-content" tabIndex={-1}>{children}</div>
    </div>
  </div>;
}
