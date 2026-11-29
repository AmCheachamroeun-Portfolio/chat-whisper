import { describe, expect, it } from 'vitest';
import {
  canAddMembers, canEditGroup, canModerateMessage, canRemoveMember, canSetRole, canTransferOwnership, successor,
} from '@/features/groups/permissions';

describe('group permissions', () => {
  it('lets only owners and admins manage the group', () => {
    expect([canEditGroup('owner'), canEditGroup('admin'), canEditGroup('member')]).toEqual([true, true, false]);
    expect(canAddMembers('member')).toBe(false);
  });

  it('reserves roles and ownership for the owner', () => {
    expect(canSetRole('owner', 'member')).toBe(true);
    expect(canSetRole('admin', 'member')).toBe(false);
    expect(canSetRole('member', 'member')).toBe(false);
    expect(canTransferOwnership('admin', 'member')).toBe(false);
    expect(canSetRole('owner', 'owner')).toBe(false);
  });

  it('stops admins removing other admins or the owner', () => {
    expect(canRemoveMember('admin', 'member')).toBe(true);
    expect(canRemoveMember('admin', 'admin')).toBe(false);
    expect(canRemoveMember('admin', 'owner')).toBe(false);
    expect(canRemoveMember('member', 'member')).toBe(false);
    expect(canRemoveMember('owner', 'admin')).toBe(true);
  });

  it('limits message moderation by rank', () => {
    expect(canModerateMessage('admin', 'member')).toBe(true);
    expect(canModerateMessage('admin', null)).toBe(true);
    expect(canModerateMessage('admin', 'owner')).toBe(false);
    expect(canModerateMessage('member', 'member')).toBe(false);
  });

  it('passes ownership to the longest-standing admin, then member', () => {
    const people = [
      { uid: 'o', role: 'owner' as const, joinedAt: 1 }, { uid: 'm', role: 'member' as const, joinedAt: 2 },
      { uid: 'a', role: 'admin' as const, joinedAt: 3 },
    ];
    expect(successor(people, 'o')?.uid).toBe('a');
    expect(successor(people.slice(0, 2), 'o')?.uid).toBe('m');
    expect(successor(people.slice(0, 1), 'o')).toBeNull();
  });
});
