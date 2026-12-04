import type { MetadataRoute } from 'next';
import { appUrl } from '@/lib/env/client';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/chats', '/contacts', '/notifications', '/settings', '/onboarding', '/verify-email', '/invite'],
    },
    sitemap: `${appUrl()}/sitemap.xml`,
  };
}
