import type { Message, PublicProfile } from '@/types/models';
import { displayNameOf } from '@/features/profile/names';

export function systemText(message: Message, uid: string, profiles: Record<string, PublicProfile | null>): string {
  if (!message.system) return message.text;
  const actor = message.senderId === uid ? 'You' : displayNameOf(profiles[message.senderId]);
  const targetId = message.system.targetId;
  const target = targetId === uid ? 'you' : targetId ? displayNameOf(profiles[targetId]) : '';
  const isYou = targetId === uid;
  const subject = isYou ? 'You' : target;
  switch (message.system.event) {
    case 'group_created': return `${actor} created the group`;
    case 'member_added': return `${actor} added ${target}`;
    case 'member_removed': return `${actor} removed ${target}`;
    case 'member_joined': return `${subject} joined with an invite link`;
    case 'member_left': return `${actor} left the group`;
    case 'role_admin': return `${subject} ${isYou ? 'are' : 'is'} now an admin`;
    case 'role_member': return `${subject} ${isYou ? 'are' : 'is'} no longer an admin`;
    case 'ownership_transferred': return `${subject} now ${isYou ? 'own' : 'owns'} the group`;
    case 'group_updated': return `${actor} updated the group`;
  }
}
