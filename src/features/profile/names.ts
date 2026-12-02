import type { PublicProfile } from '@/types/models';

/** null means the account no longer exists; undefined means it hasn't loaded yet. */
export const displayNameOf = (profile: PublicProfile | null | undefined) =>
  profile === null ? 'Deleted account' : (profile?.displayName ?? '…');
