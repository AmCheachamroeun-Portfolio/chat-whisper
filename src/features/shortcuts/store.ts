import { create } from 'zustand';

export const useShortcutHelp = create<{ open: boolean }>(() => ({ open: false }));
export const openShortcutHelp = () => useShortcutHelp.setState({ open: true });
export const closeShortcutHelp = () => useShortcutHelp.setState({ open: false });
