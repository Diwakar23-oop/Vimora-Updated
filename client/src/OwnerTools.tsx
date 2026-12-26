import React, { useEffect, useState, type FormEvent } from 'react';
import { Link, router } from '@inertiajs/react';
import WorkspaceDialog from './WorkspaceDialog';
import AdminImageUpload from './AdminImageUpload';
import { Eye, Plus, Trash2 } from 'lucide-react';

type OwnerTab = 'categories' | 'banners' | 'collections' | 'enquiries';
type ProductChoice = { id: string; name: string; slug: string };
export type OwnerRow = {
  id?: string; key?: string; label?: string; title?: string; slug?: string; image?: string; mobileImage?: string;
  subtitle?: string; actionLabel?: string; actionPath?: string; description?: string; active?: boolean; position?: number;
  products?: { product: ProductChoice }[];
  name?: string; email?: string; subject?: string; message?: string; notes?: string; status?: string; readAt?: string;
};

const tabs = { categories: 'Categories', banners: 'Hero banners', collections: 'Collections', enquiries: 'Enquiries' };
const singular = { categories: 'category', banners: 'banner', collections: 'collection' };
const statuses = [['new', 'New'], ['in_progress', 'In progress'], ['resolved', 'Resolved'], ['archived', 'Archived']];

async function ownerRequest<T>(path: string, method = 'GET', body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/admin/owner/' + path, {
    method, signal,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'The request failed.');
  if (method !== 'GET') router.flushByCacheTags('admin');
  return data;
}

interface Props {
  tab: OwnerTab; rows: OwnerRow[]; page: number; pageSize: number; q: string; enquiryStatus: string; selected: string;
}

export default function OwnerTools({ tab, rows, page, pageSize, q, enquiryStatus, selected }: Props) {
  const [editor, setEditor] = useState<OwnerRow | null>(null);
  const [enquiry, setEnquiry] = useState<OwnerRow | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { setEditor(null); setEnquiry(null); setMessage(''); setError(''); }, [tab]);

  useEffect(() => {
    if (tab !== 'enquiries' || !selected) return;
    const controller = new AbortController();
    ownerRequest<OwnerRow>('enquiries/' + encodeURIComponent(selected), 'GET', undefined, controller.signal)
      .then(row => {
        setEnquiry(row);
        if (!row.readAt) {
          return ownerRequest('enquiries/' + row.id, 'PATCH', {}, controller.signal)
            .then(() => router.reload({ only: ['ownerItems'] }));
        }
      }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [tab, selected]);

  async function save(data: object) {
    setBusy(true);
    setError('');
    try {
      const id = editor?.id ?? (tab === 'categories' ? editor?.key : undefined);
      await ownerRequest(tab + (id ? '/' + encodeURIComponent(id) : ''), id ? 'PATCH' : 'POST', data);
      setEditor(null);
      setMessage('Changes saved.');
      router.reload({ only: ['ownerItems'] });
    } catch (failure) {
      setError(failure.message);
    } finally { setBusy(false); }
  }

  async function remove(row: OwnerRow) {
    if (!window.confirm(`Delete “${row.title || row.label}”?`)) return;
    setBusy(true);
    setError('');
    try {
      await ownerRequest(tab + '/' + encodeURIComponent(row.id || row.key), 'DELETE');
      setMessage('Deleted.');
      router.reload({ only: ['ownerItems'] });
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  async function saveEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await ownerRequest('enquiries/' + enquiry.id, 'PATCH', { status: fields.get('status'), notes: fields.get('notes') || null });
      setMessage('Enquiry updated.');
      router.get('/system', { tab, q, enquiryStatus, page }, { preserveScroll: true, preserveState: true, onSuccess: () => setEnquiry(null) });
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  const listUrl = (target: number) => ({ tab, q, enquiryStatus, page: target });
  return <section className="adm-owner-section">
    <div className="adm-page-head">
      <h1>{tabs[tab]}</h1>
      {tab === 'enquiries' ? <a className="adm-btn ghost" href={`/api/admin/owner/enquiries/export.csv?${new URLSearchParams({ q, enquiryStatus })}`}>Export CSV</a> :
        <button type="button" className="adm-btn primary" onClick={() => setEditor({ active: tab === 'categories', position: 0 })}>
          <Plus size={16} /> Add {singular[tab]}
        </button>}
    </div>
    {error && <p className="admin-message" role="alert">{error}</p>}
    {message && <p className="admin-message" role="status">{message}</p>}
    {editor && tab !== 'enquiries' && <ContentEditor key={editor.id || editor.key || 'new'} tab={tab} row={editor}
      onSave={save} onClose={() => setEditor(null)} busy={busy} error={error} />}
    {tab === 'enquiries' && <form className="admin-products-toolbar" onSubmit={event => {
      event.preventDefault();
      router.get('/system', { tab, ...Object.fromEntries(new FormData(event.currentTarget)) });
    }}>
      <label>Search<input name="q" defaultValue={q} placeholder="Name, email or subject" /></label>
      <label>Status<select name="enquiryStatus" defaultValue={enquiryStatus}><option value="">All open and resolved</option>
        {statuses.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select></label><button className="adm-btn ghost">Apply filters</button>
    </form>}
    {enquiry && tab === 'enquiries' && <form key={enquiry.id} className="admin-product-form adm-form-inline" onSubmit={saveEnquiry}>
      <div className="adm-card-head"><div><h2>{enquiry.subject}</h2><p>{enquiry.name} · {enquiry.email}</p></div>
        <Link href="/system" data={listUrl(page)} preserveScroll className="adm-btn ghost" onClick={() => setEnquiry(null)}>Close</Link></div>
      <p className="adm-entry-description">{enquiry.message}</p>
      <label>Status<select name="status" defaultValue={enquiry.status}>{statuses.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label>Internal notes<textarea name="notes" rows={3} maxLength={3000} defaultValue={enquiry.notes || ''} /></label>
      <div className="adm-button-row"><button className="adm-btn primary" disabled={busy}>Save changes</button>
        <a className="adm-btn ghost" href={'mailto:' + encodeURIComponent(enquiry.email || '')}>Reply by email</a></div>
    </form>}
    <div className="adm-table-wrap">
      <table className="adm-table compact">
        <thead><tr><th>{tab === 'enquiries' ? 'Enquiry' : 'Name'}</th><th>{tab === 'enquiries' ? 'Status' : 'Visibility'}</th><th>Actions</th></tr></thead>
        <tbody>{rows.slice(0, pageSize).map(row => <tr key={row.id ?? row.key}>
          <td>{row.image && <div className="adm-entry"><img src={row.image} loading="lazy" alt="" /></div>}
            <strong>{row.label || row.title || row.subject}</strong>
            <div className="adm-row-meta">{row.key || row.slug || row.name}</div>
            {row.products && <div className="adm-row-meta">{row.products.length} products</div>}
          </td>
          <td>{tab === 'enquiries' ? (statuses.find(([value]) => value === row.status)?.[1] || row.status) : row.active ? 'Published' : 'Draft'}
            {tab === 'enquiries' && !row.readAt && <div className="adm-row-meta">Unread</div>}</td>
          <td><div className="adm-button-row">{tab === 'enquiries' ?
            <Link href="/system" data={{ ...listUrl(page), selected: row.id }} className="adm-btn ghost tiny"><Eye size={14} /> Open</Link> :
            <><button type="button" className="adm-btn ghost tiny" onClick={() => setEditor(row)}>Edit</button>
              <button type="button" className="adm-btn ghost tiny" disabled={busy} onClick={() => void remove(row)}><Trash2 size={14} /> Delete</button></>
          }</div></td>
        </tr>)}
          {!rows.length && <tr><td colSpan={3}>No {tabs[tab].toLowerCase()} to display.</td></tr>}
        </tbody>
      </table>
    </div>
    {(page > 1 || rows.length > pageSize) && <nav className="admin-pagination" aria-label="Results pages">
      {page > 1 && <Link href="/system" data={listUrl(page - 1)}>Previous</Link>}<span>Page {page}</span>
      {rows.length > pageSize && <Link href="/system" data={listUrl(page + 1)}>Next</Link>}
    </nav>}
  </section>;
}

function ContentEditor({ tab, row, onSave, onClose, busy, error }: {
  tab: Exclude<OwnerTab, 'enquiries'>; row: OwnerRow; onSave: (payload: object) => Promise<void>; onClose: () => void; busy: boolean; error: string;
}) {
  const [image, setImage] = useState(row.image || '');
  const [mobileImage, setMobileImage] = useState(row.mobileImage || '');
  const [products, setProducts] = useState<ProductChoice[]>(row.products?.map(({ product }) => product) || []);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<ProductChoice[]>([]);
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    if (tab !== 'collections') return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      ownerRequest<ProductChoice[]>('products?q=' + encodeURIComponent(query), 'GET', undefined, controller.signal)
        .then(rows => { setMatches(rows); setSearchError(''); })
        .catch(failure => { if (!controller.signal.aborted) setSearchError(failure.message); });
    }, 220);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [tab, query]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) || '').trim();
    const placement = { position: Number(text('position')), active: fields.has('active') };
    if (tab === 'categories') return void onSave({ ...placement, key: row.key || text('key'), label: text('label') });
    if (tab === 'banners') return void onSave({ ...placement, title: text('title'), subtitle: text('subtitle') || null,
      image, mobileImage: mobileImage || null, actionLabel: text('actionLabel'), actionPath: text('actionPath') });
    return void onSave({ ...placement, title: text('title'), slug: text('slug'), description: text('description') || null,
      image: image || null, productIds: products.map(({ id }) => id) });
  }

  return <WorkspaceDialog title={`${row.id || row.key ? 'Edit' : 'Add'} ${singular[tab]}`} onClose={onClose}>
    <form className="admin-product-form adm-form-inline" onSubmit={submit}>
    {error && <p role="alert" className="admin-message">{error}</p>}
    {tab === 'categories' ? <>
      <label>Category key<input name="key" required readOnly={Boolean(row.key)} defaultValue={row.key} maxLength={64} placeholder="Use the category value from your products" /></label>
      <label>Display name<input name="label" required defaultValue={row.label} maxLength={80} /></label>
    </> : <>
      <label>Title<input name="title" required defaultValue={row.title} maxLength={tab === 'banners' ? 90 : 120} /></label>
      <div className="admin-product-image-field">
        <span>{tab === 'banners' ? 'Desktop banner image' : 'Collection image'}</span>
        {image && <div className="adm-owner-image-preview"><img src={image} alt="" /><button type="button" className="adm-icon-btn" aria-label="Remove image" onClick={() => setImage('')}><Trash2 size={13} /></button></div>}
        <AdminImageUpload onUploaded={setImage} label="Choose image" />
      </div>
    </>}
    {tab === 'banners' && <>
      <label>Subtitle<input name="subtitle" defaultValue={row.subtitle || ''} maxLength={250} /></label>
      <div className="admin-product-image-field">
        <span>Mobile banner image</span>
        {mobileImage && <div className="adm-owner-image-preview"><img src={mobileImage} alt="" /><button type="button" className="adm-icon-btn" aria-label="Remove mobile image" onClick={() => setMobileImage('')}><Trash2 size={13} /></button></div>}
        <AdminImageUpload onUploaded={setMobileImage} label="Choose mobile image" />
      </div>
      <label>Button label<input name="actionLabel" required defaultValue={row.actionLabel || 'Shop now'} maxLength={40} /></label>
      <label>Button link<input name="actionPath" required defaultValue={row.actionPath || '/shop'} maxLength={350} /></label>
    </>}
    {tab === 'collections' && <>
      <label>Collection URL slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={row.slug} maxLength={80} /></label>
      <label>Description<textarea name="description" rows={3} defaultValue={row.description || ''} maxLength={800} /></label>
      <label>Find products<input type="search" value={query} maxLength={100} onChange={event => setQuery(event.target.value)} /></label>
      {searchError && <p role="alert">{searchError}</p>}
      {products.length > 0 && <div className="adm-button-row">{products.map(product => <button key={product.id} type="button"
        className="adm-btn ghost tiny" onClick={() => setProducts(current => current.filter(item => item.id !== product.id))}>Remove {product.name} ×</button>)}</div>}
      <fieldset className="adm-fieldset"><legend>Matching products</legend>{matches.map(product => {
        const checked = products.some(item => item.id === product.id);
        return <label key={product.id}><input type="checkbox" checked={checked} disabled={!checked && products.length >= 100}
          onChange={() => setProducts(current => checked ? current.filter(item => item.id !== product.id) : [...current, product])} />{product.name}</label>;
      })}{!matches.length && <p>No matching products.</p>}</fieldset>
    </>}
    <label>Display position<input name="position" type="number" min={0} max={10000} required defaultValue={row.position || 0} /></label>
    <label className="admin-check-field"><input type="checkbox" name="active" defaultChecked={row.active} /> Published</label>
    <div className="adm-button-row"><button className="adm-btn primary" disabled={busy}>Save</button><button className="adm-btn ghost" type="button" onClick={onClose}>Cancel</button></div>
  </form></WorkspaceDialog>;
}
