import type { MetadataRoute } from 'next';
import { appUrl } from '@/lib/env/client';
import { operatorConfirmed } from '@/lib/legal';

/** The landing page and demo are public; account pages are excluded from indexing. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${appUrl()}/`, changeFrequency: 'monthly', priority: 1 },
    { url: `${appUrl()}/demo`, changeFrequency: 'monthly', priority: 0.7 },
    // Listed only once the operator's details are filled in; until then they are drafts.
    ...(operatorConfirmed ? ['privacy', 'terms'].map((page) => ({ url: `${appUrl()}/${page}`, changeFrequency: 'yearly' as const, priority: 0.3 })) : []),
  ];
}
