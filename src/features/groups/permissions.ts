import type { GroupRole } from '@/types/models';

/** Single source of truth for group permissions, used by the server and the UI. */
const isManager = (role: GroupRole) => role === 'owner' || role === 'admin';

export const canEditGroup = (actor: GroupRole): boolean => isManager(actor);
export const canAddMembers = (actor: GroupRole): boolean => isManager(actor);
export const canSetRole = (actor: GroupRole, target: GroupRole): boolean =>
  actor === 'owner' && target !== 'owner';
export const canTransferOwnership = (actor: GroupRole, target: GroupRole): boolean =>
  actor === 'owner' && target !== 'owner';
export const canRemoveMember = (actor: GroupRole, target: GroupRole): boolean =>
  (actor === 'owner' && target !== 'owner') || (actor === 'admin' && target === 'member');
export const canPinMessages = (actor: GroupRole): boolean => isManager(actor);
export const canModerateMessage = (actor: GroupRole, sender: GroupRole | null): boolean =>
  actor === 'owner' || (actor === 'admin' && sender !== 'owner' && sender !== 'admin');

/** Who inherits a group when its owner's account is removed. */
export function successor<T extends { uid: string; role: GroupRole; joinedAt: number }>(
  members: T[],
  leavingUid: string,
): T | null {
  const rest = members.filter((m) => m.uid !== leavingUid).sort((a, b) => a.joinedAt - b.joinedAt);
  return rest.find((m) => m.role === 'admin') ?? rest[0] ?? null;
}
