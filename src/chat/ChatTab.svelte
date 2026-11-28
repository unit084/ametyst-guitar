<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import { sendChat, type ChatMsg } from "../claude/chat";
  import { ERROR_COPY, classifyError, type ErrorKind } from "../claude/errors";
  import { loadRig } from "../gear/rig";
  import NoKeyCard from "../settings/NoKeyCard.svelte";
  import { loadSettings, onSettingsChange } from "../settings/settings";
  import { getLastTone } from "../tone/lastTone";
  import { listSaved } from "../tone/saved";
  import { chatSession, clearChat } from "./session.svelte";

  let { onopensettings }: { onopensettings: () => void } = $props();

  const STARTERS = [
    "Brzmi za bardzo buczy — co zmienić?",
    "Jak ustawić DS-2 pod grunge?",
    "Kolejność pedałów — co dalej dokupić?",
  ];

  let hasKey = $state(loadSettings().apiKey != null);
  const offSettings = onSettingsChange((s) => (hasKey = s.apiKey != null));

  let draft = $state("");
  let streaming = $state(false);
  let errorKind = $state<ErrorKind | null>(null);
  let ctrl: AbortController | null = null;
  let input: HTMLTextAreaElement | undefined = $state();

  onDestroy(() => {
    offSettings();
    ctrl?.abort();
  });

  const messages = $derived(chatSession.messages);

  function nearBottom() {
    const el = document.scrollingElement ?? document.documentElement;
    return el.scrollHeight - (el.scrollTop + el.clientHeight) < 160;
  }
  async function toBottom(force = false) {
    if (!force && !nearBottom()) return;
    await tick();
    window.scrollTo({ top: document.documentElement.scrollHeight });
  }

  async function run() {
    errorKind = null;
    ctrl?.abort();
    const mine = new AbortController();
    ctrl = mine;
    streaming = true;

    // Context: this rig and the last tone (this session, else the newest saved one).
    const ctx = { rig: loadRig(), lastTone: getLastTone() ?? listSaved()[0]?.result ?? null };
    const history = chatSession.messages.slice();
    const reply: ChatMsg = { role: "assistant", text: "" };
    let added = false;

    try {
      await sendChat(
        history,
        ctx,
        (full) => {
          if (!added) {
            chatSession.messages.push(reply);
            added = true;
          }
          chatSession.messages[chatSession.messages.length - 1].text = full;
          void toBottom();
        },
        mine.signal,
      );
    } catch (e) {
      if (mine.signal.aborted) {
        // Stop: keep whatever arrived.
      } else {
        if (added) chatSession.messages.pop();
        errorKind = classifyError(e);
        void toBottom(true);
      }
    } finally {
      if (ctrl === mine) {
        ctrl = null;
        streaming = false;
      }
    }
  }

  function send(text = draft) {
    const t = text.trim();
    if (!t || streaming) return;
    chatSession.messages.push({ role: "user", text: t });
    draft = "";
    if (input) input.style.height = "";
    void toBottom(true);
    void run();
  }

  function stop() {
    ctrl?.abort();
    ctrl = null;
    streaming = false;
  }

  function retry() {
    if (chatSession.messages.at(-1)?.role === "user") void run();
  }

  function restart() {
    stop();
    clearChat();
    errorKind = null;
  }

  function grow(e: Event) {
    const el = e.currentTarget as HTMLTextAreaElement;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }

  function onKey(e: KeyboardEvent) {
    // Enter sends on hardware keyboards; Shift+Enter adds a line. iOS soft keyboard uses the button.
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send();
    }
  }

  /** Tiny formatter: paragraphs, list lines and **bold** — rendered as text, never as HTML. */
  type Seg = { bold: boolean; text: string };
  function segments(line: string): Seg[] {
    return line.split(/(\*\*[^*]+\*\*)/g).flatMap((p) => (p ? [p.startsWith("**") && p.endsWith("**") && p.length > 4 ? { bold: true, text: p.slice(2, -2) } : { bold: false, text: p }] : []));
  }
  function lines(text: string): { list: boolean; segs: Seg[] }[] {
    return text
      .split("\n")
      .filter((l, i, all) => l.trim() !== "" || (i > 0 && all[i - 1].trim() !== ""))
      .map((l) => {
        const m = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
        return { list: !!m, segs: segments(m ? m[1] : l) };
      });
  }
</script>

<div class="chat">
  {#if !hasKey}
    <NoKeyCard what="Czat" {onopensettings} />
  {:else}
    {#if messages.length === 0}
      <section class="intro">
        <p class="lead">Zapytaj o brzmienie, sprzęt albo technikę.</p>
        <p class="dim">Claude zna Twój sprzęt z zakładki Sprzęt i ostatnio dobrane brzmienie. Rozmowa nie jest zapisywana.</p>
        <div class="starters">
          {#each STARTERS as s (s)}
            <button class="starter" onclick={() => send(s)}>{s}</button>
          {/each}
        </div>
      </section>
    {:else}
      <div class="bar">
        <button class="text-btn" onclick={restart}>Nowa rozmowa</button>
      </div>
      <ol class="log" aria-live="polite" aria-busy={streaming}>
        {#each messages as m, i (i)}
          <li class="msg {m.role}">
            {#if m.role === "assistant"}
              {#each lines(m.text) as l, j (j)}
                <p class:li={l.list}>
                  {#each l.segs as s, k (k)}{#if s.bold}<strong>{s.text}</strong>{:else}{s.text}{/if}{/each}
                </p>
              {/each}
            {:else}
              <p>{m.text}</p>
            {/if}
          </li>
        {/each}
        {#if streaming && messages.at(-1)?.role === "user"}
          <li class="msg assistant typing" aria-label="Claude pisze">
            <span></span><span></span><span></span>
          </li>
        {/if}
      </ol>
    {/if}

    {#if errorKind}
      <section class="error" role="alert">
        <p>{ERROR_COPY[errorKind]}</p>
        <div class="row">
          {#if errorKind === "no_key" || errorKind === "bad_key"}
            <button class="secondary" onclick={onopensettings}>Otwórz ustawienia</button>
          {:else if errorKind !== "limit" && errorKind !== "refusal"}
            <button class="secondary" onclick={retry}>Spróbuj ponownie</button>
          {/if}
        </div>
      </section>
    {/if}

    <form
      class="composer"
      onsubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label class="visually-hidden" for="chat-input">Wiadomość do Claude</label>
      <textarea
        id="chat-input"
        rows="1"
        placeholder="Napisz pytanie…"
        enterkeyhint="send"
        bind:this={input}
        bind:value={draft}
        oninput={grow}
        onkeydown={onKey}
      ></textarea>
      {#if streaming}
        <button class="send stop" type="button" onclick={stop} aria-label="Zatrzymaj odpowiedź">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>
        </button>
      {:else}
        <button class="send" type="submit" disabled={!draft.trim()} aria-label="Wyślij">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" /></svg>
        </button>
      {/if}
    </form>
  {/if}
</div>

<style>
  .chat {
    display: flex;
    flex-direction: column;
    gap: var(--sp-4);
    /* Fill the screen between header and tab bar so the composer rests at the bottom. */
    min-height: calc(100dvh - 190px - var(--safe-top) - var(--safe-bottom));
  }

  .lead {
    margin: 0 0 var(--sp-2);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-xl);
    line-height: 1.15;
  }
  .dim {
    margin: 0;
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }

  .starters {
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
    margin-top: var(--sp-4);
  }
  .starter {
    min-height: 48px;
    padding: var(--sp-2) var(--sp-4);
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
    background: var(--c-surface);
    color: var(--c-text);
    text-align: left;
  }
  .starter:active {
    border-color: var(--c-led);
  }

  .bar {
    display: flex;
    justify-content: flex-end;
    margin: calc(-1 * var(--sp-2)) 0 calc(-1 * var(--sp-2));
  }

  .log {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  .msg {
    max-width: 88%;
    padding: var(--sp-2) var(--sp-3);
    border-radius: var(--r-lg);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .msg p {
    margin: 0 0 var(--sp-2);
  }
  .msg p:last-child {
    margin-bottom: 0;
  }
  .msg p.li {
    position: relative;
    padding-left: 1em;
    margin-bottom: var(--sp-1);
  }
  .msg p.li::before {
    content: "";
    position: absolute;
    left: 0.1em;
    top: 0.62em;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--c-led);
  }
  .msg.user {
    align-self: flex-end;
    background: var(--c-led-soft);
    border: 1px solid rgb(183 140 255 / 0.35);
    border-bottom-right-radius: var(--r-sm);
    white-space: pre-wrap;
  }
  .msg.assistant {
    align-self: flex-start;
    background: var(--c-surface);
    border: 1px solid var(--c-line);
    border-bottom-left-radius: var(--r-sm);
  }

  .typing {
    display: flex;
    gap: 5px;
    padding: var(--sp-3) var(--sp-4);
  }
  .typing span {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--c-led);
    box-shadow: 0 0 6px var(--c-led-glow);
    animation: blink 1.2s ease-in-out infinite;
  }
  .typing span:nth-child(2) {
    animation-delay: 0.2s;
  }
  .typing span:nth-child(3) {
    animation-delay: 0.4s;
  }
  @keyframes blink {
    0%,
    100% {
      opacity: 0.25;
    }
    40% {
      opacity: 1;
    }
  }

  .error {
    padding: var(--sp-3) var(--sp-4);
    border: 1px solid var(--c-warn);
    border-radius: var(--r-md);
  }
  .error p {
    margin: 0;
  }
  .row {
    display: flex;
    gap: var(--sp-2);
    margin-top: var(--sp-2);
  }
  .row:empty {
    display: none;
  }

  .composer {
    position: sticky;
    bottom: calc(var(--tabbar-h) + var(--safe-bottom) + var(--sp-2));
    margin-top: auto;
    display: flex;
    align-items: flex-end;
    gap: var(--sp-2);
    padding: var(--sp-2);
    border: 1px solid var(--c-line);
    border-radius: var(--r-lg);
    background: var(--c-surface);
    box-shadow: 0 -12px 24px var(--c-bg);
  }
  .composer:focus-within {
    border-color: var(--c-led);
  }
  textarea {
    flex: 1;
    min-height: 40px;
    max-height: 140px;
    padding: 9px var(--sp-2);
    border: 0;
    background: transparent;
    color: var(--c-text);
    font: inherit;
    font-size: 16px; /* no iOS zoom on focus */
    line-height: 1.35;
    resize: none;
  }
  textarea:focus {
    outline: none;
  }
  .send {
    flex: none;
    width: 40px;
    height: 40px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 50%;
    background: var(--c-led);
    color: var(--c-on-led);
  }
  .send:disabled {
    opacity: 0.35;
  }
  .send.stop {
    background: var(--c-panel);
    color: var(--c-text);
    border: 1px solid var(--c-line);
  }

  .text-btn {
    min-height: var(--tap);
    padding: 0 var(--sp-2);
    border: 0;
    background: transparent;
    color: var(--c-led);
    font-size: var(--fs-sm);
  }
  .secondary {
    min-height: var(--tap);
    padding: 0 var(--sp-4);
    border: 1px solid var(--c-led);
    border-radius: 999px;
    background: transparent;
    color: var(--c-led);
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (prefers-reduced-motion: reduce) {
    .typing span {
      animation: none;
      opacity: 0.7;
    }
  }
</style>
