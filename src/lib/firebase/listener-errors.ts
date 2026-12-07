import { create } from 'zustand';
import { auth } from './client';

/**
 * Live reads of a person's own data (their chat list, read positions, contact requests,
 * notifications) are never legitimately refused. When one is, the Firebase project online
 * is behind this app: older security rules, or an index that is missing or still building.
 * Silent failure used to look like an empty list or a spinner. This records the failure,
 * logs one clear line, and lets the shell say so.
 */

export type SetupKind = 'rules' | 'index';

export function failureCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code.replace(/^firestore\//, '') : 'unknown';
}

export function setupKind(code: string): SetupKind | null {
  if (code === 'permission-denied') return 'rules';
  if (code === 'failed-precondition') return 'index';
  return null;
}

export function failureHint(code: string): string {
  switch (setupKind(code)) {
    case 'rules':
      return 'The Firestore rules published in your Firebase project are probably older than this app. Publish firestore.rules (see docs/DEPLOYMENT.md). If they are current, sign out and back in.';
    case 'index':
      return 'A Firestore index is missing or still building. Open the link in the browser’s error text, or publish firestore.indexes.json (see docs/DEPLOYMENT.md).';
    default:
      return 'Check your connection and try again.';
  }
}

interface Problems {
  /** What could not be loaded, by kind. */
  failures: Record<string, SetupKind>;
}

export const useSetupProblems = create<Problems>(() => ({ failures: {} }));

/** Signing out ends every listener with a refusal; that is not a problem with the project. */
function signedOut(): boolean {
  try { return auth().currentUser === null; } catch { return false; }
}

/** Logs the failure and, when it points at the Firebase project, records it for the shell. Returns the code. */
export function reportListenerFailure(what: string, error: unknown): string {
  const code = failureCode(error);
  if (signedOut()) return code;
  console.error(`[ChatWhisper] ${what} could not be loaded (${code}). ${failureHint(code)}`);
  const kind = setupKind(code);
  if (kind) useSetupProblems.setState((s) => ({ failures: { ...s.failures, [what]: kind } }));
  return code;
}

/** A later successful read means the earlier failure is over. */
export function clearListenerFailure(what: string) {
  if (!(what in useSetupProblems.getState().failures)) return;
  useSetupProblems.setState((s) => ({
    failures: Object.fromEntries(Object.entries(s.failures).filter(([name]) => name !== what)),
  }));
}

/** For when the signed-in account changes. */
export function resetListenerFailures() {
  useSetupProblems.setState({ failures: {} });
}
