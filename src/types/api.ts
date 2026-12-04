/** Shapes returned by the API, shared by the server and the browser. */
export interface GroupInvite {
  id: string;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
  /** null means no limit. */
  maxUses: number | null;
  uses: number;
}

export interface InvitePreview {
  name: string;
  description: string;
  avatarUrl: string | null;
  memberCount: number;
  /** Set only when the caller is already a member. */
  conversationId: string | null;
}
