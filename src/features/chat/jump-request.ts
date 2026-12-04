import { create } from 'zustand';

/** "Open this conversation at that message", asked from elsewhere in the app. Held only until the conversation takes it. */
export const useJumpRequest = create<{ request: { cid: string; id: string; at: number } | null }>(() => ({ request: null }));

export const requestJump = (cid: string, id: string) => useJumpRequest.setState({ request: { cid, id, at: Date.now() } });
export const clearJump = () => useJumpRequest.setState({ request: null });
