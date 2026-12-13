import React, { type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createInertiaApp, Head, Link, usePage } from '@inertiajs/react';
import { storefrontName, storefrontTitle } from './storefront-brand';
import './style.css';
import './responsive.css';
const loadStoreLayout = () => import('./StoreLayout');


type Page = ComponentType & { layout?: (page: ReactNode) => ReactNode };

class PageErrorBoundary extends React.Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="app-load-status" role="alert">
      <h1>This page couldn’t open</h1>
      <p>Reload the page to try again.</p>
      <button type="button" onClick={() => window.location.reload()}>Reload page</button>
    </main>;
  }
}

type StoreMetadata = {
  title?: string; description?: string; robots?: string; canonical?: string;
  type?: string; image?: string; structured?: Record<string, unknown>;
};

function Store() {
  const { screen, seo } = usePage<{ screen: string; seo?: StoreMetadata }>().props;
  return <Head title={seo?.title || storefrontTitle(screen)}>
    {seo?.description && <meta head-key="description" name="description" content={seo.description} />}
    {seo?.robots && <meta head-key="robots" name="robots" content={seo.robots} />}
    {seo?.canonical && <link head-key="canonical" rel="canonical" href={seo.canonical} />}
    {seo?.title && <meta head-key="og:title" property="og:title" content={seo.title} />}
    {seo?.description && <meta head-key="og:description" property="og:description" content={seo.description} />}
    {seo?.type && <meta head-key="og:type" property="og:type" content={seo.type} />}
    {seo?.canonical && <meta head-key="og:url" property="og:url" content={seo.canonical} />}
    {seo?.title && <meta head-key="og:site_name" property="og:site_name" content={storefrontName} />}
    {seo?.image && <meta head-key="og:image" property="og:image" content={seo.image} />}
    {seo?.title && <meta head-key="twitter:card" name="twitter:card" content={seo.image ? 'summary_large_image' : 'summary'} />}
    {seo?.structured && <script head-key="structured" type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(seo.structured).replace(/</g, '\\u003c') }} />}
  </Head>;
}

function ErrorPage({ status }: { status: number }) {
  const titles: Record<number, string> = {
    403: 'Access denied', 404: 'Page not found', 429: 'Too many attempts',
  };
  const title = titles[status] || 'The request could not be completed';
  return <main className="account-page content-width error-page">
    <Head title={storefrontTitle(title)} />
    <span className="eyebrow">{status}</span>
    <h1>{title}</h1>
    <Link className="button button-dark" href="/">Return to the store</Link>
  </main>;
}

const pages: Record<string, () => Promise<{ default: ComponentType }>> = {
  Account: () => import('./AccountPage'),
  AccountAccess: () => import('./AccountPage').then(({ AccountAccess }) => ({ default: AccountAccess })),
  AdminAccount: () => import('./AccountPage').then(({ AdminAccount }) => ({ default: AdminAccount })),
  Admin: () => import('./AdminPage'),
  System: () => import('./SystemPage'),
  CustomerOrders: () => import('./CustomerPages').then(module => ({ default: module.CustomerOrders })),
  CustomerOrder: () => import('./CustomerPages').then(module => ({ default: module.CustomerOrder })),
  CustomerTracking: () => import('./CustomerPages').then(module => ({ default: module.CustomerTracking })),
  CustomerNotifications: () => import('./CustomerPages').then(module => ({ default: module.CustomerNotifications })),
  CustomerAddresses: () => import('./CustomerPages').then(module => ({ default: module.CustomerAddresses })),
  OrderConfirmation: () => import('./CustomerPages').then(module => ({ default: module.OrderConfirmation })),
  OrderReceipt: () => import('./CustomerPages').then(module => ({ default: module.OrderReceipt })),
};

void createInertiaApp({
  title: title => title.endsWith(' | ' + storefrontName) ? title : storefrontTitle(title),
  resolve: async name => {
    const component = (name === 'Store' ? Store : name === 'Error' ? ErrorPage : (await pages[name]()).default) as Page;
    if (name === 'Admin' || name === 'System' || name === 'AdminAccount') {
      const { default: AdminWorkspace } = await import('./AdminWorkspace');
      component.layout = page => <AdminWorkspace>{page}</AdminWorkspace>;
    } else {
      const { default: StoreLayout } = await loadStoreLayout();
      component.layout = page => <StoreLayout>{page}</StoreLayout>;
    }
    return component;
  },
  setup({ el, App, props }) {
    createRoot(el).render(<PageErrorBoundary><App {...props} /></PageErrorBoundary>);
  },
  progress: { color: '#59684b', showSpinner: false },
}).catch(error => {
  console.error('VIMORA could not initialize', error);
  document.querySelector('#app-loading-title')?.replaceChildren('This page couldn’t open');
});
