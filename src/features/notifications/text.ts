import type { AppNotification } from '@/types/models';

export function notificationText(n: Pick<AppNotification, 'type' | 'conversationName'>, actor: string): string {
  switch (n.type) {
    case 'group_added': return `${actor} added you to ${n.conversationName}`;
    case 'group_removed': return `${actor} removed you from ${n.conversationName}`;
    case 'role_changed': return `${actor} changed your role in ${n.conversationName}`;
    case 'ownership': return `You now own ${n.conversationName}`;
    case 'request_accepted': return `${actor} accepted your request`;
    case 'request_received': return `${actor} sent you a contact request`;
  }
}
