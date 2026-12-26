import React from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { ArrowRight, ArrowUpRight, Bell, ChevronDown, ChevronRight, Eye, EyeOff, Heart, LogOut, MapPin, Monitor, Package, ShieldCheck, ShoppingBag, UserRound } from 'lucide-react';
import type { SaleOrder, SessionRow, Settings, Shared } from './types';
import { storefrontTitle } from './storefront-brand';
import { WorkspaceHeading } from './WorkspaceMetrics';

interface AccountProps extends Shared {
  mode: 'login' | 'register' | 'forgot' | 'verify' | 'reset';
  options: Settings;
  orders?: SaleOrder[];
  sessions?: SessionRow[];
  token?: string;
  page?: number;
  next?: string;
}

const titles = { login: 'Sign in', register: 'Create your account', forgot: 'Recover your account', verify: 'Verify your email', reset: 'Set a new password' };
export function AccountAccess() {
  const { options, mode, flash, errors, token = '', next = '/account' } = usePage<AccountProps>().props;
  const form = useForm({ name: '', email: '', password: '', token, remember: false, next })
  const [passwordVisible, setPasswordVisible] = React.useState(false);
  const [loginError, setLoginError] = React.useState('');
  const [loginBusy, setLoginBusy] = React.useState(false);
  const title = titles[mode];
  const validLink = (mode !== 'reset' && mode !== 'verify') || Boolean(token);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoginError('');
    if (mode === 'login') {
      setLoginBusy(true);
      try {
        const response = await fetch('/account/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            email: form.data.email,
            password: form.data.password,
            remember: form.data.remember,
            next,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          setLoginError(data.message || 'Invalid email or password.');
          return;
        }
        router.visit(next && next.startsWith('/') ? next : '/account');
      } catch {
        setLoginError('Could not sign in. Please try again.');
      } finally {
        setLoginBusy(false);
      }
      return;
    }
    form.transform(data => ({ ...data, token, next }));
    form.post('/account/' + mode, { onFinish: () => form.reset('password') });
  }

  return <main className="customer-access content-width">
    <Head title={storefrontTitle(title)} />
    <h1>{title}</h1>
    <div className="customer-access-card">
      {flash && <p className="admin-message" role="status" aria-live="polite">{flash}</p>}
      {loginError && <p className="admin-message" role="alert" aria-live="assertive">{loginError}</p>}
      {mode !== 'login' && Object.values(errors).length > 0 && <div className="admin-message" role="alert" aria-live="assertive">{Object.values(errors).map(message => <p key={message}>{message}</p>)}</div>}
      {mode === 'register' && !options.registrationEnabled ? <p>Registration is closed.</p>
        : !validLink ? <p>Open the link from your email to continue.</p>
          : <form className="customer-access-form" onSubmit={submit}>
            {mode === 'register' && <label>Name<input autoComplete="name" required value={form.data.name} onChange={event => form.setData('name', event.target.value)} /></label>}
            {['login', 'register', 'forgot'].includes(mode) && <label>Email<input type="email" autoComplete="email" required value={form.data.email} onChange={event => form.setData('email', event.target.value)} /></label>}
            {mode !== 'forgot' && mode !== 'verify' && <label>{mode === 'login' ? 'Password' : 'New password'}<span className="customer-password-field"><input type={passwordVisible ? 'text' : 'password'} minLength={mode === 'login' ? undefined : 12} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required value={form.data.password} onChange={event => form.setData('password', event.target.value)} /><button type="button" className="customer-password-toggle" aria-label={passwordVisible ? 'Hide password' : 'Show password'} aria-pressed={passwordVisible} onClick={() => setPasswordVisible(value => !value)}>{passwordVisible ? <EyeOff size={19} /> : <Eye size={19} />}</button></span></label>}
            {mode === 'login' && <label className="customer-remember"><input type="checkbox" checked={form.data.remember} onChange={event => form.setData('remember', event.target.checked)} /> Remember me</label>}
            <button className="button button-dark" disabled={mode === 'login' ? loginBusy : form.processing}>
              {mode === 'login' ? (loginBusy ? 'Signing in…' : title) : (form.processing ? 'Please wait…' : mode === 'forgot' ? 'Send reset link' : title)}
              <ArrowRight size={16} />
            </button>
            {mode === 'forgot' && <button className="button button-outline" type="button" disabled={!form.data.email || form.processing} onClick={() => form.post('/account/resend-verification')}>Resend verification email</button>}
          </form>}
      <nav className="customer-access-links" aria-label="Account access">
        {mode !== 'login' && <Link href="/account">Sign in</Link>}
        {mode !== 'register' && options.registrationEnabled && <Link href="/account/register">Create an account</Link>}
        {mode !== 'forgot' && <Link href="/account/forgot">Forgot password or need verification?</Link>}
        <Link href="/">Back to store</Link>
      </nav>
    </div>
  </main>;
}

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const date = (value: string) => new Date(value).toLocaleString();

const accountLinks = [
  { href: '/account/orders', label: 'My orders', icon: Package },
  { href: '/wishlist', label: 'Wishlist', icon: Heart },
  { href: '/account/addresses', label: 'Saved addresses', icon: MapPin },
  { href: '/account/notifications', label: 'Notifications', icon: Bell },
];

function CustomerAccount() {
  const { auth, flash, errors, orders = [], sessions = [] } = usePage<AccountProps>().props;
  const profile = useForm({ name: auth?.name || '' });
  const password = useForm({ currentPassword: '', password: '' });
  if (!auth) return null;

  const latest = orders[0];
  const name = auth.name.trim();
  const initial = Array.from(name)[0]?.toLocaleUpperCase() || 'V';
  const status = latest?.stockReview ? 'Stock review' :
    latest?.paymentStatus === 'paid'
      ? (latest.fulfilmentStatus === 'unfulfilled' ? 'Confirmed' : latest.fulfilmentStatus || 'Confirmed')
      : 'Payment ' + (latest?.paymentStatus || 'pending');

  return <main className="customer-hub content-width">
    <Head title={storefrontTitle('Your account')} />
    <section className="customer-hub-hero" aria-labelledby="customer-hub-title">
      <span className="customer-hub-avatar" aria-hidden="true">{initial}</span>
      <div><h1 id="customer-hub-title">Your account</h1><p>{name || auth.email}</p></div>
      <Link className="customer-hub-shop" href="/shop">Continue shopping <ArrowUpRight size={16} /></Link>
    </section>

    {flash && <p className="customer-hub-message" role="status">{flash}</p>}
    {Object.entries(errors).map(([key, message]) => <p className="customer-hub-message checkout-error" key={key} role="alert">{message}</p>)}

    <nav className="customer-hub-links" aria-label="Account shortcuts">
      {accountLinks.map(({ href, label, icon: Icon }) => <Link className="customer-hub-tile" key={href} href={href}>
        <span className="customer-hub-icon"><Icon size={19} aria-hidden="true" /></span>
        <strong>{label}</strong><ChevronRight size={16} aria-hidden="true" />
      </Link>)}
    </nav>

    <section className="customer-hub-card" aria-labelledby="customer-recent-order">
      <div className="customer-hub-card-head"><h2 id="customer-recent-order">Recent order</h2><Link href="/account/orders">View all orders</Link></div>
      {latest ? <Link className="customer-hub-order" href={'/account/orders/' + encodeURIComponent(latest.id)}>
        <span className="customer-hub-icon"><Package size={21} aria-hidden="true" /></span>
        <span><strong>Order #{latest.id.slice(-8).toUpperCase()}</strong><small>{latest.items?.[0]?.name || new Date(latest.createdAt).toLocaleDateString('en-IN')}</small></span>
        <span className="customer-hub-order-status">{status.replaceAll('_', ' ')}</span><ChevronRight size={16} aria-hidden="true" />
      </Link> : <div className="customer-hub-empty">
        <span className="customer-hub-icon"><ShoppingBag size={21} aria-hidden="true" /></span>
        <div><strong>No orders yet</strong><p>Orders placed while signed in will appear here.</p></div>
      </div>}
    </section>

    <section className="customer-hub-card" aria-labelledby="customer-hub-settings">
      <div className="customer-hub-card-head"><h2 id="customer-hub-settings">Account settings</h2></div>
      <details open={errors.name ? true : undefined}>
        <summary><UserRound size={19} /> <strong>Edit profile</strong><ChevronDown size={17} /></summary>
        <form className="customer-hub-form" onSubmit={event => { event.preventDefault(); profile.post('/account/profile', { preserveScroll: true }); }}>
          <label>Name<input autoComplete="name" maxLength={120} required value={profile.data.name} onChange={event => profile.setData('name', event.target.value)} /></label>
          <div className="customer-hub-email"><span>{auth.email}</span><small>{auth.verifiedAt ? 'Verified' : 'Verification pending'}</small></div>
          {!auth.verifiedAt && <button type="button" className="customer-hub-text" onClick={() => router.post('/account/resend-verification', { email: auth.email })}>Send verification email</button>}
          <button className="button button-dark" disabled={profile.processing}>{profile.processing ? 'Saving…' : 'Save profile'}</button>
        </form>
      </details>
      <details open={errors.currentPassword || errors.password ? true : undefined}>
        <summary><ShieldCheck size={19} /> <strong>Change password</strong><ChevronDown size={17} /></summary>
        <form className="customer-hub-form" onSubmit={event => {
          event.preventDefault();
          password.post('/account/password', { preserveScroll: true, onFinish: () => password.reset() });
        }}>
          <label>Current password<input type="password" autoComplete="current-password" required value={password.data.currentPassword} onChange={event => password.setData('currentPassword', event.target.value)} /></label>
          <label>New password<input type="password" autoComplete="new-password" minLength={12} required value={password.data.password} onChange={event => password.setData('password', event.target.value)} /></label>
          <button className="button button-dark" disabled={password.processing}>{password.processing ? 'Updating…' : 'Update password'}</button>
        </form>
      </details>
      <details>
        <summary><Monitor size={19} /> <strong>Active sessions</strong><ChevronDown size={17} /></summary>
        <div className="customer-hub-sessions">
          {sessions.map(session => <div key={session.id}><span><strong>{session.current ? 'Current session' : 'Signed-in session'}</strong><small>Expires {date(session.expiresAt)}</small></span>
            {!session.current && <button type="button" className="customer-hub-text" onClick={() => router.post('/account/sessions/revoke', { id: session.id }, { preserveScroll: true })}>Revoke</button>}</div>)}
        </div>
      </details>
      <button className="customer-hub-logout" type="button" onClick={() => router.post('/account/logout')}><LogOut size={19} /> Sign out</button>
    </section>
  </main>;
}

export default CustomerAccount;

export function AdminAccount() {
  const { props } = usePage<AccountProps>();
  const { auth, flash, errors, orders = [], sessions = [], page = 1 } = props;
  const profile = useForm({ name: auth?.name || '' });
  const password = useForm({ currentPassword: '', password: '' });

  return <main className="adm-account">
    <Head title="Your account" />
    <WorkspaceHeading title="My account" />
    {flash && <p className="admin-message" role="status">{flash}</p>}
    {Object.values(errors).length > 0 && <div className="admin-message" role="alert">{Object.values(errors).map(message => <p key={message}>{message}</p>)}</div>}

    {auth && <>
      <section className="adm-card adm-account-settings" aria-label="Account settings">
        <form className="admin-login" onSubmit={event => { event.preventDefault(); profile.post('/account/profile', { preserveScroll: true }); }}>
          <h2><UserRound size={19} /> Profile</h2>
          <label>Name<input autoComplete="name" required value={profile.data.name} onChange={event => profile.setData('name', event.target.value)} /></label>
          <p>{auth.email} {auth.verifiedAt ? '· Verified' : '· Verification pending'}</p>
          {!auth.verifiedAt && <button type="button" className="text-button" onClick={() => router.post('/account/resend-verification', { email: auth.email })}>Send verification email</button>}
          <button className="button button-dark" disabled={profile.processing}>Save profile</button>
        </form>
        <form className="admin-login" onSubmit={event => {
          event.preventDefault();
          password.post('/account/password', { preserveScroll: true, onFinish: () => password.reset() });
        }}>
          <h2><ShieldCheck size={19} /> Password</h2>
          <label>Current password<input type="password" autoComplete="current-password" required value={password.data.currentPassword} onChange={event => password.setData('currentPassword', event.target.value)} /></label>
          <label>New password<input type="password" autoComplete="new-password" minLength={12} required value={password.data.password} onChange={event => password.setData('password', event.target.value)} /></label>
          <button className="button button-dark" disabled={password.processing}>Update password</button>
        </form>
      </section>
      <section className="admin-list">
        <h2><Package size={19} /> Your orders</h2>
        {orders.length ? orders.slice(0, 25).map(order => <article className="admin-row" key={order.id}>
          <div><strong>#{order.id.slice(-8)}</strong><small>{date(order.createdAt)}</small>
            {order.items?.map((item, index) => <small key={index}>{item.qty} × {item.name} · {item.size}</small>)}</div>
          <div><strong>{currency.format(Number(order.amount))}</strong><small>Payment {order.paymentStatus || 'unconfirmed'}</small>{order.fulfilmentStatus && <small>Fulfilment {order.fulfilmentStatus}</small>}{order.trackingReference && <small>Tracking {order.trackingReference}</small>}</div>
        </article>) : <p className="admin-empty-note">Orders placed while signed in will appear here.</p>}
        {(page > 1 || orders.length > 25) && <nav className="admin-pagination" aria-label="Order pages">
          {page > 1 && <Link href={`/account?page=${page - 1}`} preserveScroll only={['orders', 'page']}>Previous</Link>}
          <span>Page {page}</span>
          {orders.length > 25 && <Link href={`/account?page=${page + 1}`} preserveScroll only={['orders', 'page']}>Next</Link>}
        </nav>}
      </section>
      <section className="admin-list"><h2>Active sessions</h2>
        {sessions.map(session => <div className="admin-row" key={session.id}>
          <div><strong>{session.current ? 'Current session' : 'Signed-in session'}</strong><small>Started {date(session.createdAt)} · Expires {date(session.expiresAt)}</small></div>
          {!session.current && <button className="text-button" onClick={() => router.post('/account/sessions/revoke', { id: session.id }, { preserveScroll: true })}>Revoke</button>}
        </div>)}
      </section>
    </>}
  </main>;
}
