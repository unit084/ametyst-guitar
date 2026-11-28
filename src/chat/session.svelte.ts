import { sendChat, type ChatMsg } from "../claude/chat";
import { classifyError, type ErrorKind } from "../claude/errors";
import { loadRig } from "../gear/rig";
import { onSettingsChange } from "../settings/settings";
import { getLastTone } from "../tone/lastTone";
import { listSaved } from "../tone/saved";

/**
 * Chat of this app session, kept outside the component like toneSession: an
 * answer keeps streaming (and its cost is recorded) when the user switches
 * tabs. Never stored. Only Stop, a new conversation or the parent's switch
 * end a running answer.
 */
export const chatSession = $state({
  messages: [] as ChatMsg[],
  streaming: false,
  errorKind: null as ErrorKind | null,
});

let ctrl: AbortController | null = null;

async function run(): Promise<void> {
  const mine = new AbortController();
  ctrl = mine;
  chatSession.streaming = true;
  chatSession.errorKind = null;

  // Context: this rig and the last tone (this session, else the newest saved one).
  const ctx = { rig: loadRig(), lastTone: getLastTone() ?? listSaved()[0]?.result ?? null };
  const history = chatSession.messages.slice();
  let reply: ChatMsg | undefined;

  try {
    await sendChat(
      history,
      ctx,
      (full) => {
        if (ctrl !== mine) return;
        if (reply) reply.text = full;
        else {
          chatSession.messages.push({ role: "assistant", text: full });
          reply = chatSession.messages.at(-1);
        }
      },
      mine.signal,
    );
  } catch (e) {
    if (mine.signal.aborted || ctrl !== mine) return; // stopped: keep what arrived
    if (reply) chatSession.messages.pop();
    chatSession.errorKind = classifyError(e);
  } finally {
    if (ctrl === mine) {
      ctrl = null;
      chatSession.streaming = false;
    }
  }
}

export function send(text: string): Promise<void> {
  const t = text.trim();
  if (!t || chatSession.streaming) return Promise.resolve();
  chatSession.messages.push({ role: "user", text: t });
  return run();
}

export function retry(): Promise<void> {
  if (chatSession.streaming || chatSession.messages.at(-1)?.role !== "user") return Promise.resolve();
  return run();
}

export function stop(): void {
  ctrl?.abort();
  ctrl = null;
  chatSession.streaming = false;
}

export function clearChat(): void {
  stop();
  chatSession.messages = [];
  chatSession.errorKind = null;
}

// With the tab hidden there is no Stop button left to press.
onSettingsChange((s) => {
  if (!s.chatEnabled) stop();
});
