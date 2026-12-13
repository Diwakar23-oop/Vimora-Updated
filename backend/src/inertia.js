import { createHash } from 'node:crypto';
import { seoHead, storeSeo } from './seo.js';

const encode = value => JSON.stringify(value).replace(/[<>&']/g, character => ({
  '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', "'": '\\u0027',
}[character]));
const names = value => new Set((value || '').split(',').map(item => item.trim()).filter(Boolean));

export const deferred = (resolve, group = 'default') => ({ resolve, group });

export function inertia(template, origin) {
  let cachedTemplate = null;
  let version;
  return (req, res, next) => {
    const visit = req.get('X-Inertia') === 'true';
    res.vary('X-Inertia');
    res.set('Cache-Control', 'private, no-store');
    req.inertia = async (component, data = {}, status = 200) => {
      const html = typeof template === 'function' ? await template() : template;
      if (html !== cachedTemplate) {
        cachedTemplate = html;
        version = createHash('sha256').update(html).digest('hex');
      }
      const requestedVersion = req.get('X-Inertia-Version');
      if (visit && req.method === 'GET' && requestedVersion && requestedVersion !== version) {
        return res.set('X-Inertia-Location', req.originalUrl).status(409).end();
      }
      const partial = visit && req.get('X-Inertia-Partial-Component') === component && status < 400;
      const only = names(req.get('X-Inertia-Partial-Data'));
      const except = names(req.get('X-Inertia-Partial-Except'));
      const prefetch = req.get('Purpose') === 'prefetch';
      const flash = prefetch ? undefined : req.session?.flash;
      if (flash) delete req.session.flash;
      const props = {
        errors: flash?.errors || {},
        flash: flash?.message || null,
        auth: req.user || null,
      };
      const deferredProps = {};
      await Promise.all(Object.entries(data).map(async ([key, value]) => {
        if (partial && (except.has(key) || (only.size && !only.has(key)))) return;
        if (value?.resolve && value?.group) {
          if (!partial || !only.has(key)) {
            if (!partial) (deferredProps[value.group] ||= []).push(key);
            return;
          }
          props[key] = await value.resolve();
          return;
        }
        props[key] = typeof value === 'function' ? await value() : value;
      }));
      if (origin && component === 'Store' && (!partial || data.screen === 'Shop')) {
        props.seo = storeSeo(origin, data, props);
        if (props.seo.robots) res.set('X-Robots-Tag', props.seo.robots);
      }
      if (status >= 400) res.set('X-Robots-Tag', 'noindex');
      const clearHistory = !prefetch && (req.get('Cookie')?.split(';').some(pair => pair.trim() === 'vimora.clear-history=1') || false);
      if (clearHistory) res.clearCookie('vimora.clear-history');
      const page = {
        component, props, url: req.originalUrl, version, clearHistory, encryptHistory: true,
        ...(Object.keys(deferredProps).length ? { deferredProps } : {}),
      };
      if (visit) return res.status(status).set('X-Inertia', 'true').json(page);
      const document = props.seo ? html.replace(/<!--seo:start-->[\s\S]*?<!--seo:end-->/, () => seoHead(props.seo)) : html;
      return res.status(status).type('html').send(document.replace(
        '<div id="app"></div>', () => `<div id="app" data-page='${encode(page)}'></div>`,
      ));
    };
    next();
  };
}
