# Ametyst Guitar — plan implementacji

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mobilna (iPhone) strona po polsku: stroik, dobór brzmienia przez Claude do sprzętu syna z wynikiem dokładności %, czat-pomocnik, metronom, akordy i gra „trafiaj nuty”, opublikowana na GitHub Pages.

**Architecture:** Statyczna aplikacja SPA (Vite + Svelte 5 + TypeScript) bez backendu. Audio (mikrofon, detekcja wysokości, synteza) w Web Audio. Claude wołany z przeglądarki oficjalnym SDK kluczem API zapisanym w `localStorage`. Wszystkie dane lokalnie w telefonie. Logika czysta (pitch, nuty, walidacja odpowiedzi Claude, koszty, metronom, gra) w modułach `.ts` z testami Vitest; komponenty `.svelte` cienkie.

**Tech Stack:** Vite, Svelte 5, TypeScript, Vitest, `@anthropic-ai/sdk` (+ `zod`, helper `zodOutputFormat`), GitHub Actions → GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-11-28-gitara-app-design.md` — czytaj razem z planem.

## Global Constraints

- Nazwa aplikacji: **Ametyst Guitar** (krótka: „Ametyst”) — tytuł, nagłówek, `apple-mobile-web-app-title`, manifest. Akcent motywu: ametystowy fiolet.
- Interfejs i wszystkie teksty po polsku. Ton „dorosły”: jak do ok. 20-letniego muzyka, rzeczowo, fachowe słownictwo, bez infantylizacji i dziecięcych ozdobników.
- Tylko mobile: projekt pod 375–430 px, `viewport-fit=cover`, `env(safe-area-inset-*)`; na szerszym ekranie wyśrodkowana kolumna max 430 px.
- Cel: Safari iOS 26+ (testy na iOS 27.2.x, iPhone 14 Pro Max i iPhone 16). Bez polyfilli dla starszych.
- **Klucz API nigdy w kodzie ani w repo.** Tylko `localStorage` urządzenia. Żadnych sekretów w `.env` commitowanych.
- Brak analityki i usług zewnętrznych poza `api.anthropic.com`.
- Model: stała `MODEL = "claude-sonnet-5-5"` w `src/claude/client.ts`. `effort`: `"low"` czat, `"medium"` brzmienia. Włączony server-side fallback (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`); zawsze sprawdzaj `stop_reason === "refusal"`.
- Budżet: `BUDGET_USD = 5` miesięcznie.
- Przy pracy z API Claude załaduj skill `claude-api` i trzymaj się jego dokumentacji TypeScript (nie zgaduj sygnatur SDK). Przy pracy nad wyglądem załaduj skill `frontend-design`.
- Kierunek wizualny: ciemny „sceniczny” motyw, akcenty jak lampki/diody wzmacniacza, płynne animacje SVG/CSS/Canvas; respektuj `prefers-reduced-motion` (animacje dekoracyjne wyłączone, przejścia skrócone do opacity).
- Claude nie generuje tabulatur utworów (prompty mają to zabraniać).
- Repozytorium: `unit084/ametyst-guitar` (publiczne), Pages z GitHub Actions, `base: "/ametyst-guitar/"` w Vite.
- Komendy: `npm test` (vitest run), `npm run check` (svelte-check), `npm run build`. Każde zadanie kończy się zielonymi trzema komendami.

## Review Focus

1. Szum w pokoju, wybrzmiewająca struna, dominująca druga harmoniczna → stroik nie skacze o oktawę i nie „pływa”; przy ciszy pokazuje stan spoczynku. (Test w Task 2.)
2. Claude zwraca ustawienia dla gałek/urządzeń, których syn nie ma, lub wartości poza zakresem → strona je odrzuca/przycina, nigdy nie pokazuje nieistniejącej gałki. (Test w Task 7.)
3. Nieznany lub niejednoznaczny utwór („Smoke”, literówka, nie-piosenka) → Claude zwraca `status: "unknown" | "ambiguous"` z kandydatami zamiast zmyślonych ustawień; UI pokazuje wybór. (Test w Task 7.)
4. `localStorage` niedostępny lub z uszkodzonym JSON → aplikacja startuje z wartościami domyślnymi, bez białego ekranu. (Test w Task 1.)
5. Safari wstrzymuje `AudioContext` po zablokowaniu ekranu / przejściu do innej aplikacji → po powrocie stroik wznawia się jednym tapnięciem „Wznów”, bez przeładowania. (Test stanu w Task 3 + checkpoint na urządzeniu.)

---

## Struktura plików

```
index.html                     viewport, theme-color, manifest
vite.config.ts                 base "/ametyst-guitar/", svelte, vitest
.github/workflows/deploy.yml   build + deploy Pages
public/manifest.webmanifest, public/icons/*      (Task 13)
src/main.ts, src/App.svelte    nagłówek, dolny pasek zakładek, router zakładek
src/styles/tokens.css          kolory, typografia, odstępy, motion tokens
src/lib/storage.ts             bezpieczny localStorage
src/audio/notes.ts             częstotliwość ↔ nuta
src/audio/pitch.ts             detekcja wysokości (YIN)
src/audio/tunings.ts           strojenia
src/audio/mic.ts               mikrofon + AudioContext (stan, wznowienie)
src/audio/synth.ts             pluck / click (Task 10)
src/tuner/*.svelte, src/tuner/particles.ts
src/gear/catalog.ts            definicje urządzeń
src/gear/rig.ts                sprzęt syna (stan + operacje)
src/gear/GearTab.svelte
src/devices/knob.ts, Knob.svelte, Switch.svelte, DeviceView.svelte, SignalChain.svelte
src/claude/client.ts, usage.ts, errors.ts, prompts.ts, tone.ts, toneSchema.ts, gearDefine.ts, chat.ts
src/tone/ToneTab.svelte, AccuracyMeter.svelte, SavedTones.svelte, saved.ts
src/chat/ChatTab.svelte
src/practice/metronome.ts, Metronome.svelte, chords.ts, Fretboard.svelte, noteGame.ts, NoteGame.svelte, PracticeTab.svelte
src/settings/Settings.svelte, settings.ts, backup.ts
```
Testy obok modułów: `src/**/<nazwa>.test.ts`.

---

## ETAP 1 — szkielet + stroik

### Task 1: Szkielet, wdrożenie, powłoka zakładek, storage

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `svelte.config.js`, `index.html`, `.gitignore`, `src/main.ts`, `src/App.svelte`, `src/styles/tokens.css`, `src/lib/storage.ts`, `src/lib/storage.test.ts`, `.github/workflows/deploy.yml`, `README.md`
- Existing: `docs/` (spec i plan) — zostają.

**Interfaces:**
- Produces: `load<T>(key: string, fallback: T, validate?: (v: unknown) => v is T): T`, `save(key: string, value: unknown): boolean` (false gdy zapis się nie udał), `remove(key: string): void`. Klucze z prefiksem `gitara:v1:`.
- Produces: `App.svelte` z typem `TabId = "tuner" | "tone" | "practice" | "gear" | "chat"`; aktywna zakładka zapamiętana pod `gitara:v1:tab`. Etykiety: Stroik, Brzmienie, Ćwicz, Sprzęt, Claude. Ikona ustawień w nagłówku otwiera panel `Settings` (na razie pusty placeholder).

- [ ] **Step 1: `git init`, scaffold Vite + Svelte 5 + TS, Vitest, svelte-check; skrypty `test`, `check`, `build`, `dev`.**
- [ ] **Step 2: Testy storage** w `src/lib/storage.test.ts`:
  - `load` zwraca `fallback`, gdy klucza brak;
  - `load` zwraca `fallback`, gdy wartość to `"{nie-json"`;
  - `load` zwraca `fallback`, gdy `validate` zwraca false;
  - `load`/`save` zwracają fallback/false, gdy `localStorage.getItem`/`setItem` rzuca (mock rzucający `SecurityError`);
  - round-trip `save` → `load` obiektu.
- [ ] **Step 3: `npm test` → FAIL.**
- [ ] **Step 4: Implementacja `storage.ts`** (każdy dostęp w try/catch).
- [ ] **Step 5: `npm test` → PASS.**
- [ ] **Step 6: Powłoka UI**: `tokens.css` (zmienne kolorów tła/powierzchni/akcentu „dioda” + tokeny ruchu), dolny pasek z 5 zakładkami z ikonami SVG, safe-area, placeholdery zakładek. Strona startuje, gdy storage rzuca.
- [ ] **Step 7: Workflow Pages** (`actions/configure-pages`, `upload-pages-artifact` z `dist`, `deploy-pages`; trigger push na `main`).
- [ ] **Step 8: Repo i wdrożenie**: `gh repo create unit084/ametyst-guitar --public --source . --push`; włącz Pages ze źródłem „GitHub Actions” (`gh api -X POST repos/unit084/ametyst-guitar/pages -f build_type=workflow`).
- [ ] **Step 9: Weryfikacja**: `npm test && npm run check && npm run build` zielone; workflow zakończony sukcesem; `https://unit084.github.io/ametyst-guitar/` zwraca 200 i pokazuje pasek zakładek (sprawdź w przeglądarce w szerokości 390 px).
- [ ] **Step 10: Commit** `feat: app shell, safe storage, Pages deploy`.

### Task 2: Nuty, strojenia, detekcja wysokości

**Files:**
- Create: `src/audio/notes.ts`, `src/audio/notes.test.ts`, `src/audio/tunings.ts`, `src/audio/tunings.test.ts`, `src/audio/pitch.ts`, `src/audio/pitch.test.ts`

**Interfaces:**
- Produces (`notes.ts`): `type Note = { name: string; octave: number; midi: number; cents: number }`; `freqToNote(freq: number, a4 = 440): Note` (nazwy z krzyżykami: C, C#, D, …; `cents` zaokrąglone do 0.1); `midiToFreq(midi: number, a4 = 440): number`; `midiToName(midi: number): string` (np. `"E2"`).
- Produces (`tunings.ts`): `type Tuning = { id: string; label: string; strings: number[] }` (MIDI, od struny 6 do 1); `TUNINGS: Tuning[]`; `nearestString(freq: number, t: Tuning): { index: number; cents: number }`; `IN_TUNE_CENTS = 5`.
- Produces (`pitch.ts`): `detectPitch(buf: Float32Array, sampleRate: number): { freq: number; clarity: number } | null` — `null` przy ciszy (RMS < 0.01) lub `clarity < 0.85`. Zakres 60–1400 Hz. `class PitchSmoother { push(freq: number | null, tMs: number): number | null }` — mediana z ostatnich 5 odczytów, odrzuca skoki ≈ ×2/×0.5 względem mediany, zwraca `null` po 300 ms bez odczytu.

- [ ] **Step 1: Testy**:
  - `freqToNote(440)` → `{name:"A", octave:4, midi:69, cents:0}`; `freqToNote(445).cents` ≈ 19.6 (±0.1); `freqToNote(82.41)` → E2, |cents| < 1; `midiToName(40)` = `"E2"`.
  - `TUNINGS` zawiera id `standard` [40,45,50,55,59,64], `drop-d` [38,45,50,55,59,64], `eb` [39,44,49,54,58,63], `d-standard` [38,43,48,53,57,62], `open-g` [38,43,50,55,59,62]; `nearestString(147, standard).index` = 2 (D3).
  - `detectPitch` na syntetycznych sygnałach 48 kHz, bufor 4096: sygnał „gitarowy” (podstawowa + harmoniczne 2–6 o malejącej amplitudzie) dla 82.41, 110, 146.83, 196, 246.94, 329.63 Hz → błąd < 2 centy; sygnał z 2. harmoniczną 2× silniejszą od podstawowej przy 82.41 Hz → nadal ~82.41 (nie 164.8); cisza → `null`; biały szum → `null`; sygnał z wykładniczym wybrzmieniem → poprawna wysokość, dopóki RMS > 0.01.
  - `PitchSmoother`: sekwencja [110,110,220,110,110] → zwraca ~110; po 300 ms samych `null` → `null`.
- [ ] **Step 2: `npm test` → FAIL.**
- [ ] **Step 3: Implementacja** — YIN (próg 0.15, interpolacja paraboliczna minimum), `clarity = 1 - d'(τ)`.
- [ ] **Step 4: `npm test` → PASS; `npm run check`, `npm run build` zielone.**
- [ ] **Step 5: Commit** `feat: note math, tunings, YIN pitch detection`.

### Task 3: Mikrofon i zakładka Stroik

**Files:**
- Create: `src/audio/mic.ts`, `src/audio/mic.test.ts`, `src/tuner/TunerTab.svelte`, `src/tuner/TunerDial.svelte`, `src/tuner/StringRow.svelte`, `src/tuner/particles.ts`
- Modify: `src/App.svelte` (podpięcie zakładki)

**Interfaces:**
- Consumes: `detectPitch`, `PitchSmoother`, `freqToNote`, `TUNINGS`, `nearestString`, `IN_TUNE_CENTS`, `load/save`.
- Produces (`mic.ts`): `type MicState = "idle" | "starting" | "running" | "suspended" | "denied" | "unsupported" | "error"`; `createMic(deps?: { getUserMedia?, createContext? }): { state: () => MicState; onState(fn: (s: MicState) => void): () => void; start(): Promise<void>; resume(): Promise<void>; stop(): void; read(buf: Float32Array): boolean; sampleRate(): number }`. `start()` musi być wołany z gestu. Ustawienia `getUserMedia`: `echoCancellation:false, noiseSuppression:false, autoGainControl:false`. Nasłuch `visibilitychange` + `AudioContext.onstatechange` → `suspended`. Zależności wstrzykiwane dla testów.
- Produces (`particles.ts`): `burst(canvas: HTMLCanvasElement, x: number, y: number, color: string): void` (no-op przy reduced motion).

- [ ] **Step 1: Testy `mic.test.ts`** (z fałszywym getUserMedia/AudioContext): odmowa (`NotAllowedError`) → `denied`; brak `navigator.mediaDevices` → `unsupported`; udany start → `running`; zdarzenie `statechange` na `suspended` → `suspended`; `resume()` → `running`.
- [ ] **Step 2: `npm test` → FAIL; Step 3: implementacja; Step 4: PASS.**
- [ ] **Step 5: UI Stroika**: przycisk „Włącz stroik” (gest), wybór strojenia (zapamiętany `gitara:v1:tuning`), tryb Auto/ręczny wybór struny, tryb Chromatyczny; tarcza z igłą/łukiem ±50 centów, nazwa nuty, odchyłka w centach, rząd 6 strun z podświetleniem. Pętla `requestAnimationFrame` czyta bufor 4096. Nastrojone = |cents| < 5 przez 500 ms → zielone podświetlenie + `burst` + struna oznaczona jako nastrojona. Stany: `denied` → instrukcja „Ustawienia › Safari › Mikrofon”; `suspended` → przycisk „Wznów”; cisza → „Zagraj strunę”.
- [ ] **Step 6: Weryfikacja**: `npm test && npm run check && npm run build`; push → deploy zielony.
- [ ] **Step 7: Commit** `feat: tuner tab with mic and animated dial`.

**🔶 CHECKPOINT 1 (ojciec, iPhone 14 Pro Max):** otwórz link w Safari i jako aplikację z ekranu głównego; zgoda na mikrofon; nastrój 6 strun w standardzie i Drop D; zablokuj ekran i wróć → „Wznów” działa; animacja płynna. Zgłoś uwagi przed Etapem 2.

---

## ETAP 2 — sprzęt + brzmienie + dokładność

### Task 4: Katalog urządzeń, model sprzętu, zakładka Sprzęt

**Files:**
- Create: `src/gear/catalog.ts`, `src/gear/catalog.test.ts`, `src/gear/rig.ts`, `src/gear/rig.test.ts`, `src/gear/GearTab.svelte`

**Interfaces:**
- Produces (`catalog.ts`):
  ```ts
  type Control =
    | { id: string; label: string; kind: "knob"; min: number; max: number; step: number }
    | { id: string; label: string; kind: "switch"; options: string[] };
  type DeviceKind = "guitar" | "pedal" | "amp";
  type DeviceDef = { id: string; kind: DeviceKind; brand: string; model: string;
    category?: string; controls: Control[]; verified: boolean;
    look: { color: string; style: "compact-pedal" | "amp" | "guitar" | "generic" } };
  const CATALOG: DeviceDef[];
  function findDef(id: string, custom: DeviceDef[]): DeviceDef | undefined;
  ```
- Produces (`rig.ts`):
  ```ts
  type ChainItem = { deviceId: string; enabled: boolean };
  type Rig = { guitarId: string; pedals: ChainItem[]; ampId: string; custom: DeviceDef[] };
  function defaultRig(): Rig;          // HB-20R, DS-2 → CH-1, gitara "generic-electric"
  function addPedal(r: Rig, id: string, index?: number): Rig;
  function removePedal(r: Rig, index: number): Rig;
  function movePedal(r: Rig, from: number, to: number): Rig;
  function togglePedal(r: Rig, index: number): Rig;
  function loadRig(): Rig; function saveRig(r: Rig): void;   // klucz gitara:v1:rig
  function rigSummary(r: Rig): string;  // tekst dla promptów: urządzenia + ich kontrolki
  ```

- [ ] **Step 1: Ustal kontrolki z instrukcji producentów** (Harley Benton HB-20R, Boss DS-2, Boss CH-1) — znajdź oficjalne instrukcje/strony produktu, zapisz w `catalog.ts` komentarz ze źródłem URL przy każdym urządzeniu; `verified: true` tylko dla zweryfikowanych. Dodaj też 10–15 popularnych urządzeń (np. Boss SD-1, BD-2, DD-8, RV-6, TU-3 pominąć — bez kontrolek brzmienia; Ibanez TS9, ProCo RAT2, EHX Big Muff Pi, MXR Phase 90, Dunlop Cry Baby, Electro-Harmonix Holy Grail) — każde z URL źródła; gitary ogólne: „Elektryk SSS (typu Strat)”, „Elektryk HSS”, „Elektryk HH (typu Les Paul)”, „Elektryk SS (typu Tele)” z przełącznikiem przetworników i gałkami Volume/Tone.
- [ ] **Step 2: Testy**: każdy `DeviceDef` w `CATALOG` ma unikalne `id`, ≥1 kontrolkę, knob z `min < max` i `step > 0`, switch z ≥2 opcjami; `defaultRig()` ma `ampId` HB-20R i pedały w kolejności DS-2, CH-1; `movePedal`, `removePedal`, `addPedal`, `togglePedal` niemutujące i poprawne na krańcach (indeks poza zakresem → bez zmian); `rigSummary(defaultRig())` zawiera nazwy wszystkich kontrolek DS-2.
- [ ] **Step 3: FAIL → Step 4: implementacja → Step 5: PASS.**
- [ ] **Step 6: GearTab**: sekcje Gitara / Pedały (kolejność = łańcuch, przeciąganie + przyciski ↑↓ dla dostępności, przełącznik włącz/wyłącz, usuń) / Wzmacniacz; „Dodaj” z wyszukiwarką po katalogu; przycisk „Nie ma na liście — wpisz” (aktywny po Task 8, do tego czasu ukryty).
- [ ] **Step 7: Weryfikacja + Commit** `feat: device catalog, rig model, gear tab`.

### Task 5: Wizualizacja urządzeń i łańcucha sygnału

**Files:**
- Create: `src/devices/knob.ts`, `src/devices/knob.test.ts`, `src/devices/Knob.svelte`, `src/devices/Switch.svelte`, `src/devices/DeviceView.svelte`, `src/devices/SignalChain.svelte`

**Interfaces:**
- Consumes: `DeviceDef`, `Control`, `Rig`.
- Produces (`knob.ts`): `valueToAngle(v: number, min: number, max: number): number` (−135…+135°, wartości poza zakresem przycięte); `formatValue(v: number): string` (np. `"6.5"`, `"10"`).
- Produces: `<DeviceView def={DeviceDef} settings={Record<string, number|string> | null} enabled={boolean} animate={boolean} />` — rysuje urządzenie w stylu `look.style` (kompaktowy pedał w kolorze `look.color`, panel wzmacniacza, gitara), gałki animowane sprężyście od 0 do wartości przy pojawieniu się (czas staggerowany), dioda „on”. `<SignalChain rig={Rig} settings={Map<string, Record<string, number|string>>} />` — pionowy łańcuch gitara → pedały → wzmacniacz z animowanym „impulsem” płynącym kablem (wyłączone przy reduced motion), wyłączone pedały wyszarzone.

- [ ] **Step 1: Testy `knob.test.ts`**: `valueToAngle(0,0,10)` = −135; `(10,0,10)` = 135; `(5,0,10)` = 0; `(12,0,10)` = 135; `formatValue(6.5)` = `"6.5"`, `formatValue(10)` = `"10"`.
- [ ] **Step 2: FAIL → implementacja → PASS.**
- [ ] **Step 3: Komponenty** (skill `frontend-design`): realistyczne, „efektowne” rysunki SVG; etykiety kontrolek z definicji; switch pokazuje wybraną opcję. Strona demo w zakładce Sprzęt: podgląd łańcucha syna z gałkami na „12 godzinie”.
- [ ] **Step 4: Weryfikacja** (`npm test && npm run check && npm run build`; wizualnie w 390 px) **+ Commit** `feat: animated device and signal chain views`.

### Task 6: Klient Claude, ustawienia klucza, licznik kosztów, błędy

**Files:**
- Create: `src/claude/client.ts`, `src/claude/usage.ts`, `src/claude/usage.test.ts`, `src/claude/errors.ts`, `src/claude/errors.test.ts`, `src/settings/settings.ts`, `src/settings/Settings.svelte`
- Modify: `src/App.svelte` (panel ustawień, globalny pasek limitu)

**Interfaces:**
- Produces (`settings.ts`): `type Settings = { apiKey: string | null; chatEnabled: boolean }` (domyślnie `chatEnabled: true`); `loadSettings()`, `saveSettings(s)`; klucz `gitara:v1:settings`.
- Produces (`client.ts`): `MODEL = "claude-sonnet-5-5"`; `getClient(): Anthropic | null` (null bez klucza; `new Anthropic({ apiKey, dangerouslyAllowBrowser: true })`); `testKey(key: string): Promise<"ok" | ErrorKind>` (najtańsze możliwe wywołanie).
- Produces (`usage.ts`): `PRICING = { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }` (USD/MTok — **zweryfikuj z aktualnym cennikiem Anthropic przy implementacji**); `BUDGET_USD = 5`; `costUsd(u: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }): number`; `recordUsage(u, now = new Date()): void` (klucz `gitara:v1:usage:YYYY-MM`); `monthSpendUsd(now = new Date()): number`; `budgetState(now?): "ok" | "warn" | "exhausted"` (warn ≥ 80%, exhausted ≥ 100%).
- Produces (`errors.ts`): `type ErrorKind = "no_key" | "bad_key" | "limit" | "rate" | "offline" | "refusal" | "other"`; `classifyError(e: unknown): ErrorKind`; `ERROR_COPY: Record<ErrorKind, string>` (polskie, rzeczowe komunikaty z działaniem naprawczym; `limit`: „Limit na ten miesiąc wykorzystany. Wraca 1-go. Stroik i ćwiczenia działają dalej.”).

- [ ] **Step 1: Testy**: `costUsd({input_tokens:1_000_000, output_tokens:0})` = 2; `({input_tokens:0, output_tokens:1_000_000})` = 10; cache read 1M = 0.1; `recordUsage` w listopadzie i grudniu → osobne miesiące; `budgetState` przy 4.0 USD = warn, 5.0 = exhausted, 1.0 = ok; `classifyError` dla `Anthropic.AuthenticationError` → bad_key, `RateLimitError` → rate, `APIConnectionError` → offline, błąd 400 z komunikatem o kredytach/limicie wydatków (dopasowanie `/credit|spend|billing|limit/i`) → limit, nieznany → other (użyj klas błędów SDK, nie porównań stringów tam, gdzie klasa istnieje).
- [ ] **Step 2: FAIL → implementacja → PASS.**
- [ ] **Step 3: Panel ustawień**: pole klucza (type=password, przycisk „Sprawdź”), pasek „Wykorzystano X,XX z 5,00 USD w tym miesiącu (szacunek)”, przełącznik „Czat z Claude” (dla rodzica), sekcja „Instrukcja dla rodzica”: krok po kroku — konsola Anthropic → nowy workspace „gitara” → limit wydatków 5 USD/mies. → klucz API w tym workspace → wklej tutaj; uwaga: przy zgubieniu telefonu unieważnij klucz w konsoli. Ta sama instrukcja w `README.md`.
- [ ] **Step 4: Weryfikacja + Commit** `feat: Claude client, API key settings, usage meter, error mapping`.

### Task 7: Dobór brzmienia z wynikiem dokładności (zakładka Brzmienie)

**Files:**
- Create: `src/claude/prompts.ts`, `src/claude/toneSchema.ts`, `src/claude/toneSchema.test.ts`, `src/claude/tone.ts`, `src/tone/saved.ts`, `src/tone/saved.test.ts`, `src/tone/ToneTab.svelte`, `src/tone/AccuracyMeter.svelte`, `src/tone/SavedTones.svelte`

**Interfaces:**
- Consumes: `getClient`, `MODEL`, `recordUsage`, `budgetState`, `classifyError`, `Rig`, `rigSummary`, `findDef`, `DeviceView`, `SignalChain`.
- Produces (`toneSchema.ts`) — schemat zod `ToneResponseSchema` i typy:
  ```ts
  type ToneStatus = "ok" | "unknown" | "ambiguous";
  type ToneResult = {
    status: ToneStatus;
    candidates: { song: string; artist: string }[];      // dla unknown/ambiguous
    song: string; artist: string; part: string;
    originalRig: string;                                  // krótko: sprzęt z nagrania
    guitar: { pickup: string; volume: number; tone: number; note: string };
    chain: { deviceId: string; enabled: boolean; settings: Record<string, number | string>; note: string }[];
    accuracy: { overall: number;
      breakdown: { area: "wzmacniacz" | "przester" | "efekty" | "gitara"; score: number; why: string }[];
      upgrades: { gear: string; newScore: number; why: string }[] };
    summary: string; playingTips: string[];
  };
  function validateTone(raw: unknown, rig: Rig): ToneResult;  // rzuca ToneValidationError, gdy nie da się uratować
  ```
  Reguły `validateTone`: usuń pozycje `chain` z `deviceId` spoza sprzętu (pedały + wzmacniacz); usuń klucze `settings` spoza kontrolek urządzenia; knob → przytnij do [min,max] i zaokrąglij do `step`; switch → wartość spoza `options` usuń; `guitar.pickup` spoza opcji przełącznika gitary → pierwsza opcja; `overall` i `score` → liczby całkowite 0–100; `newScore` ≥ `overall`; brakujące urządzenie ze sprzętu → dodaj z `settings: {}` i `enabled: false`; dla `status !== "ok"` pozostałe pola mogą być puste.
- Produces (`tone.ts`): `requestTone(input: { query: string; part?: string }, rig: Rig, signal?: AbortSignal): Promise<ToneResult>`; `refineTone(prev: ToneResult, instruction: string, rig: Rig, signal?: AbortSignal): Promise<ToneResult>`. `client.messages.parse` z `output_config: { format: zodOutputFormat(ToneResponseSchema), effort: "medium" }`, prompt systemowy z `cache_control` (stała część: rola, zasady, katalog kontrolek sprzętu syna), fallback beta z Global Constraints, `recordUsage(response.usage)`, `stop_reason === "refusal"` → błąd `refusal`. Przed wywołaniem `budgetState() === "exhausted"` → błąd `limit` bez wywołania API.
- Produces (`prompts.ts`): `SYSTEM_TONE: string` — zasady: po polsku, ton dorosły i fachowy; używaj wyłącznie podanych kontrolek i urządzeń; skala i opcje dokładnie z definicji; oceń `accuracy` uczciwie (różnice lampa/tranzystor, typ przesteru, przetworniki, efekty z nagrania, których brak); `upgrades` konkretne i realistyczne; jeśli utwór nieznany lub niejednoznaczny → `status` unknown/ambiguous + kandydaci, bez zmyślania; nigdy tabulatur; wyłączaj pedały, których nie ma w oryginalnym brzmieniu.
- Produces (`saved.ts`): `type SavedTone = { id: string; savedAt: string; result: ToneResult }`; `listSaved(): SavedTone[]`, `saveTone(r: ToneResult): SavedTone`, `deleteSaved(id: string): void`; klucz `gitara:v1:tones`, maks. 100 (najstarsze odpadają).

- [ ] **Step 1: Testy `toneSchema.test.ts`** (na `defaultRig()`): odpowiedź z `deviceId: "boss-ds-1"` (spoza sprzętu) → usunięta; `settings: { dist: 14, foo: 3 }` dla DS-2 → `dist` = 10, `foo` usunięte; wartość 6.3 przy step 0.5 → 6.5; switch DS-2 z opcją spoza listy → usunięty; `overall: 87.6` → 88, `overall: 140` → 100; `upgrades[].newScore` < `overall` → podniesione do `overall`; brak CH-1 w `chain` → dodany z `enabled: false`; `status: "ambiguous"` z 2 kandydatami i pustymi polami → przechodzi; śmieci (`"abc"`) → `ToneValidationError`.
- [ ] **Step 2: Testy `saved.test.ts`**: zapis/odczyt/usunięcie; 101. zapis usuwa najstarszy.
- [ ] **Step 3: FAIL → implementacja → PASS.**
- [ ] **Step 4: ToneTab**: pole „Utwór lub artysta” + opcjonalna część (Intro / Riff / Zwrotka / Refren / Solo), przycisk „Dobierz brzmienie”; stan ładowania (szkielet łańcucha z pulsującymi diodami); wynik: `AccuracyMeter` (animowany pierścień % z etykietą „szacunek”, rozbicie na 4 obszary, „Co podniesie wynik”), `SignalChain` z ustawieniami, karta gitary (przetwornik, volume, tone), podsumowanie, wskazówki gry; pole doprecyzowania („np. więcej przesteru, mniej basu”) → `refineTone`; „Zapisz” → `SavedTones`; dla `ambiguous/unknown` lista kandydatów do wyboru; błędy przez `ERROR_COPY`; bez klucza → karta z odnośnikiem do ustawień.
- [ ] **Step 5: Weryfikacja** testy + check + build; jedno prawdziwe wywołanie z kluczem testowym (jeśli orkiestrator go dostarczy) dla „Smoke on the Water” i „Smoke” (oczekiwane: ok / ambiguous). **Commit** `feat: tone matching with accuracy score`.

### Task 8: Dodawanie urządzeń spoza katalogu przez Claude

**Files:**
- Create: `src/claude/gearDefine.ts`, `src/claude/gearDefine.test.ts`
- Modify: `src/gear/GearTab.svelte`

**Interfaces:**
- Consumes: `getClient`, `MODEL`, `recordUsage`, `DeviceDef`, `Control`, `Rig`.
- Produces: `defineDevice(name: string, kind: DeviceKind, signal?: AbortSignal): Promise<DeviceDef>` — Claude zwraca (structured output) `brand`, `model`, `category`, `controls`, `look.color`; wynik przechodzi przez `normalizeDef(raw: unknown, kind: DeviceKind): DeviceDef` (id `custom-<slug>-<4 znaki losowe>`, `verified: false`, `style` z `kind`, odrzuca kontrolki bez id/label, knob bez sensownego zakresu → 0–10 step 0.5, maks. 12 kontrolek). Jeśli Claude nie zna urządzenia → błąd `unknown_device` i komunikat „Nie znam tego modelu — sprawdź nazwę”.

- [ ] **Step 1: Testy `normalizeDef`**: kontrolka bez `label` odrzucona; knob `{min:5,max:5}` → 0–10; 20 kontrolek → 12; `verified` zawsze false; `id` zaczyna się od `custom-`.
- [ ] **Step 2: FAIL → implementacja → PASS.**
- [ ] **Step 3: UI**: „Nie ma na liście — wpisz” → nazwa + typ → podgląd `DeviceView` z etykietą „niezweryfikowane” → „Dodaj do sprzętu” (zapis w `rig.custom`).
- [ ] **Step 4: Weryfikacja + Commit** `feat: add custom gear via Claude`.

**🔶 CHECKPOINT 2 (ojciec):** wklej klucz z workspace „gitara”, sprawdź licznik; dobierz brzmienia dla 3–4 ulubionych utworów syna; czy ustawienia da się przekręcić na prawdziwym DS-2/CH-1/HB-20R; czy % i uzasadnienia mają sens; dodaj pedał spoza listy.

---

## ETAP 3 — czat

### Task 9: Zakładka Claude (czat)

**Files:**
- Create: `src/claude/chat.ts`, `src/claude/chat.test.ts`, `src/chat/ChatTab.svelte`
- Modify: `src/claude/prompts.ts` (dodaj `SYSTEM_CHAT`), `src/App.svelte` (ukrycie zakładki, gdy `chatEnabled === false`)

**Interfaces:**
- Consumes: `getClient`, `MODEL`, `recordUsage`, `budgetState`, `classifyError`, `rigSummary`, `listSaved`, `loadSettings`.
- Produces: `type ChatMsg = { role: "user" | "assistant"; text: string }`; `buildChatMessages(history: ChatMsg[], maxTurns = 6): ChatMsg[]` (ostatnie `maxTurns` wymian, zawsze kończy się `user`); `sendChat(history: ChatMsg[], ctx: { rig: Rig; lastTone: ToneResult | null }, onText: (full: string) => void, signal?: AbortSignal): Promise<string>` — streaming (`client.messages.stream`, `finalMessage()`), `effort: "low"`, system = `SYSTEM_CHAT` (cache) + kontekst sprzętu i ostatniego brzmienia.
- `SYSTEM_CHAT`: rozmówca to młody gitarzysta-samouk z dużą wiedzą — pisz jak do ok. 20-letniego muzyka (rzeczowo, koleżeńsko, fachowo, bez infantylizacji); tylko gitara, muzyka, sprzęt, technika, teoria; uprzejmie odmawiaj innych tematów i wracaj do gitary; treści bezpieczne dla nastolatka; bez tabulatur utworów (możesz opisać technikę, ćwiczenia, skale); zwięźle, po polsku.

- [ ] **Step 1: Testy `buildChatMessages`**: 20 wiadomości → ostatnie 12 (6 wymian) i pierwsza to `user`; historia kończąca się `assistant` → odrzuca końcowy `assistant`; pusta → pusta.
- [ ] **Step 2: FAIL → implementacja → PASS.**
- [ ] **Step 3: ChatTab**: dymki, strumieniowane odpowiedzi, przycisk Stop (AbortController), podpowiedzi startowe („Brzmi za bardzo buczy — co zmienić?”, „Jak ustawić DS-2 pod grunge?”, „Kolejność pedałów — co dalej dokupić?”); historia tylko w pamięci sesji (nie zapisywana); błędy przez `ERROR_COPY`; przy `chatEnabled=false` zakładka ukryta, pasek ma 4 pozycje.
- [ ] **Step 4: Weryfikacja + Commit** `feat: Claude chat tab with parent toggle`.

**🔶 CHECKPOINT 3 (ojciec):** ton odpowiedzi (dorosły, fachowy), odmowa tematów spoza gitary, wyłączenie czatu w ustawieniach.

---

## ETAP 4 — ćwiczenia

### Task 10: Synteza dźwięku i metronom

**Files:**
- Create: `src/audio/synth.ts`, `src/practice/metronome.ts`, `src/practice/metronome.test.ts`, `src/practice/Metronome.svelte`, `src/practice/PracticeTab.svelte`
- Modify: `src/App.svelte`

**Interfaces:**
- Produces (`synth.ts`): `getAudio(): AudioContext` (współdzielony, tworzony przy geście); `pluck(midi: number, when?: number, durationS = 2): void` (Karplus-Strong); `click(accent: boolean, when: number): void`.
- Produces (`metronome.ts`): `clampBpm(n: number): number` (30–250); `beatTimes(startS: number, bpm: number, beatsPerBar: number, fromBeat: number, untilS: number): { t: number; beat: number; accent: boolean }[]`; `class TapTempo { tap(tMs: number): number | null }` (średnia z ostatnich 4 odstępów, reset po 2000 ms przerwy); `createMetronome(): { start(); stop(); setBpm(n); setMeter(beatsPerBar: 2|3|4|6); onBeat(fn: (beat: number, accent: boolean) => void) }` (planowanie z wyprzedzeniem 100 ms co 25 ms).
- PracticeTab: przełącznik podsekcji Metronom / Akordy / Gra.

- [ ] **Step 1: Testy**: `clampBpm(10)` = 30, `(300)` = 250; `beatTimes(0,120,4,0,2.0)` → t = [0,0.5,1.0,1.5] z akcentem tylko na beat 0 (i 4 w kolejnym takcie); `TapTempo`: tapy co 500 ms → 120; przerwa 2500 ms → reset (null przy pierwszym tapie).
- [ ] **Step 2: FAIL → implementacja → PASS.**
- [ ] **Step 3: UI metronomu**: duża liczba BPM, suwak/±, tap tempo, metrum, pulsujący okrąg/dioda z akcentem na „raz”.
- [ ] **Step 4: Weryfikacja + Commit** `feat: metronome and synth`.

### Task 11: Akordy na gryfie

**Files:**
- Create: `src/practice/chords.ts`, `src/practice/chords.test.ts`, `src/practice/Fretboard.svelte`, `src/practice/Chords.svelte`

**Interfaces:**
- Consumes: `pluck`, `midiToName`, `TUNINGS`.
- Produces: `type Chord = { id: string; name: string; frets: number[]; fingers?: number[]; barre?: number }` (`frets` od struny 6 do 1, −1 = nie grać); `CHORDS: Chord[]`; `chordPitchClasses(c: Chord): Set<number>`; `<Fretboard frets={number[]} highlight?={...} />` — reużywalny w Task 12.
- Zestaw: C, D, E, G, A, Am, Em, Dm, F, B7, E7, A7, D7, Cadd9, power chords E5, A5, D5, G5.

- [ ] **Step 1: Test**: dla każdego akordu `chordPitchClasses` ⊆ klas dźwięków z nazwy (C → {0,4,7}, Am → {9,0,4}, E7 → {4,8,11,2}, E5 → {4,11}) i zawiera prymę; każdy akord ma 6 wartości we `frets` w zakresie −1…12.
- [ ] **Step 2: FAIL → implementacja → PASS.**
- [ ] **Step 3: UI**: siatka akordów, wybrany akord na gryfie (kropki z numerami palców), tap „Zagraj” → arpeggio `pluck` struna po strunie.
- [ ] **Step 4: Weryfikacja + Commit** `feat: chord library on fretboard`.

### Task 12: Gra „Trafiaj nuty”

**Files:**
- Create: `src/practice/noteGame.ts`, `src/practice/noteGame.test.ts`, `src/practice/NoteGame.svelte`

**Interfaces:**
- Consumes: `createMic`, `detectPitch`, `PitchSmoother`, `freqToNote`, `TUNINGS` (standard), `Fretboard`, `load/save`.
- Produces: `type Level = 1 | 2 | 3 | 4`; `type Target = { string: number; fret: number; midi: number }` (`string` 6…1); `createRound(level: Level, rng: () => number, prev?: Target): Target` (poziom 1: puste struny; 2: progi 0–3 na strunach 6–4; 3: progi 0–5 wszystkie struny; 4: progi 0–12; nigdy dwa razy z rzędu ta sama nuta); `judge(target: Target, detectedMidi: number): boolean` (równość MIDI); `type GameState = { score: number; streak: number; best: number }`; `applyResult(s: GameState, hit: boolean): GameState` (+10 × min(1 + floor(streak/5), 4), pudło zeruje serię); rekord w `gitara:v1:game-best`.

- [ ] **Step 1: Testy** (rng z ziarnem): poziom 1 → `fret` zawsze 0; poziom 2 → `string` ∈ {6,5,4}, `fret` ∈ 0–3; `createRound` nie powtarza `prev`; `midi` = MIDI struny w standardzie + `fret`; `judge` true dla równego MIDI, false dla oktawy wyżej; `applyResult`: 5 trafień → wynik 50, szóste trafienie +20; pudło → `streak` 0, `best` zachowany.
- [ ] **Step 2: FAIL → implementacja → PASS.**
- [ ] **Step 3: UI**: cel pokazany jednocześnie jako mini-tabulatura (6 linii, cyfra progu na strunie — tak jak syn czyta taby) i kropka na `Fretboard`; detekcja: nuta stabilna ≥ 200 ms; trafienie → błysk + `burst`, pudło → krótkie drgnięcie; licznik wyniku, serii, rekordu; wybór poziomu; 60-sekundowa runda z odliczaniem.
- [ ] **Step 4: Weryfikacja + Commit** `feat: note-hitting game`.

**🔶 CHECKPOINT 4 (ojciec):** metronom równy (bez „gubienia” uderzeń), akordy brzmią, gra wykrywa nuty na poziomach 1–3.

---

## ETAP 5 — PWA, offline, kopia zapasowa, dopieszczenie

### Task 13: PWA, offline, kopia zapasowa, reduced motion, przegląd wizualny

**Files:**
- Create: `public/manifest.webmanifest`, `public/icons/*` (180, 192, 512 + maskable), `src/sw.ts` lub plugin `vite-plugin-pwa`, `src/settings/backup.ts`, `src/settings/backup.test.ts`
- Modify: `index.html`, `src/settings/Settings.svelte`, style animacji

**Interfaces:**
- Produces (`backup.ts`): `exportBackup(): string` (JSON `{ version: 1, rig, tones }` — **bez klucza API i bez ustawień rodzica** (pole `settings` ze starych kopii ignorowane)); `importBackup(json: string): { ok: true } | { ok: false; reason: string }` (walidacja; nie nadpisuje danych przy błędzie).

- [ ] **Step 1: Testy backup**: eksport nie zawiera `apiKey`; round-trip eksport → import odtwarza sprzęt i brzmienia; import uszkodzonego JSON / złej wersji → `ok:false`, dane bez zmian.
- [ ] **Step 2: FAIL → implementacja → PASS.**
- [ ] **Step 3: PWA**: manifest (`name` „Ametyst Guitar” (`short_name` „Ametyst”), `display: standalone`, ciemne `theme_color`/`background_color`, `start_url` i `scope` = `/ametyst-guitar/`), `apple-touch-icon`, `apple-mobile-web-app-status-bar-style`; service worker cache’ujący zasoby aplikacji (wszystko poza Claude działa offline); Claude offline → `ERROR_COPY.offline`.
- [ ] **Step 4: Ustawienia**: „Eksportuj kopię” (pobranie pliku `.json` / udostępnienie przez Web Share) i „Importuj kopię”.
- [ ] **Step 5: Przegląd wizualny** (skill `frontend-design`): spójność tokenów, typografia, płynność 60 fps przy włączonym stroiku, `prefers-reduced-motion`, safe-area w trybie standalone, docelowe 44 px dla elementów dotykowych.
- [ ] **Step 6: Weryfikacja + Commit** `feat: PWA, offline, backup, motion polish`.

**🔶 CHECKPOINT 5 (ojciec, potem iPhone 16 syna):** dodanie do ekranu głównego, praca w trybie samolotowym (stroik/ćwiczenia), kopia zapasowa, wrażenie ogólne. Następnie przekazanie linku synowi.

---

## ETAP 6 — poprawki po teście ojca (2026-11-28)

Uwagi ojca po porównaniu z GuitarTuną: obecny stroik jest mniej intuicyjny, a odczyty czasem różnią się od GuitarTuny.

**Zasada:** przenosimy *wzorce interakcji*, które ułatwiają strojenie. Nie kopiujemy wyglądu, grafik, kolorów ani nazw GuitarTuny. Wszystko rysujemy po swojemu, w stylu Ametyst (tokeny z `tokens.css`).

### Task 14: Stroik v2 — czytelniejszy układ (Sonnet)

**Files:** Modify `src/tuner/TunerTab.svelte`; Create `src/tuner/trace.ts`, `src/tuner/trace.test.ts`, `src/tuner/Headstock.svelte`, `src/tuner/TraceView.svelte`; usuń `TunerDial.svelte` i `StringRow.svelte`, jeśli nie są już potrzebne.

**Interfaces:**
- `instruction(cents: number | null): { label: "Podkręć" | "Popuść" | "Czysto" | null; tone: "far" | "near" | "ok" | null }`: |c| ≤ 5 → Czysto/ok; c < 0 → Podkręć; c > 0 → Popuść; tone near dla |c| ≤ 15, far powyżej.
- `class TraceBuffer { constructor(windowMs = 3000); push(cents: number | null, tMs: number): void; points(nowMs: number): { ageMs: number; cents: number | null }[] }` (przycina starsze niż okno; `null` to przerwa w linii).
- `displayCents(c: number): string`: liczba całkowita ze znakiem, np. „−6”, „+51”, „0”.

**Układ od góry:** wybór strojenia + przełącznik Auto/Ręcznie (+ Chromatyczny) → **bąbel wskaźnika** pośrodku (liczba centów jako liczba całkowita, obok słowo „Podkręć”/„Popuść”, a przy |c| ≤ 5 znaczek ✓; kolor wg `tone`) → symbole ♭ po lewej i ♯ po prawej krawędzi → **ślad wysokości**: pionowa linia przewijająca się w dół z ostatnich 3 s, x = centy (±50, przycięte), środkowa prowadnica, kolor odcinków wg tonu → plakietka z nazwą nuty (w trybie chromatycznym z oktawą) → **główka gitary** (własna ilustracja SVG, 6 kluczy w rzędzie, styl Ametyst) z podświetlonym kluczem aktywnej struny i delikatnym drganiem jej struny → **kolumna 6 przycisków strun** po lewej (wysokie e na górze, jak w tabulaturze); tap = wybór struny w trybie ręcznym; nastrojona struna dostaje zielony pierścień → przycisk „Od nowa” (pojawia się po pierwszej nastrojonej strunie, czyści znaczniki).

Zostają bez zmian: stany mikrofonu, „Wznów”, wake lock, `burst` przy nastrojeniu, reduced motion (ślad zostaje, bo niesie informację, ale bez drgań i iskier).

- [ ] Testy `trace.test.ts`: `instruction(-6)` → Podkręć/near; `(+51)` → Popuść/far; `(4.9)` → Czysto/ok; `(null)` → null; `displayCents(-6.4)` = „−6”, `(0.3)` = „0”; `TraceBuffer` po 3,5 s zwraca tylko punkty z ostatnich 3 s, a `null` zostaje w `points`.
- [ ] FAIL → implementacja → PASS → układ 390 px (zrzut w Chrome) → commit `feat: tuner v2 layout with pitch trace and headstock`.

### Task 15: Dokładność odczytu względem GuitarTuny (Opus, po Task 9) — skill superpowers:systematic-debugging

Najpierw ustal przyczynę, dopiero potem poprawiaj. Hipotezy do sprawdzenia, każdą na danych:
1. **Atak struny:** przez pierwsze ~100–300 ms po szarpnięciu dźwięk jest wyższy. Jeśli pokazujemy odczyty z ataku, wynik różni się od stroika, który je pomija.
2. **Wygładzanie:** mediana z 5 klatek to ~80 ms przy 60 fps, więc odczyt skacze. Rozważ wygładzanie czasowe ~250 ms (EMA albo mediana po czasie) i zamrożenie odczytu przy wybrzmiewaniu.
3. **Częstotliwość próbkowania:** czy `detectPitch` dostaje rzeczywiste `ctx.sampleRate` (iOS 48 kHz albo 44,1 kHz), a nie stałą.
4. **Strój odniesienia:** A4 = 440 Hz w obu aplikacjach.
5. **Wysokie struny i harmoniczne:** błędy oktawy na B i e oraz rozdzielczość bufora na niskim E.

Dowody zbieraj na realistycznych sygnałach testowych: szarpnięcie z opadającą wysokością w ataku, nieharmoniczność, szum. Jeśli ojciec dostarczy nagrania, użyj ich. Na koniec: przyczyna z dowodem, poprawka z testami regresji, zgodność z wartością odniesienia ±2 centy po ustaleniu się dźwięku.
