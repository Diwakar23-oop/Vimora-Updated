import React from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { storefrontTitle } from './storefront-brand';
import type { Shared, SaleOrder } from './types';

export type SavedAddress = { id: string; label: string; name: string; email: string; phone: string; address: string; city: string; state: string; pincode: string };
type Order = SaleOrder & { currency?: string };
const editFields = { label: 'Address label', name: 'Full name', email: 'Email', phone: 'Phone', address: 'Street address', city: 'City', state: 'State', pincode: 'PIN code' };
export const orderStages = ['unfulfilled', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered'] as const;
const names: Record<string, string> = {
  unfulfilled: 'Awaiting fulfilment', placed: 'Order placed', confirmed: 'Order confirmed',
  processing: 'Processing', packed: 'Packed', shipped: 'Shipped', out_for_delivery: 'Out for delivery', delivered: 'Delivered',
  payment_pending: 'Payment pending', payment_failed: 'Payment failed', payment_cancelled: 'Payment cancelled',
  return_requested: 'Return requested', return_approved: 'Return approved', return_rejected: 'Return rejected',
  cancellation_requested: 'Cancellation requested', cancellation_rejected: 'Cancellation rejected',
};
export const stageName = (value?: string | null) => value ? names[value] || value : 'Awaiting update';
const amount = (order: { amount: string | number; currency?: string }) =>
  Number(order.amount).toLocaleString('en-IN', { style: 'currency', currency: order.currency || 'INR' });
const short = (id: string) => '#' + id.slice(-8).toUpperCase();
const date = (value: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(value));
const timestamp = (value: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value));
const href = (id: string) => '/account/orders/' + encodeURIComponent(id);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { flash, errors } = usePage<Shared>().props;
  return <main className="content-width customer-account-section">
    <Head title={storefrontTitle(title)} />
    <nav className="customer-account-links" aria-label="Account"><Link href="/account">Account</Link><Link href="/account/orders">Orders</Link><Link href="/account/addresses">Addresses</Link><Link href="/account/notifications">Notifications</Link></nav>
    <h1>{title}</h1>
    {flash && <p role="status">{flash}</p>}
    {Object.entries(errors).map(([key, message]) => <p className="checkout-error" key={key} role="alert">{message}</p>)}
    {children}
  </main>;
}

export function CustomerOrders() {
  const { orders, q, stage, page, hasMore } = usePage<Shared & { orders: Order[]; q: string; stage: string; page: number; hasMore: boolean }>().props;
  const filters = useForm({ q, stage });
  const pageHref = (target: number) => '/account/orders?' + new URLSearchParams({ q, stage, page: String(target) });
  return <Section title="My orders">
    <form className="customer-order-filter" onSubmit={event => { event.preventDefault(); filters.get('/account/orders', { preserveState: true }); }}>
      <label>Search orders<input value={filters.data.q} onChange={event => filters.setData('q', event.target.value)} maxLength={100} placeholder="Order number or item" /></label>
      <label>Delivery status<select value={filters.data.stage} onChange={event => filters.setData('stage', event.target.value)}>
        <option value="">All statuses</option>{orderStages.map(step => <option key={step} value={step}>{stageName(step)}</option>)}
      </select></label>
      <button type="submit" className="button button-dark" disabled={filters.processing}>Filter orders</button>
    </form>
    <div className="customer-order-list">{orders.map(order => <article className="customer-order-card" key={order.id}>
      <div className="customer-order-heading"><h2>Order {short(order.id)}</h2><strong>{amount(order)}</strong></div>
      <p>{date(order.createdAt)} · {stageName(order.fulfilmentStatus)} · Payment {stageName(order.paymentStatus)}</p>
      {order.items?.map(item => <OrderLine key={item.id || item.name + item.size} item={item} />)}
      <div className="customer-account-links"><Link href={href(order.id)}>View order</Link><Link href={href(order.id) + '/tracking'}>Track order</Link></div>
    </article>)}</div>
    {!orders.length && <p>No orders match your filters. <Link href="/shop">Browse the collection</Link></p>}
    {(page > 1 || hasMore) && <nav className="customer-account-links" aria-label="Order pages">
      {page > 1 && <Link href={pageHref(page - 1)}>Previous</Link>}<span>Page {page}</span>{hasMore && <Link href={pageHref(page + 1)}>Next</Link>}
    </nav>}
  </Section>;
}

function OrderLine({ item }: { item: NonNullable<Order['items']>[number] }) {
  const img = item.product?.images?.[0];
  return <div className="customer-order-line">
    {img && <img src={img} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />}
    <div><strong>{item.name}</strong><p>{item.qty} × {item.size}</p></div>
    {item.product?.active && !item.product.deletedAt && <Link href={'/products/' + encodeURIComponent(item.product.slug)}>Buy again</Link>}
  </div>;
}

export function CustomerOrder() {
  const { order } = usePage<Shared & { order: Order }>().props;
  const kind = order.fulfilmentStatus === 'delivered' ? 'return' : 'cancellation';
  const form = useForm({ kind, reason: '' });
  const eligible = order.paymentStatus === 'paid' && (kind === 'return' || ['unfulfilled', 'processing', 'packed'].includes(order.fulfilmentStatus || ''));
  return <Section title={'Order ' + short(order.id)}>
    <article className="customer-order-card">
      <p>Placed {date(order.createdAt)} · Payment {stageName(order.paymentStatus)}</p>
      {order.items?.map(item => <OrderLine key={item.id || item.name + item.size} item={item} />)}
      {order.discountPaise > 0 && <p>Coupon {order.couponCode} · Saved {amount({ amount: order.discountPaise / 100, currency: order.currency })}</p>}
      <p><strong>Total {amount(order)}</strong></p>
      {order.customer && <p>Delivery to {[order.customer.name, order.customer.address, order.customer.city, order.customer.state, order.customer.pincode].filter(Boolean).join(', ')}</p>}
      <div className="customer-account-links"><Link href={href(order.id) + '/tracking'}>Track order</Link>
        {order.paymentStatus === 'paid' && <Link href={href(order.id) + '/receipt'}>View receipt</Link>}</div>
    </article>
    {Boolean(order.requests?.length) && <section className="customer-order-card"><h2>Order requests</h2>
      {order.requests?.map(request => <p key={request.kind}>{request.kind} · {request.state} · {date(request.createdAt)}</p>)}
    </section>}
    {eligible && !order.requests?.some(request => request.kind === kind) && <form className="customer-order-card customer-order-form" onSubmit={event => {
      event.preventDefault(); form.transform(data => ({ ...data, kind })); form.post(href(order.id) + '/requests');
    }}>
      <h2>{kind === 'return' ? 'Request exchange or return' : 'Request cancellation'}</h2>
      <label>Reason<textarea value={form.data.reason} onChange={event => form.setData('reason', event.target.value)} minLength={5} maxLength={1000} rows={3} required /></label>
      <button className="button button-dark" disabled={form.processing}>Send request</button>
    </form>}
  </Section>;
}

export function CustomerTracking() {
  const { order } = usePage<Shared & { order: Order }>().props;
  const events = order.events || [];
  const stages = [
    { key: 'placed', label: 'Order placed' },
    { key: 'confirmed', label: 'Confirmed' },
    { key: 'processing', label: 'Processing' },
    { key: 'shipped', label: 'Shipped' },
    { key: 'delivered', label: 'Delivered' },
  ];
  const status = order.fulfilmentStatus || 'processing';
  const currentIndex = status === 'unfulfilled' ? 1
    : status === 'processing' || status === 'packed' ? 2
      : status === 'shipped' || status === 'out_for_delivery' ? 3
        : status === 'delivered' ? 4
          : status === 'confirmed' ? 1
            : 0;
  return <Section title={'Track order ' + short(order.id)}>
    <article className="customer-tracking-card">
      <div className="customer-tracking-head"><div><span>Current status</span><h2>{stageName(order.fulfilmentStatus)}</h2></div><span className="customer-tracking-status">Payment {stageName(order.paymentStatus)}</span></div>
      <div className="customer-tracking-progress" aria-label="Order progress">
        {stages.map((stage, index) => <div className={(currentIndex < 0 ? index === 0 : index <= currentIndex) ? 'is-done' : ''} key={stage.key}><span>{(currentIndex >= index) ? '✓' : index + 1}</span><strong>{stage.label}</strong></div>)}
      </div>
      <div className="customer-tracking-details">
        {order.courier && <div><span>Courier</span><strong>{order.courier}</strong></div>}
        {order.trackingReference && <div><span>Tracking number</span><strong>{order.trackingReference}</strong></div>}
        {order.estimatedDelivery && <div><span>Estimated delivery</span><strong>{date(order.estimatedDelivery)}</strong></div>}
      </div>
      <ol className="customer-order-timeline">
        {!events.some(event => event.stage === 'placed') && <li><strong>Order placed</strong><time dateTime={order.createdAt}>{timestamp(order.createdAt)}</time></li>}
        {events.map((event, index) => <li key={event.createdAt + event.stage + index}><strong>{stageName(event.stage)}</strong><time dateTime={event.createdAt}>{timestamp(event.createdAt)}</time></li>)}
      </ol>
      <Link className="button button-dark" href={href(order.id)}>BACK TO ORDER</Link>
    </article>
  </Section>;
}

export function OrderReceipt() {
  const { order } = usePage<Shared & { order: Order }>().props;
  return <Section title={'Payment receipt ' + short(order.id)}>
    <article className="customer-order-card customer-print-receipt">
      <h2>VIMORA</h2><p>Order {short(order.id)} · {date(order.createdAt)}</p>
      {order.items?.map(item => <p key={item.id || item.name + item.size}>{item.name} · {item.size} × {item.qty} · {amount({ amount: Number(item.price) * item.qty, currency: order.currency })}</p>)}
      {order.discountPaise > 0 && <p>Coupon discount {amount({ amount: order.discountPaise / 100, currency: order.currency })}</p>}
      <p><strong>Total paid {amount(order)}</strong></p>
    </article>
    <button type="button" className="button button-dark" onClick={() => window.print()}>Print or save receipt</button>
  </Section>;
}

export function OrderConfirmation() {
  const { receipt } = usePage<Shared & { receipt: { id: string; amount: number; currency: string; hasAccount: boolean; stockReview: boolean } }>().props;
  return <main className="content-width customer-account-section"><Head title={storefrontTitle('Order confirmation')} />
    <h1>{receipt.stockReview ? 'Payment received' : 'Order confirmed'}</h1>
    <article className="customer-order-card"><p>Order {short(receipt.id)} · {amount(receipt)}</p>
      {receipt.stockReview && <p>Your order is awaiting stock review.</p>}
      <div className="customer-account-links">{receipt.hasAccount && <Link href={href(receipt.id)}>View order</Link>}
        <Link href="/shop">Continue shopping</Link><Link href="/policies/contact-us">Contact support</Link></div>
    </article>
  </main>;
}

export function CustomerNotifications() {
  const { notifications } = usePage<Shared & { notifications: { id: string; orderId: string; stage: string; createdAt: string }[] }>().props;
  return <Section title="Notifications">
    {notifications.length ? <ol className="customer-order-timeline">
      {notifications.map(item => <li key={item.id}><Link href={href(item.orderId)}>{stageName(item.stage)} · Order {short(item.orderId)}</Link>
        <time dateTime={item.createdAt}>{timestamp(item.createdAt)}</time></li>)}
    </ol> : <p>Order updates will appear here once you place an order.</p>}
  </Section>;
}

export function CustomerAddresses() {
  const { addresses, auth } = usePage<Shared & { addresses: SavedAddress[] }>().props;
  return <Section title="Saved addresses">
    <AddressEditor defaults={{ name: auth?.name || '', email: auth?.email || '' }} />
    <div className="customer-order-list">{addresses.map(address => <article key={address.id} className="customer-order-card">
      <h2>{address.label}</h2><p>{address.name} · {address.phone}</p><p>{address.address}, {address.city}, {address.state} {address.pincode}</p>
      <details><summary>Edit address</summary><AddressEditor key={JSON.stringify(address)} defaults={address} /></details>
      <button className="button button-outline" type="button" onClick={() => {
        if (window.confirm('Remove this saved address?')) router.delete('/account/addresses/' + address.id, { preserveScroll: true });
      }}>Remove address</button>
    </article>)}</div>
  </Section>;
}

function AddressEditor({ defaults }: { defaults: Partial<SavedAddress> }) {
  const names = Object.keys(editFields) as (keyof typeof editFields)[];
  const data = Object.fromEntries(names.map(key => [key, defaults[key] || ''])) as Omit<SavedAddress, 'id'>;
  const form = useForm(data);
  return <form className="customer-order-card customer-order-form" onSubmit={event => {
    event.preventDefault();
    if (defaults.id) form.patch('/account/addresses/' + defaults.id, { preserveScroll: true });
    else form.post('/account/addresses', { preserveScroll: true, onSuccess: () => form.reset() });
  }}>
    {!defaults.id && <h2>Add an address</h2>}
    <div className="customer-address-fields">{names.map(key => <label key={key}>{editFields[key]}
      <input type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'} inputMode={key === 'pincode' ? 'numeric' : undefined}
        value={form.data[key]} onChange={event => form.setData(key, event.target.value)} required />
    </label>)}</div>
    <button className="button button-dark" disabled={form.processing}>{form.processing ? 'Saving…' : 'Save address'}</button>
  </form>;
}
