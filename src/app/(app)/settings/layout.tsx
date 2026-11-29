import { SettingsShell } from '@/features/settings/settings-nav';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <SettingsShell>{children}</SettingsShell>;
}
