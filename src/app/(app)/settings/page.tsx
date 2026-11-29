import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Settings' };

export default function Page() {
  return <p className="m-auto px-8 text-center text-faint">Choose a section to view its settings.</p>;
}
