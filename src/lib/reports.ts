/** Why something was reported. Shared by the form, the server and the review script. */
export const REPORT_REASONS = {
  spam: 'Spam or scam',
  harassment: 'Harassment or bullying',
  hate: 'Hate speech',
  violence: 'Threats or violence',
  sexual: 'Sexual or explicit content',
  impersonation: 'Pretending to be someone else',
  other: 'Something else',
} as const;

export type ReportReason = keyof typeof REPORT_REASONS;

export type ReportTarget =
  | { targetType: 'user'; userId: string }
  | { targetType: 'message'; userId: string; conversationId: string; messageId: string };
