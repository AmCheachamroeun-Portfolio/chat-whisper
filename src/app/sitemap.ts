import type { MetadataRoute } from 'next';
import { appUrl } from '@/lib/env/client';

/** The landing page and demo are public; account pages are excluded from indexing. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${appUrl()}/`, changeFrequency: 'monthly', priority: 1 },
    { url: `${appUrl()}/demo`, changeFrequency: 'monthly', priority: 0.7 },
  ];
}
