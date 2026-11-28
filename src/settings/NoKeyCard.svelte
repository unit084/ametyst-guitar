<script lang="ts">
  /** Shown where a Claude feature needs the API key. */
  let { what, onopensettings }: { what: string; onopensettings: () => void } = $props();
</script>

<section class="card">
  <p class="lead">{what} działa przez Claude i potrzebuje klucza API.</p>
  <p class="dim">Rodzic wkleja klucz raz w Ustawieniach. Instrukcja jest tam krok po kroku.</p>
  <button class="primary" onclick={onopensettings}>Otwórz ustawienia</button>
</section>

<style>
  .card {
    padding: var(--sp-4);
    border: 1px solid var(--c-line);
    border-radius: var(--r-lg);
    background: var(--c-surface);
  }
  .lead {
    margin: 0 0 var(--sp-2);
    font-weight: 600;
  }
  .dim {
    margin: 0;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .primary {
    width: 100%;
    min-height: 48px;
    margin-top: var(--sp-3);
    border: 0;
    border-radius: 999px;
    background: var(--c-led);
    color: var(--c-on-led);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
    box-shadow: 0 0 20px var(--c-led-glow);
  }
</style>
