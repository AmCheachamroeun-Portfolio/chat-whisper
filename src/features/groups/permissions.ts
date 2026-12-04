import { DEFAULT_GROUP_PERMISSIONS } from '@/lib/constants';
import type { GroupPermissions, GroupRole } from '@/types/models';

/** Single source of truth for group permissions, used by the server and the UI. */
const isManager = (role: GroupRole) => role === 'owner' || role === 'admin';

/** Fills in anything a group has not set, and ignores values it does not understand. */
export function groupPermissions(value?: Partial<GroupPermissions> | null): GroupPermissions {
  const pick = (key: keyof GroupPermissions) =>
    value?.[key] === 'all' || value?.[key] === 'admins' ? value[key] : DEFAULT_GROUP_PERMISSIONS[key];
  return { send: pick('send'), edit: pick('edit'), add: pick('add'), pin: pick('pin') };
}

const allowed = (actor: GroupRole, permissions: Partial<GroupPermissions> | undefined, key: keyof GroupPermissions) =>
  isManager(actor) || groupPermissions(permissions)[key] === 'all';

export const canEditGroup = (actor: GroupRole, permissions?: Partial<GroupPermissions>): boolean =>
  allowed(actor, permissions, 'edit');
export const canAddMembers = (actor: GroupRole, permissions?: Partial<GroupPermissions>): boolean =>
  allowed(actor, permissions, 'add');
export const canSendMessages = (actor: GroupRole, permissions?: Partial<GroupPermissions>): boolean =>
  allowed(actor, permissions, 'send');
export const canChangePermissions = (actor: GroupRole): boolean => actor === 'owner';
export const canManageInvites = (actor: GroupRole): boolean => isManager(actor);
export const canSetRole = (actor: GroupRole, target: GroupRole): boolean =>
  actor === 'owner' && target !== 'owner';
export const canTransferOwnership = (actor: GroupRole, target: GroupRole): boolean =>
  actor === 'owner' && target !== 'owner';
export const canRemoveMember = (actor: GroupRole, target: GroupRole): boolean =>
  (actor === 'owner' && target !== 'owner') || (actor === 'admin' && target === 'member');
export const canPinMessages = (actor: GroupRole, permissions?: Partial<GroupPermissions>): boolean =>
  allowed(actor, permissions, 'pin');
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
