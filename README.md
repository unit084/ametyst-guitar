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

## Instrukcja dla rodzica: klucz API i limit wydatków

Jednorazowo, ok. 5 minut, w przeglądarce na komputerze. Ta sama instrukcja jest w aplikacji (Ustawienia).

1. Zaloguj się do konsoli Anthropic: `platform.claude.com`. Jeśli organizacja nie ma jeszcze środków, dodaj kredyty w Billing.
2. W Settings › Workspaces utwórz nowy workspace „gitara”.
3. W tym workspace ustaw limit wydatków (Limits › Spend limit) na 5 USD miesięcznie.
4. W API keys utwórz klucz przypisany do workspace „gitara” i skopiuj go.
5. Na telefonie otwórz aplikację › Ustawienia (ikona w prawym górnym rogu), wklej klucz i naciśnij „Sprawdź i zapisz”.

- Klucz zostaje tylko w tym telefonie. Po zgubieniu telefonu unieważnij klucz w konsoli (API keys).
- Licznik w aplikacji („Wykorzystano X z 5,00 USD”) to szacunek liczony w telefonie. Wiążący jest limit w konsoli: po jego przekroczeniu Claude przestaje odpowiadać do 1-go dnia miesiąca, reszta aplikacji działa normalnie.
- W Ustawieniach można wyłączyć czat z Claude (zakładka znika, dobór brzmień działa dalej).
- Model: `claude-sonnet-5-5` (stała `MODEL` w `src/claude/client.ts`).

Dokumentacja projektu: `docs/superpowers/specs/` i `docs/superpowers/plans/`.
