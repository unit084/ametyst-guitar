# Ametyst Guitar

Mobilna strona (iPhone, Safari) dla gitarzysty: stroik, dobór brzmienia do własnego sprzętu z pomocą Claude, czat, metronom, akordy i gra „trafiaj nuty”.

Link: https://unit084.github.io/ametyst-guitar/

## Rozwój

```sh
npm install
npm run dev      # serwer deweloperski
npm test         # testy (Vitest)
npm run check    # svelte-check
npm run build    # build do dist/
```

Każdy push na `main` buduje i publikuje stronę na GitHub Pages (`.github/workflows/deploy.yml`).

## Prywatność i klucz API

- Brak backendu, analityki i usług zewnętrznych poza `api.anthropic.com`.
- Klucz API **nigdy** nie trafia do repozytorium. Wpisuje się go raz w ustawieniach strony na telefonie; zapisany jest tylko w `localStorage` tego urządzenia.

Instrukcja dla rodzica (konfiguracja klucza i limitu wydatków) — w przygotowaniu.

Dokumentacja projektu: `docs/superpowers/specs/` i `docs/superpowers/plans/`.
