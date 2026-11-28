<script lang="ts">
  import { onDestroy } from "svelte";
  import { testKey } from "../claude/client";
  import { ERROR_COPY, type ErrorKind } from "../claude/errors";
  import { BUDGET_USD, budgetState, monthSpendUsd, onUsageChange } from "../claude/usage";
  import BackupSection from "./BackupSection.svelte";
  import { loadSettings, saveSettings, type Settings } from "./settings";

  type Props = { onclose: () => void };
  let { onclose }: Props = $props();

  let settings = $state<Settings>(loadSettings());
  let draft = $state("");
  let checking = $state(false);
  let result = $state<"ok" | ErrorKind | null>(null);
  let ctrl: AbortController | null = null;
  let confirmRemove = $state(false);

  let spent = $state(monthSpendUsd());
  let budget = $state(budgetState());
  const offUsage = onUsageChange(() => {
    spent = monthSpendUsd();
    budget = budgetState();
  });
  onDestroy(() => {
    offUsage();
    ctrl?.abort();
  });

  const SEGMENTS = 10;
  // Nearest segment, but any spend lights at least one LED.
  const lit = $derived(spent > 0 ? Math.min(SEGMENTS, Math.max(1, Math.round((spent / BUDGET_USD) * SEGMENTS))) : 0);
  const usd = (n: number) => n.toFixed(2).replace(".", ",");
  const masked = (k: string) => (k.length > 12 ? `${k.slice(0, 7)}…${k.slice(-4)}` : "••••");

  async function check() {
    const key = draft.trim();
    if (!key || checking) return;
    ctrl?.abort();
    ctrl = new AbortController();
    checking = true;
    result = null;
    const r = await testKey(key, ctrl.signal);
    checking = false;
    result = r;
    if (r === "ok") {
      settings = { ...settings, apiKey: key };
      saveSettings(settings);
      draft = "";
    }
  }

  function removeKey() {
    settings = { ...settings, apiKey: null };
    saveSettings(settings);
    result = null;
    confirmRemove = false;
  }

  function toggleChat() {
    settings = { ...settings, chatEnabled: !settings.chatEnabled };
    saveSettings(settings);
  }

  const resultCopy = $derived(
    result === null
      ? ""
      : result === "ok"
        ? "Klucz działa. Zapisany tylko w tym telefonie."
        : result === "offline"
          ? "Nie da się sprawdzić klucza bez internetu. Spróbuj, gdy telefon będzie online."
          : result === "bad_key"
            ? "Ten klucz nie działa: jest błędny albo unieważniony. Skopiuj go ponownie z konsoli Anthropic (API keys)."
            : ERROR_COPY[result],
  );
</script>

<div class="sheet-head">
  <h2 id="settings-title">Ustawienia</h2>
  <button class="text-btn" onclick={onclose}>Zamknij</button>
</div>

<section class="block" aria-labelledby="key-h">
  <h3 id="key-h">Klucz API Claude</h3>
  {#if settings.apiKey}
    <div class="saved">
      <span class="led on" aria-hidden="true"></span>
      <span class="mono-ish">{masked(settings.apiKey)}</span>
      {#if confirmRemove}
        <span class="confirm">
          <button class="text-btn small danger" onclick={removeKey}>Na pewno? Usuń</button>
          <button class="text-btn small" onclick={() => (confirmRemove = false)}>Anuluj</button>
        </span>
      {:else}
        <button class="text-btn small" onclick={() => (confirmRemove = true)}>Usuń klucz</button>
      {/if}
    </div>
    <p class="dim small">Żeby zmienić klucz, wklej nowy poniżej.</p>
  {:else}
    <p class="dim small">Bez klucza działają stroik, sprzęt i ćwiczenia. Brzmienia i czat potrzebują klucza.</p>
  {/if}

  <!-- No <form> and no type=password: iOS would offer to save it to iCloud Keychain.
       The text is masked with CSS instead. -->
  <div class="key-form">
    <label class="visually-hidden" for="api-key">Klucz API</label>
    <input
      id="api-key"
      class="masked"
      type="text"
      inputmode="text"
      autocomplete="off"
      autocapitalize="off"
      autocorrect="off"
      spellcheck="false"
      enterkeyhint="done"
      placeholder="sk-ant-…"
      bind:value={draft}
      onkeydown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void check();
        }
      }}
    />
    <button class="primary" type="button" disabled={!draft.trim() || checking} onclick={() => void check()}>
      {checking ? "Sprawdzam…" : "Sprawdź i zapisz"}
    </button>
  </div>
  {#if resultCopy}
    <p class="result" class:ok={result === "ok"} role="status">{resultCopy}</p>
  {/if}
</section>

<section class="block" aria-labelledby="usage-h">
  <h3 id="usage-h">Zużycie w tym miesiącu</h3>
  <div class="meter" data-state={budget} role="meter" aria-valuemin="0" aria-valuemax={BUDGET_USD} aria-valuenow={Number(spent.toFixed(2))} aria-label="Wydatki na Claude w tym miesiącu">
    {#each Array.from({ length: SEGMENTS }, (_, i) => i) as i (i)}
      <span class="seg" class:lit={i < lit} class:hot={i >= 8}></span>
    {/each}
  </div>
  <p class="usage-line">
    Wykorzystano <strong>{usd(spent)}</strong> z {usd(BUDGET_USD)} USD w tym miesiącu (szacunek)
  </p>
  {#if budget === "exhausted"}
    <p class="small warn">{ERROR_COPY.limit}</p>
  {:else}
    <p class="dim small">Liczone w tym telefonie z odpowiedzi Claude. Wiążący jest limit ustawiony w konsoli Anthropic.</p>
  {/if}
</section>

<section class="block" aria-labelledby="chat-h">
  <div class="row">
    <div>
      <h3 id="chat-h">Czat z Claude</h3>
      <p class="dim small">Wyłączenie ukrywa zakładkę Claude. Dobór brzmień działa dalej.</p>
    </div>
    <button class="switch" role="switch" aria-checked={settings.chatEnabled} aria-labelledby="chat-h" onclick={toggleChat}>
      <span class="knob"></span>
    </button>
  </div>
</section>

<section class="block" aria-labelledby="backup-h">
  <h3 id="backup-h">Kopia zapasowa</h3>
  <BackupSection />
</section>

<section class="block" aria-labelledby="parent-h">
  <h3 id="parent-h">Instrukcja dla rodzica</h3>
  <p class="dim small">Jednorazowo, ok. 5 minut. Kolejność ma znaczenie.</p>
  <ol class="steps">
    <li>
      Na telefonie dziecka otwórz stronę w Safari, naciśnij Udostępnij i wybierz „Dodaj do ekranu głównego” (iOS może to nazywać „Do ekranu początkowego”). Dalej używaj aplikacji z tej ikony.
    </li>
    <li>Na komputerze zaloguj się do konsoli Anthropic: <span class="mono-ish">platform.claude.com</span>. Jeśli organizacja nie ma jeszcze środków, dodaj kredyty w Billing.</li>
    <li>W Settings › Workspaces utwórz nowy workspace „gitara”.</li>
    <li>W tym workspace ustaw limit wydatków (Limits › Spend limit) na 5 USD miesięcznie.</li>
    <li>W API keys utwórz klucz przypisany do workspace „gitara” i skopiuj go.</li>
    <li>Otwórz aplikację z ikony, wejdź w Ustawienia, wklej klucz i naciśnij „Sprawdź i zapisz”.</li>
  </ol>
  <p class="dim small">
    iOS trzyma osobne dane dla Safari i dla aplikacji z ekranu głównego: klucz wpisany w Safari nie pojawi się pod ikoną. Sprzęt i zapisane brzmienia przeniesiesz kopią zapasową (wyżej).
  </p>
  <p class="dim small">
    Klucz zostaje tylko w tym telefonie. Po zgubieniu telefonu unieważnij klucz w konsoli (API keys). Po przekroczeniu limitu Claude przestaje odpowiadać do 1-go dnia miesiąca, reszta aplikacji działa normalnie.
  </p>
</section>

<style>
  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .sheet-head h2 {
    margin: 0;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }

  .block {
    padding: var(--sp-4) 0;
    border-top: 1px solid var(--c-line);
  }
  .block:first-of-type {
    border-top: 0;
  }

  h3 {
    margin: 0 0 var(--sp-2);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-md);
    letter-spacing: 0.02em;
  }

  .dim {
    color: var(--c-text-dim);
  }
  .small {
    margin: var(--sp-1) 0 0;
    font-size: var(--fs-sm);
  }
  .warn {
    color: var(--c-warn);
  }

  .text-btn {
    min-height: var(--tap);
    padding: 0 var(--sp-3);
    border: 0;
    background: transparent;
    color: var(--c-led);
  }
  .confirm {
    display: flex;
    margin-left: auto;
  }
  .confirm .text-btn.small {
    margin-left: 0;
  }
  .text-btn.danger {
    color: var(--c-warn);
  }
  .text-btn.small {
    margin-left: auto;
    font-size: var(--fs-sm);
  }

  .saved {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }

  .mono-ish {
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.02em;
    color: var(--c-text);
  }

  .led {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c-line);
  }
  .led.on {
    background: var(--c-ok);
    box-shadow: 0 0 8px 1px var(--c-ok-glow);
  }

  .key-form {
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
    margin-top: var(--sp-3);
  }

  input {
    min-height: var(--tap);
    padding: 0 var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
    background: var(--c-bg);
    color: var(--c-text);
    font: inherit;
    font-size: 16px; /* no iOS zoom on focus */
  }
  input.masked {
    -webkit-text-security: disc;
  }
  input:focus {
    border-color: var(--c-led);
    outline: none;
  }

  .primary {
    min-height: var(--tap);
    border: 0;
    border-radius: 999px;
    background: var(--c-led);
    color: var(--c-on-led);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-md);
  }
  .primary:disabled {
    opacity: 0.45;
  }

  .result {
    margin: var(--sp-2) 0 0;
    font-size: var(--fs-sm);
    color: var(--c-warn);
  }
  .result.ok {
    color: var(--c-ok);
  }

  /* Usage meter: a row of amp-style LEDs. */
  .meter {
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    gap: 5px;
    margin: var(--sp-2) 0;
  }
  .seg {
    height: 14px;
    border-radius: 3px;
    background: var(--c-panel);
    border: 1px solid var(--c-line);
    transition:
      background var(--dur-med) var(--ease-out),
      box-shadow var(--dur-med) var(--ease-out);
  }
  .seg.lit {
    background: var(--c-led);
    border-color: transparent;
    box-shadow: 0 0 8px var(--c-led-glow);
  }
  .seg.lit.hot,
  .meter[data-state="warn"] .seg.lit {
    background: var(--c-amber);
    box-shadow: 0 0 8px var(--c-amber-glow);
  }
  .meter[data-state="exhausted"] .seg.lit {
    background: var(--c-warn);
    box-shadow: 0 0 8px var(--c-warn-glow);
  }

  .usage-line {
    margin: 0;
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .usage-line strong {
    color: var(--c-text);
    font-family: var(--f-display);
    font-size: var(--fs-lg);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--sp-4);
  }

  .switch {
    flex: none;
    position: relative;
    width: 52px;
    height: 32px;
    border: 1px solid var(--c-line);
    border-radius: 999px;
    background: var(--c-panel);
    transition: background var(--dur-med) var(--ease-out);
  }
  /* The track is 32px tall; the finger gets 44. */
  .switch::after {
    content: "";
    position: absolute;
    inset: -7px 0;
  }
  .switch .knob {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--c-text-dim);
    transition:
      transform var(--dur-med) var(--ease-spring),
      background var(--dur-med) var(--ease-out);
  }
  .switch[aria-checked="true"] {
    background: var(--c-led-soft);
    border-color: var(--c-led);
  }
  .switch[aria-checked="true"] .knob {
    transform: translateX(20px);
    background: var(--c-led);
    box-shadow: 0 0 8px var(--c-led-glow);
  }

  .steps {
    margin: var(--sp-3) 0 0;
    padding-left: 1.4em;
    font-size: var(--fs-sm);
    line-height: 1.5;
  }
  .steps li {
    margin-bottom: var(--sp-2);
    padding-left: var(--sp-1);
  }
  .steps li::marker {
    color: var(--c-led);
    font-family: var(--f-display);
    font-weight: 600;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
