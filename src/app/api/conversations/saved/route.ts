import { route } from '@/server/http';
import { openSavedConversation } from '@/server/services/conversations';

export const POST = route({ rateLimit: 'conversation' }, ({ caller }) => openSavedConversation(caller.uid));
