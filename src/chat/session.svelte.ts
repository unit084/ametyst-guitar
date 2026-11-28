import type { ChatMsg } from "../claude/chat";

/** Chat history for this app session only: survives tab switches, never stored. */
export const chatSession = $state<{ messages: ChatMsg[] }>({ messages: [] });

export function clearChat(): void {
  chatSession.messages = [];
}
