import type { Metadata } from 'next';
import { DemoLoader } from '@/features/demo/demo-loader';
import { APP_NAME } from '@/lib/constants';

export const metadata: Metadata = {
  title: 'Demo',
  description: `Try ${APP_NAME} without an account. Everything is fictional and stays in your browser.`,
  alternates: { canonical: '/demo' },
};

export default function Page() {
  return <DemoLoader />;
}
