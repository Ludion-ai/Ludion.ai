// /sitemap.xml。準備中は / だけ、全員に出したら、見つけると設計した物も載せる。

import type { Context } from 'hono';
import { localizedPath } from '../src/i18n';
import { MADE_SLUGS } from '../src/made';
import { canonicalUrl } from './cachePolicy';
import type { Env } from './env';
import { siteModeOf } from './siteMode';

const PATHS = { soon: ['/'], live: ['/', '/made', ...MADE_SLUGS.map((slug) => `/made/${slug}`), '/about', '/privacy', '/terms'] };

/** 1つの画面につき、日本語と英語の2行。どちらの行にも、両方の言語の住所を書く。 */
function urlsOf(path: string): string {
  const ja = canonicalUrl(path);
  const en = canonicalUrl(localizedPath('en', path));
  const links = [['ja', ja], ['en', en], ['x-default', en]].map(([lang, href]) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${href}"/>`).join('');
  return [ja, en].map((loc) => `<url><loc>${loc}</loc>${links}</url>`).join('');
}

export const renderSitemap = (c: Context<{ Bindings: Env }>): Response =>
  c.body(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${PATHS[siteModeOf(c.env)].map(urlsOf).join('')}</urlset>\n`,
    200,
    { 'Content-Type': 'application/xml; charset=utf-8' },
  );
