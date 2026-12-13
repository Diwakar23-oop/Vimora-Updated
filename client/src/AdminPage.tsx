import React, { lazy, Suspense, useEffect, useState } from 'react';
import { storefrontName } from './storefront-brand';
import { orderStages, stageName } from './CustomerPages';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { ArrowRight, Plus, Check, Eye, Pencil, Copy, Trash2, Package, Archive, History } from 'lucide-react';
import type { Shared, Product, SaleOrder } from './types';
import WorkspaceDialog from './WorkspaceDialog';
import AdminImageUpload from './AdminImageUpload';
import type { Insights } from './TrafficPanel';
import { WorkspaceHeading, WorkspaceStats } from './WorkspaceMetrics';

const SalesTrend = lazy(() => import('./SalesTrend'));
const TrafficPanel = lazy(() => import('./TrafficPanel'));

const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN')}`;

function isUploadedBlobUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.endsWith('.public.blob.vercel-storage.com') &&
      /^\/admin-images\/[a-z0-9-]+\.(?:png|jpe?g|webp)$/i.test(url.pathname);
  } catch {
    return false;
  }
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted && character === '"' && text[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (!quoted && character === ',') {
      row.push(cell);
      cell = '';
    } else if (!quoted && (character === '\n' || character === '\r')) {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell);
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error('The CSV file contains an unclosed quoted field.');
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

interface AdminProps extends Shared {
  tabs?: string[];
  orderFilters?: { q: string; payment: string; fulfilment: string; from: string; to: string };
  insightDays?: number;
  insights?: Insights;
  tab?: string;
  productFilters?: { q: string; status: string; sort: string; category: string; pageSize: number };
  categoryOptions?: { key: string; label: string }[];
  listing?: { products: Product[]; page: number; pageSize: number; total: number } | null;
  orderList?: { orders: SaleOrder[]; nextCursor: string | null; previousCursor: string | null } | null;
  dashboard?: {
    stats: Partial<Record<'totalProducts' | 'totalCustomers' | 'totalOrders' | 'totalSales' | 'totalRevenue' | 'pendingOrders' | 'lowStockProducts' | 'deliveredOrders' | 'cancelledPayments' | 'openOrderRequests', number>>;
    sales: Record<string, { _id: string; sales: string }[]>;
    bestSelling: { _id: string; name: string; quantity: number; revenue: string }[];
    lowStock: { id: string; name: string; stock: number }[];
  } | null;
}

export default function AdminPage() {
  const { auth, errors, flash, dashboard, tab, productFilters, listing, orderList, orderFilters, insightDays, insights, categoryOptions = [] } = usePage<AdminProps>().props;
  const loginForm = useForm({ email: '', password: '' });
  const has = (permission: string) => Boolean(auth?.permissions.includes(permission));
  const [query, setQuery] = useState(productFilters?.q || '');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [allocating, setAllocating] = useState<string | null>(null);
  const [productView, setProductView] = useState<Product | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [orderViewId, setOrderViewId] = useState<string | null>(null);
  const [orderDetail, setOrderDetail] = useState<SaleOrder | null>(null);
  const [orderDetailError, setOrderDetailError] = useState('');
  const [chartRange, setChartRange] = useState('daily');
  const statusFilter = productFilters?.status || 'all';
  const sort = productFilters?.sort || 'newest';
  const { products = [], page = 1, pageSize = 10, total = 0 } = listing || {};
  const { orders = [], nextCursor, previousCursor } = orderList || {};
  const [draft, setDraft] = useState(null);
  const [editingId, setEditingId] = useState('');
  const [adjustingId, setAdjustingId] = useState('');
  const [adjustment, setAdjustment] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [history, setHistory] = useState({});

  async function api(path: string, options: RequestInit = {}) {
    const response = await fetch(path, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers
      }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'The admin request failed.');
    if (options.method && options.method !== 'GET') router.flushByCacheTags('admin');
    return data;
  }

  function login(event: React.FormEvent) {
    event.preventDefault();
    loginForm.post('/account/admin/login', { onFinish: () => loginForm.reset('password') });
  }

  function visit(values: Record<string, string | number>, refresh = false) {
    router.get('/admin', values, {
      preserveState: true, preserveScroll: true, replace: refresh,
      only: ['tab', 'tabs', 'productFilters', 'listing', 'orderList', 'dashboard', 'orderFilters', 'insightDays', 'insights', 'categoryOptions'],
      onStart: () => setLoading(true), onFinish: () => setLoading(false),
    });
  }

  function visitProducts(values: Record<string, string | number> = {}, refresh = false) {
    visit({ tab: 'Products', q: query.trim(), status: statusFilter, sort, page, category: productFilters?.category || '', pageSize, ...values }, refresh);
  }

  useEffect(() => {
    if (tab === 'Products') setQuery(productFilters?.q || '');
  }, [tab, productFilters?.q]);

  useEffect(() => {
    if (tab !== 'Products' || query.trim() === (productFilters?.q || '')) return;
    const timer = setTimeout(() => visitProducts({ page: 1 }, true), 250);
    return () => clearTimeout(timer);
  }, [query, tab, productFilters?.q, statusFilter, sort]);

  useEffect(() => {
    if (!orderViewId || tab !== 'Orders') return;
    const controller = new AbortController();
    setOrderDetail(null);
    setOrderDetailError('');
    api('/api/admin/orders/' + encodeURIComponent(orderViewId), { signal: controller.signal }).then(setOrderDetail)
      .catch(failure => { if (!controller.signal.aborted) setOrderDetailError(failure.message); });
    return () => controller.abort();
  }, [orderViewId, tab]);

  function newDraft() {
    setMessage('');
    setEditingId('');
    setDraft({ name: '', slug: '', sku: '', description: '', price: '', originalPrice: '', category: 'UNISEX', subcategory: '', stock: '0', images: '', sizes: 'S,M,L,XL', status: 'active', featured: false });
  }

  function editProduct(product) {
    setEditingId(product._id);
    setDraft({
      name: product.name || '',
      slug: product.slug || '',
      sku: product.sku || '',
      description: product.description || '',
      price: String(product.price ?? ''),
      originalPrice: String(product.originalPrice ?? ''),
      category: product.category || 'UNISEX',
      subcategory: product.subcategory || '',
      stock: String(product.stock ?? 0),
      images: (product.images || []).join('\n'),
      sizes: (product.sizes || []).join(','),
      status: product.active === false ? 'draft' : 'active',
      featured: Boolean(product.featured)
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveProduct(event) {
    event.preventDefault();
    try {
      const payload = {
        ...draft,
        price: Number(draft.price),
        originalPrice: draft.originalPrice === '' ? null : Number(draft.originalPrice),
        stock: Number(draft.stock),
        images: draft.images.split(/\r?\n/).map(image => image.trim()).filter(Boolean),
        sizes: draft.sizes.split(',').map(size => size.trim().toUpperCase()).filter(Boolean)
      };
      const previousImages = products.find(product => product._id === editingId)?.images || [];
      const removedImages = previousImages.filter(image => isUploadedBlobUrl(image) && !payload.images.includes(image));
      const data = await api(editingId ? `/api/admin/products/${editingId}` : '/api/admin/products', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      setMessage(editingId ? 'Product changes saved.' : 'Product created.');
      setDraft(null);
      setEditingId('');
      if (!data?._id) throw new Error('Product save returned an invalid response.');
      const deletionFailures = await removeUnreferencedImages(removedImages);
      if (deletionFailures) setMessage(`Product saved. ${deletionFailures} removed image${deletionFailures === 1 ? '' : 's'} could not be deleted.`);
      visitProducts({ page: 1 }, true);
    } catch (error) {
      setMessage(error.message || 'Could not save product.');
    }
  }

  async function removeUnreferencedImages(images: string[]) {
    let failures = 0;
    for (const url of images) {
      try {
        await api('/api/admin/media', { method: 'DELETE', body: JSON.stringify({ url }) });
      } catch {
        failures++;
      }
    }
    return failures;
  }

  function removeDraftImage(image: string) {
    setDraft(current => ({ ...current, images: current.images.split(/\r?\n/).filter(value => value.trim() !== image).join('\n') }));
  }

  async function removeProduct(product) {
    if (!window.confirm(`Delete “${product.name}”? Products referenced by orders cannot be deleted.`)) return;
    try {
      await api(`/api/admin/products/${product._id}`, { method: 'DELETE' });
      setMessage('Product deleted.');
      const deletionFailures = await removeUnreferencedImages((product.images || []).filter(isUploadedBlobUrl));
      if (deletionFailures) setMessage(`Product deleted. ${deletionFailures} image${deletionFailures === 1 ? '' : 's'} could not be deleted because they are still in use.`);
      visitProducts({ page: products.length === 1 ? Math.max(1, page - 1) : page }, true);
    } catch (error) {
      setMessage(error.message || 'Could not delete product.');
    }
  }

  async function adjustStock(event, productId) {
    event.preventDefault();
    try {
      const change = Number(adjustment);
      if (!Number.isSafeInteger(change) || change === 0) throw new Error('Enter a non-zero whole-number adjustment.');
      await api(`/api/admin/products/${productId}/stock`, {
        method: 'POST',
        body: JSON.stringify({ change, reason: adjustmentReason })
      });
      setMessage('Stock adjustment recorded.');
      setAdjustingId('');
      setAdjustment('');
      setAdjustmentReason('');
      setHistory(current => ({ ...current, [productId]: null }));
      visitProducts({}, true);
    } catch (error) {
      setMessage(error.message || 'Could not adjust stock.');
    }
  }

  async function toggleHistory(productId) {
    if (history[productId]) {
      setHistory(current => ({ ...current, [productId]: null }));
      return;
    }
    try {
      const rows = await api(`/api/admin/products/${productId}/inventory-history`);
      setHistory(current => ({ ...current, [productId]: rows }));
    } catch (error) {
      setMessage(error.message || 'Could not load inventory history.');
    }
  }

  async function allocateStock(order: SaleOrder) {
    setAllocating(order.id);
    try {
      await api(`/api/admin/orders/${order.id}/allocate-stock`, { method: 'POST' });
      setMessage('Inventory allocated to this order.');
      setOrderViewId(null);
      router.reload({ only: ['orderList'] });
    } catch (error) {
      setMessage(error.message || 'Could not allocate inventory.');
    } finally {
      setAllocating(null);
    }
  }

  async function bulkStatus(active: boolean) {
    const ids = selection.filter(id => products.some(row => row.id === id));
    if (!ids.length) return;
    try {
      const result = await api('/api/admin/products/bulk-status', { method: 'POST', body: JSON.stringify({ ids, active }) });
      setSelection([]);
      setMessage(`${result.updated} products updated.`);
      visitProducts({}, true);
    } catch (failure) { setMessage(failure.message); }
  }

  async function duplicateProduct(id: string) {
    try {
      const result = await api(`/api/admin/products/${id}/duplicate`, { method: 'POST' });
      setMessage('A draft copy was created.');
      visitProducts({ page: 1, q: result.slug, status: 'all' }, true);
    } catch (failure) { setMessage(failure.message); }
  }

  async function saveFulfilment(event: React.FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      await api(`/api/admin/orders/${id}/fulfilment`, {
        method: 'PATCH',
        body: JSON.stringify({ fulfilmentStatus: fields.get('fulfilmentStatus'), trackingReference: fields.get('trackingReference') || null, courier: fields.get('courier') || null, estimatedDelivery: fields.get('estimatedDelivery') || null }),
      });
      setOrderViewId(null);
      setMessage('Fulfilment saved.');
      router.reload({ only: ['orderList'] });
    } catch (failure) { setMessage(failure.message); }
  }

  async function reviewOrderRequest(id: string, kind: string, state: string) {
    if (!window.confirm('Confirm ' + state + ' status for this request?')) return;
    try {
      const path = '/api/admin/orders/' + id;
      await api(path + '/requests/' + kind, { method: 'PATCH', body: JSON.stringify({ state }) });
      setOrderDetail(await api(path));
      setMessage('Request updated.');
    } catch (failure) { setMessage(failure.message); }
  }

  const exportParams = new URLSearchParams({ sort, q: query, status: statusFilter, category: productFilters?.category || '' });

  async function importCsv(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 1024 * 1024) throw new Error('CSV files must be 1 MB or smaller.');
      const rows = parseCsvRows(await file.text());
      const headers = rows.shift()?.map(value => value.trim().toLowerCase()) || [];
      const required = ['name', 'slug', 'price'];
      if (!required.every(field => headers.includes(field))) throw new Error('CSV must include name, slug and price columns.');
      const imported = rows.map(row => Object.fromEntries(headers.map((header, index) => [header, row[index] || ''])))
        .map(row => ({
          ...row,
          category: row.category || undefined,
          price: Number(row.price),
          originalPrice: row.originalprice ? Number(row.originalprice) : Number(row.price),
          stock: row.stock ? Number(row.stock) : 0,
          images: row.images ? row.images.split('|').map(value => value.trim()).filter(Boolean) : [],
          sizes: row.sizes ? row.sizes.split('|').map(value => value.trim().toUpperCase()).filter(Boolean) : [],
          status: row.status === 'draft' ? 'draft' : 'active',
          featured: ['true', '1', 'yes'].includes(String(row.featured).toLowerCase())
        }));
      const result = await api('/api/admin/products/import', { method: 'POST', body: JSON.stringify({ products: imported }) });
      setMessage(`CSV import complete: ${result.created} created, ${result.skipped} existing products left unchanged.`);
      visitProducts({ page: 1, q: '' }, true);
    } catch (error) {
      setMessage(error.message || 'Could not import the product CSV.');
    }
  }

  const dashboardStats = dashboard?.stats || {};
  const salesSeries = dashboard?.sales?.[chartRange] || [];
  const imagePreview = draft?.images.split(/\r?\n/).map(image => image.trim()).filter(Boolean) || [];

  return <main className="admin-page content-width">
    <Head title={auth ? (tab === 'Overview' ? 'Admin Dashboard' : tab) : 'Admin sign in'} />
    {!auth ? <form className="admin-login" onSubmit={login}>
      <div className="adm-brand"><span className="adm-brand-mark" aria-hidden="true">V</span><span><strong>{storefrontName}</strong><small>Store Manager</small></span></div>
      <h1>Administrator sign in</h1>
      <label>Email<input type="email" autoComplete="username" value={loginForm.data.email} onChange={event => loginForm.setData('email', event.target.value)} required /></label>
      <label>Password<input type="password" autoComplete="current-password" value={loginForm.data.password} onChange={event => loginForm.setData('password', event.target.value)} required /></label>
      <button className="adm-btn primary" disabled={loginForm.processing}>Sign in <ArrowRight size={16} /></button><Link href="/">Back to store</Link>
      {(errors.email || flash || message) && <p role="status">{errors.email || flash || message}</p>}
    </form> : <>
      <WorkspaceHeading title={tab === 'Overview' ? 'Dashboard' : tab} subtitle={{
        Overview: 'Sales, catalogue and inventory at a glance',
        Products: 'Manage your catalogue, pricing and stock',
        Orders: 'Review payments and manage fulfilment',
        Analytics: 'Track sales and activity across your store',
      }[tab]}
        actions={tab === 'Overview' && has('products.create') && has('products.view') && <button className="adm-btn primary" onClick={() => { newDraft(); visitProducts({ page: 1 }); }}><Plus size={16} /> Add product</button>} />
      {message && <p className="admin-message" role="status">{message}</p>}
      {(tab === 'Overview' || tab === 'Analytics') && <section className="admin-overview">
        <WorkspaceStats metrics={[
          ['Products', dashboardStats.totalProducts], ['Registered customers', dashboardStats.totalCustomers],
          ['Orders', dashboardStats.totalOrders], ['Paid orders', dashboardStats.totalSales],
          ['Collected revenue', dashboardStats.totalRevenue == null ? null : money(dashboardStats.totalRevenue)],
          ['Pending payments', dashboardStats.pendingOrders], ['Delivered orders', dashboardStats.deliveredOrders],
          ['Cancelled payments', dashboardStats.cancelledPayments], ['Open order requests', dashboardStats.openOrderRequests], ['Low-stock products', dashboardStats.lowStockProducts],
        ]} />
        <p className="admin-data-note">Collected revenue reflects captured payments before refunds, product costs and expenses.</p>
        <section className="admin-chart-panel"><div className="admin-section-heading"><div><h3>Paid sales</h3><p>Successful payments · INR</p>{has('reports.export') && <a className="text-button" href="/api/admin/reports/sales.xlsx">Export monthly sales to Excel</a>}</div><div className="admin-chart-tabs">{[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(([value, label]) => <button className={chartRange === value ? 'active' : ''} key={value} onClick={() => setChartRange(value)}>{label}</button>)}</div></div>
          <Suspense fallback={<p role="status">Loading sales chart…</p>}>
            <SalesTrend rows={salesSeries} money={money} />
          </Suspense>
        </section>
        {tab === 'Analytics' && insights && <>
          <label className="adm-period-filter">Store activity range <select value={insightDays}
            onChange={event => visit({ tab: 'Analytics', days: Number(event.target.value) })}>
            {[7, 30, 90].map(days => <option key={days} value={days}>Last {days} days</option>)}
          </select></label>
          <Suspense fallback={<div className="adm-skeleton-panel" aria-label="Loading analytics" />}>
            <TrafficPanel insights={insights} />
          </Suspense>
        </>}
        {dashboard && <div className="account-grid">
          <section className="admin-list"><h2>Best sellers</h2>
            {dashboard.bestSelling.length ? dashboard.bestSelling.map(row => <div className="admin-row" key={row._id}><strong>{row.name}</strong><span>{row.quantity} sold · {money(row.revenue)}</span></div>) : <p className="admin-empty-note">No captured product sales.</p>}
          </section>
          <section className="admin-list"><h2>Low inventory</h2>
            {dashboard.lowStock.length ? dashboard.lowStock.map(row => <div className="admin-row" key={row.id}><strong>{row.name}</strong><span>{row.stock} left</span></div>) : <p className="admin-empty-note">No active products have five or fewer units.</p>}
          </section>
        </div>}
      </section>}
      {tab === 'Products' && <section className="admin-products">
        <div className="admin-products-toolbar">
          <label>Search products<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, SKU, category or slug" /></label>
          <label>Status<select value={statusFilter} onChange={event => visitProducts({ page: 1, status: event.target.value })}><option value="all">All statuses</option><option value="active">Active</option><option value="draft">Draft</option></select></label>
          <label>Category<select value={productFilters?.category || ''} onChange={event => visitProducts({ category: event.target.value, page: 1 })}>
            <option value="">All categories</option>{categoryOptions.map(row => <option key={row.key} value={row.key}>{row.label}</option>)}
          </select></label>
          <label>Rows<select value={pageSize} onChange={event => visitProducts({ pageSize: Number(event.target.value), page: 1 })}>
            {[10, 20, 50].map(size => <option value={size} key={size}>{size}</option>)}
          </select></label>
          <label>Sort<select value={sort} onChange={event => visitProducts({ page: 1, sort: event.target.value })}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name-asc">Name</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="stock-asc">Stock: low to high</option><option value="stock-desc">Stock: high to low</option></select></label>
          {has('products.export') && <a className="button button-outline" href={`/api/admin/products/export?${exportParams}`}>EXPORT CSV</a>}
          {has('products.create') && <><label className="button button-outline admin-import-button">IMPORT CSV<input type="file" accept=".csv,text/csv" onChange={importCsv} /></label>
          <button className="button button-dark" onClick={newDraft}>ADD PRODUCT <Plus size={15} /></button></>}
        </div>
        {draft && <WorkspaceDialog title={editingId ? 'Edit product' : 'Create product'} onClose={() => { setDraft(null); setEditingId(''); }}>
          <form className="admin-product-form admin-product-form-wide" onSubmit={saveProduct}>
          {message && <p className="admin-message" role="status">{message}</p>}
          <div className="admin-product-fields">
            {[['name', 'Product name'], ['slug', 'Product URL slug'], ['sku', 'SKU'], ['category', 'Category'], ['subcategory', 'Subcategory'], ['price', 'Selling price (INR)'], ['originalPrice', 'Original price / MRP (INR)'], ['stock', 'Total stock']].map(([key, label]) => <label key={key}>{label}<input required={['name', 'slug', 'category', 'price'].includes(key)} type={['price', 'originalPrice', 'stock'].includes(key) ? 'number' : 'text'} min={['price', 'originalPrice'].includes(key) ? '0.01' : key === 'stock' ? '0' : undefined} step={['price', 'originalPrice'].includes(key) ? '0.01' : key === 'stock' ? '1' : undefined} value={draft[key]} onChange={event => setDraft(current => ({ ...current, [key]: event.target.value }))} /></label>)}
            <label>Description<textarea value={draft.description} onChange={event => setDraft(current => ({ ...current, description: event.target.value }))} rows={3} /></label>
            <label>Image URLs (one per line)<textarea value={draft.images} onChange={event => setDraft(current => ({ ...current, images: event.target.value }))} rows={3} placeholder="Upload images to add Blob URLs; existing URLs remain supported." /></label>
            <AdminImageUpload multiple onUploaded={url => setDraft(current => ({ ...current, images: [current.images, url].filter(Boolean).join('\n') }))} />
            <label>Sizes (comma separated)<input value={draft.sizes} onChange={event => setDraft(current => ({ ...current, sizes: event.target.value }))} placeholder="XS,S,M,L,XL,XXL" /></label>
            <label>Status<select value={draft.status} onChange={event => setDraft(current => ({ ...current, status: event.target.value }))}><option value="active">Active</option><option value="draft">Draft</option></select></label>
            <label className="admin-check-field"><input type="checkbox" checked={draft.featured} onChange={event => setDraft(current => ({ ...current, featured: event.target.checked }))} /> Featured product</label>
          </div>
          {draft.price && draft.originalPrice && Number(draft.originalPrice) >= Number(draft.price) && <p className="admin-discount-preview">{Math.round((1 - Number(draft.price) / Number(draft.originalPrice)) * 100)}% discount · selling price {money(draft.price)}</p>}
          {imagePreview.length > 0 && <div className="admin-image-previews">{imagePreview.map((image, index) => <div className="admin-image-preview" key={`${image}-${index}`}>
            <img src={image} alt={`Product preview ${index + 1}`} onError={event => { event.currentTarget.hidden = true; }} />
            <button type="button" className="adm-icon-btn" aria-label={`Remove product image ${index + 1}`} onClick={() => removeDraftImage(image)}><Trash2 size={13} /></button>
          </div>)}</div>}
          <button className="adm-btn primary">{editingId ? 'Save changes' : 'Create product'} <Check size={15} /></button>
        </form></WorkspaceDialog>}
        {productView && <WorkspaceDialog title={productView.name} onClose={() => setProductView(null)}>
          <div className="adm-product-details">
            {productView.images[0] && <img src={productView.images[0]} alt="" />}
            <p>{productView.description || 'No description.'}</p>
            <p>{money(productView.price)} · {productView.stock} in stock · {productView.sizes.join(', ')}</p>
            {productView.active && <Link href={`/products/${productView.slug}`} className="adm-btn ghost" onClick={() => setProductView(null)}>View storefront product</Link>}
          </div>
        </WorkspaceDialog>}
        <div className="adm-card"><header className="adm-card-head"><h2>Catalogue ({total})</h2>
          {has('products.update') && products.length > 0 && <div className="adm-button-row">
            <button className="adm-btn ghost tiny" disabled={!products.some(product => selection.includes(product.id))} onClick={() => bulkStatus(true)}>Publish selected</button>
            <button className="adm-btn ghost tiny" disabled={!products.some(product => selection.includes(product.id))} onClick={() => bulkStatus(false)}>Draft selected</button>
          </div>}
        </header>
        <div className="adm-table-wrap"><table className="adm-table">
          <thead><tr>
            <th className="check">{has('products.update') && products.length > 0 && <input type="checkbox" aria-label="Select this page"
              checked={products.every(product => selection.includes(product.id))} onChange={event => setSelection(event.target.checked ? products.map(product => product.id) : [])} />}</th>
            <th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Actions</th>
          </tr></thead>
          <tbody>{products.map(product => <React.Fragment key={product.id}>
            <tr>
              <td>{has('products.update') && <input type="checkbox" aria-label={`Select ${product.name}`} checked={selection.includes(product.id)}
                onChange={event => setSelection(current => event.target.checked ? [...current, product.id] : current.filter(id => id !== product.id))} />}</td>
              <td><div className="adm-product-cell">{product.images?.[0] ? <img src={product.images[0]} loading="lazy" alt="" /> : <Package size={19} />}
                <div><strong>{product.name}</strong><small>{product.sku || product.slug}</small></div></div></td>
              <td>{product.category}{product.subcategory ? ` / ${product.subcategory}` : ''}</td>
              <td><strong>{money(product.price)}</strong>{product.originalPrice > product.price && <del className="strike">{money(product.originalPrice)}</del>}</td>
              <td>{product.stock}</td><td><span className={`adm-badge tone-${product.active ? 'green' : 'grey'}`}>{product.active ? 'Published' : 'Draft'}</span></td>
              <td><div className="adm-button-row">
                <button type="button" className="adm-icon-btn" title="View product" aria-label={`View ${product.name}`} onClick={() => setProductView(product)}><Eye size={15} /></button>
                {has('products.update') && <><button type="button" className="adm-icon-btn" title="Edit product" aria-label={`Edit ${product.name}`} onClick={() => { setMessage(''); editProduct(product); }}><Pencil size={15} /></button>
                  <button type="button" className="adm-icon-btn" title="Adjust stock" aria-label={`Adjust stock for ${product.name}`} onClick={() => { setAdjustingId(adjustingId === product.id ? '' : product.id); setAdjustment(''); }}><Archive size={15} /></button></>}
                <button type="button" className="adm-icon-btn" title="Inventory history" aria-label={`History for ${product.name}`} onClick={() => toggleHistory(product.id)}><History size={15} /></button>
                {has('products.create') && <button type="button" className="adm-icon-btn" title="Duplicate product" aria-label={`Duplicate ${product.name}`} onClick={() => duplicateProduct(product.id)}><Copy size={15} /></button>}
                {has('products.delete') && <button type="button" className="adm-icon-btn" title="Delete product" aria-label={`Delete ${product.name}`} onClick={() => removeProduct(product)}><Trash2 size={15} /></button>}
              </div></td>
            </tr>
            {(adjustingId === product.id || history[product.id]) && <tr><td colSpan={7}>
              {adjustingId === product.id && <form className="admin-stock-adjustment" onSubmit={event => adjustStock(event, product.id)}><label>Change (+ / −)<input type="number" step="1" value={adjustment} onChange={event => setAdjustment(event.target.value)} required /></label><label>Reason<input value={adjustmentReason} onChange={event => setAdjustmentReason(event.target.value)} maxLength={240} required /></label><button className="adm-btn primary">Record adjustment</button></form>}
              {history[product.id] && <div className="admin-history"><strong>Inventory history</strong>{history[product.id].length ? history[product.id].map(entry => <small key={entry._id}>{new Date(entry.createdAt).toLocaleString()} · {entry.change > 0 ? '+' : ''}{entry.change} ({entry.previousStock} → {entry.newStock}) · {entry.reason} · {entry.adminEmail}</small>) : <small>No stock adjustments recorded.</small>}</div>}
            </td></tr>}
          </React.Fragment>)}</tbody>
        </table></div>
          {loading && <p role="status">Loading products…</p>}
          {!loading && !products.length && <p className="admin-empty-note">No products match these filters.</p>}
          <div className="admin-pagination"><span>Page {page} of {Math.max(1, Math.ceil(total / pageSize))}</span><button disabled={page <= 1} onClick={() => visitProducts({ page: page - 1 })}>PREVIOUS</button><button disabled={page >= Math.ceil(total / pageSize)} onClick={() => visitProducts({ page: page + 1 })}>NEXT</button></div>
        </div>
      </section>}
      {tab === 'Orders' && <div className="admin-list"><h2>Orders</h2>
        {has('reports.export') && <a className="adm-btn ghost" href={'/api/admin/reports/orders.xlsx?' + new URLSearchParams(orderFilters || undefined)}>Export filtered orders</a>}
        <form className="admin-products-toolbar" key={JSON.stringify(orderFilters)} onSubmit={event => {
          event.preventDefault();
          const values = Object.fromEntries(new FormData(event.currentTarget));
          visit({ tab: 'Orders', ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value)])) });
        }}>
          <label>Search<input name="q" defaultValue={orderFilters?.q} placeholder="Order ID, name, email or phone" maxLength={100} /></label>
          <label>Payment<select name="payment" defaultValue={orderFilters?.payment || ''}><option value="">All</option>
            {['paid', 'pending', 'failed', 'cancelled'].map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label>Fulfilment<select name="fulfilment" defaultValue={orderFilters?.fulfilment || ''}><option value="">All</option>
            {orderStages.map(value => <option value={value} key={value}>{stageName(value)}</option>)}
          </select></label>
          <label>From<input name="from" type="date" defaultValue={orderFilters?.from} /></label>
          <label>To<input name="to" type="date" defaultValue={orderFilters?.to} /></label>
          <button className="adm-btn ghost">Filter orders</button>
        </form>
        {loading && <p role="status">Updating orders…</p>}
        <div className="adm-table-wrap"><table className="adm-table">
          <thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Payment</th><th>Fulfilment</th><th>Actions</th></tr></thead>
          <tbody>{orders.map(order => <tr key={order.id}>
            <td><strong>#{order.id.slice(-7)}</strong><br />{new Date(order.createdAt).toLocaleDateString()}</td>
            <td>{order.customer?.name || 'Guest'}<br />{order.customer?.email}</td>
            <td>{money(order.amount)}</td>
            <td><span className={`adm-badge tone-${order.paymentStatus === 'paid' ? 'green' : 'gold'}`}>{order.paymentStatus || 'Unknown'}</span></td>
            <td>{order.stockReview ? 'Stock review required' : order.fulfilmentStatus || 'unfulfilled'}</td>
            <td><button type="button" className="adm-icon-btn" title="View order" aria-label={`View order ${order.id.slice(-7)}`}
              onClick={() => { setMessage(''); setOrderViewId(order.id); }}><Eye size={16} /></button></td>
          </tr>)}
            {!orders.length && <tr><td colSpan={6}>No orders match these filters.</td></tr>}
          </tbody>
        </table></div>
        {orderViewId && <WorkspaceDialog title={`Order #${orderViewId.slice(-7)}`} onClose={() => setOrderViewId(null)}>
          {orderDetailError && <p className="admin-message" role="alert">{orderDetailError}</p>}
          {message && <p className="admin-message" role="status">{message}</p>}
          {!orderDetail && !orderDetailError && <div className="adm-skeleton-panel" aria-label="Loading order" />}
          {orderDetail && <OrderDetails order={orderDetail} canEdit={has('orders.update')} allocating={Boolean(allocating)} onReview={(kind, state) => reviewOrderRequest(orderDetail.id, kind, state)}
            onAllocate={() => { void allocateStock(orderDetail); }}
            onSave={event => saveFulfilment(event, orderDetail.id)} />}
        </WorkspaceDialog>}
        <div className="admin-pagination"><button disabled={!previousCursor || loading} onClick={() => previousCursor && visit({ ...orderFilters, tab: 'Orders', before: previousCursor })}>Previous</button><button disabled={!nextCursor || loading} onClick={() => nextCursor && visit({ ...orderFilters, tab: 'Orders', cursor: nextCursor })}>Next</button></div>
      </div>}
    </>}
  </main>;
}


function OrderDetails({ order, canEdit, allocating, onAllocate, onSave, onReview }: {
  order: SaleOrder; canEdit: boolean; allocating: boolean; onAllocate: () => void; onSave: (event: React.FormEvent<HTMLFormElement>) => void; onReview: (kind: string, state: string) => void;
}) {
  const stages: readonly string[] = orderStages;
  const current = order.fulfilmentStatus || stages[0];
  const next = stages[stages.indexOf(current) + 1];
  const customer = order.customer;
  return <div className="adm-product-details">
    <p>{customer?.name || 'Guest'} · {customer?.email} · {customer?.phone}</p>
    {customer?.address && <p>{[customer.address, customer.city, customer.state, customer.pincode].filter(Boolean).join(', ')}</p>}
    <p>{money(order.amount)} · Payment {order.paymentStatus || 'unknown'} · {current}</p>
    {order.paymentId && <p>Payment ID {order.paymentId}</p>}
    {order.trackingReference && <p>Tracking {order.trackingReference}</p>}
    {order.items?.length > 0 && <ul>{order.items.map((item, index) => <li key={index}>{item.qty} × {item.name} · {item.size}</li>)}</ul>}
    {Boolean(order.events?.length) && <section><h3>Order activity</h3><ol>{order.events?.map((event, index) => <li key={index}>{stageName(event.stage)} · {new Date(event.createdAt).toLocaleString()}</li>)}</ol></section>}
    {order.requests?.map(request => <section key={request.kind}><h3>{request.kind} request · {request.state}</h3><p>{request.reason}</p>
      {canEdit && request.state === 'pending' && <div className="adm-button-row">
        {request.kind === 'return' && <button type="button" className="adm-btn secondary" onClick={() => onReview(request.kind, 'approved')}>Approve return</button>}
        <button type="button" className="adm-btn ghost" onClick={() => onReview(request.kind, 'rejected')}>Reject request</button>
      </div>}
    </section>)}
    {order.stockReview && canEdit && <button className="adm-btn ghost" disabled={allocating} onClick={onAllocate}>{allocating ? 'Allocating…' : 'Allocate stock'}</button>}
    {order.paymentStatus === 'paid' && !order.stockReview && canEdit && <form className="admin-product-form" onSubmit={onSave}>
      <label>Fulfilment status<select name="fulfilmentStatus" defaultValue={current}>
        {[current, next].filter(Boolean).map(step => <option value={step} key={step}>{stageName(step)}</option>)}
      </select></label>
      <label>Tracking reference<input name="trackingReference" defaultValue={order.trackingReference || ''} maxLength={100} /></label>
      <label>Courier<input name="courier" defaultValue={order.courier || ''} maxLength={100} /></label>
      <label>Estimated delivery<input name="estimatedDelivery" type="date" defaultValue={order.estimatedDelivery?.slice(0, 10) || ''} /></label>
      <button className="adm-btn primary">Save fulfilment</button>
    </form>}
  </div>;
}
