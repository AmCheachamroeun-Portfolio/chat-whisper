import type { MetadataRoute } from 'next';
import { APP_NAME, TAGLINE } from '@/lib/constants';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/chats',
    name: APP_NAME,
    short_name: APP_NAME,
    description: TAGLINE,
    start_url: '/chats',
    scope: '/',
    categories: ['social', 'communication'],
    display: 'standalone',
    background_color: '#e9edf5',
    theme_color: '#1b3f86',
    shortcuts: [
      { name: 'New conversation', url: '/chats/new', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Contacts', url: '/contacts', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
