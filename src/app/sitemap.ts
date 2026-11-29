import type { MetadataRoute } from 'next';
import { appUrl } from '@/lib/env/client';

/** Only the landing page is public; account pages are excluded from indexing. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${appUrl()}/`, changeFrequency: 'monthly', priority: 1 }];
}
