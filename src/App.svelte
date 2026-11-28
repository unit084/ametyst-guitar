<script lang="ts">
  import { load, save } from "./lib/storage";
  import TunerTab from "./tuner/TunerTab.svelte";
  import GearTab from "./gear/GearTab.svelte";
  import { prefillChat } from "./chat/prefill";
  import PracticeTab from "./practice/PracticeTab.svelte";
  import { onDestroy } from "svelte";
  import { ERROR_COPY } from "./claude/errorCopy";
  import { BUDGET_USD, budgetState, monthSpendUsd, onUsageChange } from "./claude/usage";
  import { loadSettings, onSettingsChange } from "./settings/settings";

  type TabId = "tuner" | "tone" | "practice" | "gear" | "chat";

  const TABS: { id: TabId; label: string }[] = [
    { id: "tuner", label: "Stroik" },
    { id: "tone", label: "Brzmienie" },
    { id: "practice", label: "Ćwicz" },
    { id: "gear", label: "Sprzęt" },
    { id: "chat", label: "Claude" },
  ];

  const isTab = (v: unknown): v is TabId => TABS.some((t) => t.id === v);

  let tab = $state<TabId>(load("tab", "tuner", isTab));
  let settingsOpen = $state(false);

  let chatEnabled = $state(loadSettings().chatEnabled);
  let budget = $state(budgetState());
  let spent = $state(monthSpendUsd());
  const offSettings = onSettingsChange((s) => (chatEnabled = s.chatEnabled));
  const offUsage = onUsageChange(() => {
    budget = budgetState();
    spent = monthSpendUsd();
  });
  onDestroy(() => {
    offSettings();
    offUsage();
  });

  // The parent can switch the chat off in Settings; the bar then has 4 tabs.
  const visibleTabs = $derived(chatEnabled ? TABS : TABS.filter((t) => t.id !== "chat"));
  $effect(() => {
    if (!chatEnabled && tab === "chat") select("tuner");
  });

  function select(id: TabId) {
    tab = id;
    save("tab", id);
  }

  const current = $derived(TABS.find((t) => t.id === tab)!);
</script>

{#snippet icon(id: TabId)}
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    {#if id === "tuner"}
      <path d="M4 16a8 8 0 0 1 16 0" />
      <path d="M12 16 15.5 9.5" />
      <circle cx="12" cy="16" r="1.4" fill="currentColor" stroke="none" />
    {:else if id === "tone"}
      <circle cx="12" cy="12" r="7.5" />
      <path d="M12 12 8.2 7.6" />
      <path d="M12 2.5v1.5M21.5 12H20M4 12H2.5M18.7 5.3l-1 1M5.3 5.3l1 1" />
    {:else if id === "practice"}
      <path d="M9 3h6l3.5 18h-13z" />
      <path d="M12 17 16 6" />
      <path d="M7.5 15h9" />
    {:else if id === "gear"}
      <rect x="3" y="5" width="18" height="15" rx="2" />
      <path d="M3 10h18" />
      <circle cx="7" cy="7.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="7.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="14" cy="7.5" r="0.9" fill="currentColor" stroke="none" />
      <path d="M7 13.5h10M7 16.5h10" opacity="0.6" />
    {:else}
      <path d="M4 5.5h16v10H10l-4.5 3.5v-3.5H4z" />
      <path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01" stroke-width="2.4" />
    {/if}
  </svg>
{/snippet}

<div class="shell">
  <header class="top">
    <div class="heading">
      <p class="brand"><span class="gem" aria-hidden="true"></span>Ametyst Guitar</p>
      <h1 class="title">{current.label}</h1>
    </div>
    <button class="icon-btn" aria-label="Ustawienia" onclick={() => (settingsOpen = true)}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
        <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
        <circle cx="16" cy="7" r="2" />
        <circle cx="10" cy="17" r="2" />
      </svg>
    </button>
  </header>

  {#if budget !== "ok"}
    <button class="budget-bar" data-state={budget} onclick={() => (settingsOpen = true)}>
      {budget === "exhausted"
        ? ERROR_COPY.limit
        : `Wykorzystano ${spent.toFixed(2).replace(".", ",")} z ${BUDGET_USD},00 USD w tym miesiącu.`}
    </button>
  {/if}

  <main class="content">
    {#key tab}
      <!-- A broken tab must not freeze the rest of the app. -->
      <svelte:boundary onerror={(e) => console.error(e)}>
    {#if tab === "tuner"}
      <TunerTab />
    {:else if tab === "tone"}
      {#await import("./tone/ToneTab.svelte")}
        <p class="dim">Wczytuję…</p>
      {:then { default: ToneTab }}
        <ToneTab onopensettings={() => (settingsOpen = true)} />
      {:catch}
        <p class="dim">Nie udało się wczytać tej zakładki. Sprawdź połączenie i otwórz ją ponownie.</p>
      {/await}
    {:else if tab === "practice"}
      <PracticeTab />
    {:else if tab === "gear"}
      <GearTab
        onaskclaude={chatEnabled
          ? (q) => {
              prefillChat(q);
              select("chat");
            }
          : undefined}
      />
    {:else if tab === "chat"}
      {#await import("./chat/ChatTab.svelte")}
        <p class="dim">Wczytuję…</p>
      {:then { default: ChatTab }}
        <ChatTab onopensettings={() => (settingsOpen = true)} />
      {:catch}
        <p class="dim">Nie udało się wczytać tej zakładki. Sprawdź połączenie i otwórz ją ponownie.</p>
      {/await}
    {/if}
        {#snippet failed(_error, reset)}
          <div class="crashed" role="alert">
            <p>Ta zakładka przestała działać. Pozostałe działają normalnie.</p>
            <button class="text-btn" onclick={reset}>Spróbuj ponownie</button>
          </div>
        {/snippet}
      </svelte:boundary>
    {/key}
  </main>

  <nav class="tabbar" aria-label="Zakładki">
    {#each visibleTabs as t (t.id)}
      <button
        class="tab"
        class:active={t.id === tab}
        aria-current={t.id === tab ? "page" : undefined}
        onclick={() => select(t.id)}
      >
        <span class="led" aria-hidden="true"></span>
        {@render icon(t.id)}
        <span class="tab-label">{t.label}</span>
      </button>
    {/each}
  </nav>
</div>

{#if settingsOpen}
  <div class="sheet-backdrop" role="presentation" onclick={() => (settingsOpen = false)}></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <!-- Loaded on demand: it brings the Claude SDK, which startup must not wait for. -->
    {#await import("./settings/Settings.svelte")}
      <p class="dim">Wczytuję ustawienia…</p>
    {:then { default: Settings }}
      <Settings onclose={() => (settingsOpen = false)} />
    {:catch}
      <p class="dim">Nie udało się wczytać ustawień. Sprawdź połączenie i otwórz je ponownie.</p>
      <button class="text-btn" onclick={() => (settingsOpen = false)}>Zamknij</button>
    {/await}
  </div>
{/if}

<style>
  .shell {
    max-width: var(--col-max);
    margin: 0 auto;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    padding-left: var(--safe-left);
    padding-right: var(--safe-right);
  }

  .top {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: calc(var(--safe-top) + var(--sp-2)) var(--sp-4) var(--sp-2);
    background: linear-gradient(var(--c-bg) 70%, transparent);
  }

  .heading {
    display: flex;
    flex-direction: column;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    font-family: var(--f-display);
    font-weight: 500;
    font-size: var(--fs-xs);
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--c-led);
  }

  .gem {
    width: 7px;
    height: 7px;
    transform: rotate(45deg);
    border-radius: 1px;
    background: var(--c-led);
    box-shadow: 0 0 8px 1px var(--c-led-glow);
  }

  .title {
    margin: 0;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-xl);
    letter-spacing: 0.01em;
  }

  .icon-btn {
    width: var(--tap);
    height: var(--tap);
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--c-text-dim);
  }
  .icon-btn:active {
    background: var(--c-surface);
  }

  .content {
    flex: 1;
    padding: var(--sp-2) var(--sp-4) calc(var(--tabbar-h) + var(--safe-bottom) + var(--sp-5));
  }

  .tabbar {
    position: fixed;
    left: 50%;
    bottom: 0;
    transform: translateX(-50%);
    width: 100%;
    max-width: var(--col-max);
    z-index: 10;
    display: flex;
    padding: 0 calc(var(--safe-left) + var(--sp-1)) var(--safe-bottom) calc(var(--safe-right) + var(--sp-1));
    background: var(--c-scrim);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    border-top: 1px solid var(--c-line);
  }

  .tab {
    flex: 1;
    min-height: var(--tabbar-h);
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    border: 0;
    background: transparent;
    color: var(--c-text-faint);
    transition: color var(--dur-med) var(--ease-out);
  }

  .tab-label {
    font-family: var(--f-display);
    font-weight: 500;
    font-size: 0.8rem;
    letter-spacing: 0.02em;
  }

  /* Amp "jewel" LED above the active tab */
  .led {
    position: absolute;
    top: 5px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--c-line);
    transition:
      background var(--dur-med) var(--ease-out),
      box-shadow var(--dur-med) var(--ease-out);
  }

  .tab.active {
    color: var(--c-text);
  }
  .tab.active .led {
    background: var(--c-led);
    box-shadow:
      0 0 6px 1px var(--c-led-glow),
      0 0 16px 4px var(--c-led-glow);
  }

  .sheet-backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    background: rgb(0 0 0 / 0.55);
  }

  .sheet {
    position: fixed;
    z-index: 21;
    left: 50%;
    bottom: 0;
    transform: translateX(-50%);
    width: 100%;
    max-width: var(--col-max);
    max-height: 88dvh;
    overflow-y: auto;
    padding: var(--sp-4) var(--sp-4) calc(var(--safe-bottom) + var(--sp-5));
    background: var(--c-surface);
    border-radius: var(--r-lg) var(--r-lg) 0 0;
    border-top: 1px solid var(--c-line);
    animation: sheet-in var(--dur-slow) var(--ease-out);
  }

  .dim {
    color: var(--c-text-dim);
  }
  .crashed {
    padding: var(--sp-5) var(--sp-4);
    border: 1px solid var(--c-warn);
    border-radius: var(--r-md);
    text-align: center;
  }
  .text-btn {
    min-height: var(--tap);
    padding: 0 var(--sp-3);
    border: 0;
    background: transparent;
    color: var(--c-led);
  }

  .budget-bar {
    margin: 0 var(--sp-4) var(--sp-2);
    padding: var(--sp-2) var(--sp-3);
    border: 1px solid var(--c-amber);
    border-radius: var(--r-md);
    background: transparent;
    color: var(--c-amber);
    font-size: var(--fs-sm);
    text-align: left;
  }
  .budget-bar[data-state="exhausted"] {
    border-color: var(--c-warn);
    color: var(--c-warn);
  }

  @keyframes sheet-in {
    from {
      transform: translate(-50%, 100%);
    }
    to {
      transform: translate(-50%, 0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sheet {
      animation: fade-in var(--dur-med) linear;
    }
    @keyframes fade-in {
      from {
        opacity: 0;
      }
    }
  }
</style>
