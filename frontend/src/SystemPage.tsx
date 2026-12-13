import React, { useEffect, useState } from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import WorkspaceDialog from './WorkspaceDialog';
import OwnerTools, { type OwnerRow } from './OwnerTools';
import { WorkspaceHeading, WorkspaceStats } from './WorkspaceMetrics';
import type { SessionRow, Settings, Shared } from './types';

interface Role {
  id: string;
  name: string;
  system: boolean;
  permissions: { permissionKey: string }[];
}

interface User {
  id: string;
  name: string;
  email: string;
  verifiedAt: string | null;
  suspendedAt: string | null;
  deletedAt: string | null;
  roles: { roleId: string; role: { name: string } }[];
}

interface CustomerSummary {
  user: { name: string; email: string; createdAt: string; verifiedAt: string | null };
  orderCount: number;
  captured: number;
  recentOrders: { id: string; amount: number | string; paymentStatus: string; fulfilmentStatus: string; createdAt: string; customer?: { phone?: string; city?: string } }[];
}

type Coupon = { code: string; percent: number; minSubtotalPaise: number; active: boolean; expiresAt: string | null };

interface SystemProps extends Shared {
  tab: string;
  coupons?: Coupon[];
  reviews?: { id: string; rating: number; body: string; state: string; createdAt: string; product: { name: string; slug: string } }[];
  page: number;
  pageSize: number;
  q: string;
  status: string;
  sort: string;
  users?: User[];
  roles?: Role[];
  permissions?: string[];
  options?: Settings;
  ownerItems?: OwnerRow[];
  enquiryStatus?: string;
  selected?: string;
  overview?: { total: number; active: number; suspended: number; sessions: number; errors: number; queuedMail: number; failedMail: number; database: string; uptimeSeconds: number };
  activity?: { id: string; actor?: { email: string }; action: string; target: string | null; createdAt: string }[];
  sessions?: SessionRow[];
  jobs?: { id: string; purpose: string; state: string; attempts: number; createdAt: string; updatedAt: string; user: { email: string } | null; orderId?: string | null }[];
}

const headings: Record<string, string> = {
  overview: 'System health', users: 'Customers & users', roles: 'Roles and permissions', settings: 'Store settings',
  activity: 'Activity log', sessions: 'Active sessions', jobs: 'Email jobs', coupons: 'Coupons', reviews: 'Product reviews',
};
const date = (value: string) => new Date(value).toLocaleString();

export default function SystemPage() {
  const { tab, users = [], roles = [], overview, page, pageSize, status, sort, q, permissions = [], options, activity = [], sessions = [], jobs = [], ownerItems, enquiryStatus, selected, errors, flash, coupons = [], reviews = [] } = usePage<SystemProps>().props;
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const count = { users: users.length, roles: roles.length, activity: activity.length, sessions: sessions.length, jobs: jobs.length, coupons: coupons.length, reviews: reviews.length }[tab] || 0;
  const go = (target: number) => ({ tab, q, status, sort, page: target });

  return <main className="admin-page content-width system-shell">
    <Head title="System administration" />
    {headings[tab] && <WorkspaceHeading title={headings[tab]} />}
    {flash && <p className="admin-message" role="status">{flash}</p>}
    {Object.values(errors).length > 0 && <div className="admin-message" role="alert">{Object.values(errors).map(message => <p key={message}>{message}</p>)}</div>}

    {overview && <WorkspaceStats metrics={[
      ['Total users', overview.total], ['Active users', overview.active], ['Suspended users', overview.suspended],
      ['Active sessions', overview.sessions], ['Request errors · 24h', overview.errors], ['Database', overview.database],
      ['Queued email jobs', overview.queuedMail], ['Failed email jobs · 24h', overview.failedMail],
      ['Application uptime', `${Math.floor(overview.uptimeSeconds / 60)} min`],
    ]} />}

    {ownerItems && (tab === 'categories' || tab === 'banners' || tab === 'collections' || tab === 'enquiries') &&
      <OwnerTools tab={tab} rows={ownerItems} page={page} pageSize={pageSize} q={q} enquiryStatus={enquiryStatus || ''} selected={selected || ''} />}

    {tab === 'reviews' && <section className="adm-card">
      <form className="admin-products-toolbar" onSubmit={event => {
        event.preventDefault(); router.get('/system', { tab, q: String(new FormData(event.currentTarget).get('q') || '') });
      }}><label>Product name<input name="q" defaultValue={q} /></label><button className="adm-btn ghost">Search reviews</button></form>
      {reviews.slice(0, pageSize).map(review => <article className="admin-row" key={review.id}>
        <div><Link href={'/products/' + review.product.slug}>{review.product.name}</Link>
          <p>{review.rating}/5 · {review.state} · {date(review.createdAt)}</p><p>{review.body}</p></div>
        <div className="adm-button-row">
          {review.state !== 'published' && <button type="button" className="adm-btn primary" onClick={() => router.post('/system/reviews/' + review.id, { state: 'published' })}>Publish</button>}
          {review.state !== 'rejected' && <button type="button" className="adm-btn ghost" onClick={() => {
            if (window.confirm('Reject this review?')) router.post('/system/reviews/' + review.id, { state: 'rejected' });
          }}>Reject</button>}
        </div>
      </article>)}
      {!reviews.length && <p>No reviews found.</p>}
    </section>}
    {tab === 'coupons' && <section className="adm-card">
      <CouponEditor />
      <form className="admin-products-toolbar" onSubmit={event => {
        event.preventDefault(); router.get('/system', { tab, q: String(new FormData(event.currentTarget).get('q') || '') });
      }}><label>Find a coupon<input name="q" defaultValue={q} /></label><button type="submit" className="adm-btn ghost">Search</button></form>
      {coupons.slice(0, pageSize).map(coupon => <details className="adm-entry" key={coupon.code}>
        <summary>{coupon.code} · {coupon.percent}% · {coupon.active ? 'Enabled' : 'Disabled'}</summary>
        <CouponEditor key={JSON.stringify(coupon)} coupon={coupon} />
      </details>)}
      {coupons.length === 0 && <p>No coupons found.</p>}
    </section>}
    {tab === 'users' && <>
      <div className="system-toolbar tw:flex tw:flex-wrap tw:items-end tw:gap-3">
        <form key={q + status + sort} className="admin-products-toolbar" onSubmit={event => {
          event.preventDefault();
          router.get('/system', { tab, ...Object.fromEntries(new FormData(event.currentTarget)) });
        }}>
          <label>Search users<input name="q" defaultValue={q} maxLength={100} placeholder="Name or email" /></label>
          <label>Status<select name="status" defaultValue={status}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="deleted">Archived</option></select></label>
          <label>Sort<select name="sort" defaultValue={sort}><option value="recent">Newest</option><option value="name">Name</option></select></label>
          <button className="button button-outline">Apply filters</button>
        </form>
        <button className="button button-dark" onClick={() => setEditing(editing === 'new' ? null : 'new')}>Create user</button>
        <a className="button button-outline" href="/system/users.csv">Export users CSV</a>
      </div>
      {detailId && <CustomerDetails id={detailId} close={() => setDetailId(null)} />}
      {editing === 'new' && <UserEditor roles={roles} close={() => setEditing(null)} />}
      <div className="admin-list"><h2>Users</h2>
        {users.slice(0, pageSize).map(user => <article key={user.id}>
          <div className="admin-row">
            <div><strong>{user.name}</strong><small>{user.email}</small><small>{user.roles.map(({ role }) => role.name).join(', ') || 'No assigned roles'}</small></div>
            <div><strong>{user.deletedAt ? 'Archived' : user.suspendedAt ? 'Suspended' : 'Active'}</strong><small>{user.verifiedAt ? 'Verified email' : 'Unverified email'}</small></div>
            {!user.roles.some(({ role }) => role.name === 'Super Admin') && <div className="admin-product-actions">
              <button onClick={() => setDetailId(user.id)}>View details</button>
              <button onClick={() => setEditing(editing === user.id ? null : user.id)}>Edit</button>
              {(user.deletedAt || user.suspendedAt) ? <button onClick={() => changeUser(user, 'restore')}>Restore</button>
                : <><button onClick={() => changeUser(user, 'suspend')}>Suspend</button>
                  {!user.verifiedAt && <button onClick={() => changeUser(user, 'verify-email')}>Send verification</button>}</>}
              {!user.deletedAt && <button onClick={() => { if (window.confirm(`Archive ${user.email}?`)) changeUser(user, 'delete'); }}>Archive</button>}
            </div>}
          </div>
          {editing === user.id && <UserEditor user={user} roles={roles} close={() => setEditing(null)} />}
        </article>)}
        {!users.length && <p className="admin-empty-note">No users match these filters.</p>}
      </div>
    </>}

    {tab === 'roles' && <>
      <button className="button button-dark" onClick={() => setEditing(editing === 'new' ? null : 'new')}>Create role</button>
      {editing === 'new' && <RoleEditor permissions={permissions} close={() => setEditing(null)} />}
      <div className="admin-list"><h2>Roles and permissions</h2>
        {roles.slice(0, pageSize).map(role => <article key={role.id}>
          <div className="admin-row"><div><strong>{role.name}</strong><small>{role.permissions.length} permissions</small></div>
            {role.name !== 'Super Admin' && <div className="admin-product-actions">
              <button onClick={() => setEditing(editing === role.id ? null : role.id)}>Edit permissions</button>
              {!role.system && <button onClick={() => { if (window.confirm(`Delete the ${role.name} role and its assignments?`)) router.post(`/system/roles/${role.id}`, { action: 'delete' }, { preserveScroll: true }); }}>Delete role</button>}
            </div>}
          </div>
          {editing === role.id && <RoleEditor role={role} permissions={permissions} close={() => setEditing(null)} />}
        </article>)}
      </div>
    </>}

    {tab === 'settings' && options && <SettingsEditor options={options} />}

    {tab === 'activity' && <section className="admin-list">
      <h2>Audit and login history</h2>
      <form className="admin-products-toolbar" onSubmit={event => {
        event.preventDefault();
        router.get('/system', { tab, q: String(new FormData(event.currentTarget).get('q') || '') });
      }}><label>Search events<input name="q" defaultValue={q} placeholder="Example: login" /></label><button className="button button-outline">Search</button></form>
      {activity.slice(0, pageSize).map(event => <article className="admin-row" key={event.id}>
        <div><strong>{event.action}</strong><small>{event.actor?.email || 'System or guest'}{event.target ? ` · ${event.target}` : ''}</small></div>
        <time dateTime={event.createdAt}>{date(event.createdAt)}</time>
      </article>)}
      {!activity.length && <p className="admin-empty-note">No events match.</p>}
    </section>}

    {tab === 'sessions' && <section className="admin-list"><h2>Active sessions</h2>
      {sessions.slice(0, pageSize).map(session => <article className="admin-row" key={session.id}>
        <div><strong>{session.user?.email}</strong><small>Started {date(session.createdAt)} · Expires {date(session.expiresAt)}</small></div>
        {session.current ? <span>Current session</span> : <button className="text-button" onClick={() => router.post('/system/sessions/revoke', { id: session.id }, { preserveScroll: true })}>Revoke</button>}
      </article>)}
      {!sessions.length && <p className="admin-empty-note">No active sessions.</p>}
    </section>}

    {tab === 'jobs' && <section className="admin-list"><h2>Transactional email</h2>
      {jobs.slice(0, pageSize).map(job => <article className="admin-row" key={job.id}>
        <div><strong>{job.purpose === 'order_confirmation' ? 'Order confirmation' : job.purpose === 'verify' ? 'Verify email' : 'Reset password'}</strong><small>{job.user?.email || (job.orderId ? 'Order #' + job.orderId.slice(-8) : 'Unavailable recipient')}</small></div>
        <div><strong>{job.state}</strong><small>{job.attempts} attempts · {date(job.updatedAt)}</small></div>
      </article>)}
      {!jobs.length && <p className="admin-empty-note">No transactional email jobs.</p>}
    </section>}

    {(page > 1 || count > pageSize) && <nav className="admin-pagination" aria-label="System pages">
      {page > 1 && <Link href="/system" data={go(page - 1)}>Previous</Link>}
      <span>Page {page}</span>
      {count > pageSize && <Link href="/system" data={go(page + 1)}>Next</Link>}
    </nav>}
  </main>;
}

function changeUser(user: User, action: string) {
  router.post(`/system/users/${user.id}`, { action }, { preserveScroll: true });
}

function UserEditor({ user, roles, close }: { user?: User; roles: Role[]; close: () => void }) {
  const form = useForm({ name: user?.name || '', email: user?.email || '', password: '', roles: user?.roles.map(({ roleId }) => roleId) || [], action: 'edit' });
  return <form className="admin-product-form system-editor" onSubmit={event => {
    event.preventDefault();
    form.post(user ? `/system/users/${user.id}` : '/system/users', { preserveScroll: true, onSuccess: close, onFinish: () => form.reset('password') });
  }}>
    <h2>{user ? 'Edit user' : 'Create user'}</h2>
    <div className="admin-product-fields">
      <label>Name<input required value={form.data.name} onChange={event => form.setData('name', event.target.value)} /></label>
      <label>Email<input type="email" required value={form.data.email} onChange={event => form.setData('email', event.target.value)} /></label>
      {!user && <label>Initial password<input type="password" autoComplete="new-password" minLength={12} required value={form.data.password} onChange={event => form.setData('password', event.target.value)} /></label>}
    </div>
    <fieldset><legend>Assigned roles</legend><div className="system-checks">{roles.filter(role => role.name !== 'Super Admin').map(role => <label key={role.id}>
      <input type="checkbox" checked={form.data.roles.includes(role.id)} onChange={event => form.setData('roles', event.target.checked ? [...form.data.roles, role.id] : form.data.roles.filter(id => id !== role.id))} />
      {role.name}
    </label>)}</div></fieldset>
    <div className="admin-product-actions"><button className="button button-dark" disabled={form.processing}>Save user</button><button type="button" onClick={close}>Cancel</button></div>
  </form>;
}

function RoleEditor({ role, permissions, close }: { role?: Role; permissions: string[]; close: () => void }) {
  const form = useForm({ name: role?.name || '', permissions: role?.permissions.map(({ permissionKey }) => permissionKey) || [] });
  return <form className="admin-product-form system-editor" onSubmit={event => {
    event.preventDefault();
    form.post(role ? `/system/roles/${role.id}` : '/system/roles', { preserveScroll: true, onSuccess: close });
  }}>
    <h2>{role ? 'Edit role' : 'Create role'}</h2>
    <label>Role name<input required disabled={role?.system} value={form.data.name} onChange={event => form.setData('name', event.target.value)} /></label>
    <fieldset><legend>Permissions</legend><div className="system-checks">{permissions.map(permission => <label key={permission}>
      <input type="checkbox" checked={form.data.permissions.includes(permission)} onChange={event => form.setData('permissions', event.target.checked ? [...form.data.permissions, permission] : form.data.permissions.filter(key => key !== permission))} />
      {permission.replace('.', ' · ')}
    </label>)}</div></fieldset>
    <div className="admin-product-actions"><button className="button button-dark" disabled={form.processing}>Save role</button><button type="button" onClick={close}>Cancel</button></div>
  </form>;
}

function SettingsEditor({ options }: { options: Settings }) {
  const form = useForm({ ...options, announcement: options.announcement || '', supportEmail: options.supportEmail || '' });
  return <form className="admin-product-form system-editor" onSubmit={event => {
    event.preventDefault();
    form.transform(data => ({ ...data, announcement: data.announcement.trim() || null, supportEmail: data.supportEmail.trim() || null }));
    form.post('/system/settings', { preserveScroll: true });
  }}>
    <h2>Storefront</h2>
    <label>Announcement<input maxLength={180} value={form.data.announcement} onChange={event => form.setData('announcement', event.target.value)} placeholder="Default store announcement" /></label>
    <label>Support email<input type="email" maxLength={254} value={form.data.supportEmail} onChange={event => form.setData('supportEmail', event.target.value)} /></label>
    <h2>Account settings</h2>
    <div className="system-checks">
      <label><input type="checkbox" checked={form.data.registrationEnabled} onChange={event => form.setData('registrationEnabled', event.target.checked)} />Allow registration</label>
      <label><input type="checkbox" checked={form.data.verificationRequired} onChange={event => form.setData('verificationRequired', event.target.checked)} />Require verified email to sign in</label>
    </div>
    <button className="button button-dark" disabled={form.processing}>Save settings</button>
  </form>;
}

function CustomerDetails({ id, close }: { id: string; close: () => void }) {
  const [detail, setDetail] = useState<CustomerSummary>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/owner/customers/' + encodeURIComponent(id), { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Could not load customer details.');
        return response.json();
      })
      .then(setDetail)
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [id]);

  const amount = (value: number | string) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value));
  return <WorkspaceDialog title={detail?.user.name || 'Customer details'} onClose={close}>
    {error && <p role="alert">{error}</p>}
    {!detail && !error && <div className="adm-skeleton-panel" aria-label="Loading customer" />}
    {detail && <>
      <p>{detail.user.email} · {detail.user.verifiedAt ? 'Verified email' : 'Unverified email'}</p>
      <p>Joined {date(detail.user.createdAt)}</p>
      <WorkspaceStats metrics={[[ 'Orders', detail.orderCount ], [ 'Captured sales', amount(detail.captured) ]]} />
      <h3>Recent orders</h3>
      {detail.recentOrders.length ? <div className="adm-table-wrap"><table className="adm-table compact">
        <thead><tr><th>Order</th><th>Amount</th><th>Payment</th><th>Fulfilment</th></tr></thead>
        <tbody>{detail.recentOrders.map(order => <tr key={order.id}>
          <td>#{order.id.slice(-7)} · {date(order.createdAt)}{order.customer?.city && <small> · {order.customer.city}</small>}</td>
          <td>{amount(order.amount)}</td><td>{order.paymentStatus}</td><td>{order.fulfilmentStatus}</td>
        </tr>)}</tbody>
      </table></div> : <p>No orders placed with this account.</p>}
    </>}
  </WorkspaceDialog>;
}

function CouponEditor({ coupon }: { coupon?: Coupon }) {
  const form = useForm({ code: coupon?.code || '', percent: coupon?.percent || 10,
    minSubtotalPaise: coupon?.minSubtotalPaise || 0, active: coupon?.active ?? true, expiresAt: coupon?.expiresAt?.slice(0, 10) || '' });
  return <form className="admin-product-form" onSubmit={event => {
    event.preventDefault(); form.post('/system/coupons', { preserveScroll: true, onSuccess: () => { if (!coupon) form.reset(); } });
  }}>
    <label>Coupon code<input value={form.data.code} onChange={event => form.setData('code', event.target.value.toUpperCase())} minLength={3} maxLength={24} readOnly={Boolean(coupon)} required /></label>
    <label>Discount (%)<input type="number" min={1} max={90} value={form.data.percent} onChange={event => form.setData('percent', Number(event.target.value))} required /></label>
    <label>Minimum subtotal (₹)<input type="number" min={0} step="0.01" value={form.data.minSubtotalPaise / 100} onChange={event => form.setData('minSubtotalPaise', Math.round(Number(event.target.value) * 100))} required /></label>
    <label>Valid through (India time)<input type="date" value={form.data.expiresAt} onChange={event => form.setData('expiresAt', event.target.value)} /></label>
    <label><input type="checkbox" checked={form.data.active} onChange={event => form.setData('active', event.target.checked)} /> Enabled</label>
    <button className="adm-btn primary" disabled={form.processing}>{coupon ? 'Save coupon' : 'Add coupon'}</button>
  </form>;
}
