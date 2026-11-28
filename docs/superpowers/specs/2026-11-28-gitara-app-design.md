# Ametyst Guitar — dokument projektowy

Data: 2026-11-28
Status: zaakceptowany (2026-11-28)

## 1. Po co i dla kogo

**Nazwa aplikacji: Ametyst Guitar** (decyzja ojca, 2026-11-28). Wszędzie, gdzie widać nazwę: tytuł strony, nagłówek, ekran główny iPhone’a (`apple-mobile-web-app-title` „Ametyst”), manifest. Akcent kolorystyczny motywu: ametystowy fiolet (diody, podświetlenia, wskaźnik nastrojenia nadal zielony).

Strona webowa „pod iPhone'a” dla 12-letniego gitarzysty-samouka (gra ok. 3 lata, głównie na elektryku, uczy się ze słuchu i z tabulatur). Łączy:

- **stroik i narzędzia do ćwiczeń** w stylu GuitarTuna,
- **dobór brzmienia do posiadanego sprzętu** w stylu ToneAdapt / ToneMatcher: wpisuję utwór → dostaję ustawienia gałek dla MOJEGO wzmacniacza i pedałów + procent, w jakim mój sprzęt i te ustawienia oddają brzmienie oryginału,
- **Claude jako pomocnika** przy ustawianiu brzmienia.

Strona ma być efektowna wizualnie (animacje, wizualizacje) — ma cieszyć dziecko i zachęcać do grania. Wygląd i teksty „dorosłe”, nie dziecięce (syn jest dojrzały jak na swój wiek). Publikowana na GitHub Pages ojca; syn dostaje tylko link.

Sukces = syn sam z siebie używa strony do strojenia i do ustawiania brzmienia ulubionych utworów, a ustawienia faktycznie dają się przekręcić na jego sprzęcie.

## 2. Cele

1. Działający stroik przez mikrofon iPhone'a (Safari / strona dodana do ekranu głównego).
2. Dobór brzmienia przez Claude do sprzętu z zakładki „Mój sprzęt”, pokazany jako animowane, narysowane urządzenia z gałkami ustawionymi na właściwe pozycje.
3. Wynik „dokładności” w % względem oryginału — oszacowanie, jak blisko posiadany sprzęt + podane ustawienia oddają brzmienie z nagrania, z uzasadnieniem i podpowiedzią, jaki sprzęt podniósłby wynik.
4. Czat z Claude, który zna sprzęt syna.
5. Narzędzia do ćwiczeń: metronom, biblioteka akordów, mini-gra „trafiaj nuty”.
6. Efektowny, spójny wygląd „sceniczny”, płynne animacje na iPhonie.

## 3. Nie-cele

- Wersja desktopowa / tabletowa (na szerokim ekranie wystarczy wyśrodkowana kolumna o szerokości telefonu).
- **Generowanie tabulatur utworów przez Claude** — modele często podają błędne taby, samouk nauczyłby się złych chwytów. Claude dobiera brzmienie i doradza; taby syn bierze ze sprawdzonych źródeł.
- **Porównywanie nagrania gry z oryginałem przez mikrofon** (rozważone i odrzucone przez ojca). „Dokładność” = ocena dopasowania sprzętu i ustawień, nie pomiar audio.
- Konta, logowanie, backend, baza danych, synchronizacja między urządzeniami.
- Logowanie subskrypcją claude.ai (niedozwolone przez Anthropic dla aplikacji zewnętrznych).
- Lekcje / kursy gry, biblioteka piosenek z tabami.

## 4. Anty-cele (porażka, nawet jeśli „działa”)

- Klucz API w kodzie źródłowym lub w repozytorium.
- Strona, która przy braku klucza / internetu / zgody na mikrofon wygląda na zepsutą.
- Ustawienia odnoszące się do gałek, których sprzęt syna nie ma.
- Animacje, które przycinają się na iPhonie albo przeszkadzają w strojeniu.
- Treści nieodpowiednie dla 12-latka, czat odpływający od tematu gitary.
- Niekontrolowane koszty API.

## 5. Ograniczenia

- **Hosting:** GitHub Pages (statyczne pliki, HTTPS). Repozytorium na koncie GitHub ojca (`gh` zalogowane jako `unit084`). Publiczne repo (darmowe Pages).
- **Budżet API:** twardo **5 USD miesięcznie** (limit w osobnym workspace w konsoli Anthropic).
- **Urządzenia docelowe:** iPhone 16 syna i iPhone 14 Pro Max ojca (urządzenie testowe), oba iOS 27.2.x. Celujemy w aktualne Safari (iOS 26+); bez obejść dla starszych wersji. Wydajność: oba telefony z ProMotion/nowym GPU — animacje mogą być bogate, ale stroik i gra mają pierwszeństwo (animacje nie mogą zakłócać analizy dźwięku).
- **Urządzenie:** iPhone, Safari, także tryb „Dodaj do ekranu głównego” (standalone). Szerokość 375–430 px, safe-area (notch, home indicator). Mikrofon przez `getUserMedia` wymaga HTTPS i gestu użytkownika (AudioContext uruchamiany kliknięciem).
- **Claude:** wywołania bezpośrednio z przeglądarki kluczem API ojca, wpisanym raz w ustawieniach na telefonie syna i zapisanym tylko w `localStorage` tego urządzenia. Oficjalny SDK `@anthropic-ai/sdk` z `dangerouslyAllowBrowser: true` (SDK ustawia nagłówek `anthropic-dangerous-direct-browser-access`). Ojciec ustawia w konsoli Anthropic twardy miesięczny limit wydatków (np. 5 USD).
- **Język interfejsu:** polski. Odpowiedzi Claude po polsku.
- **Prywatność:** brak analityki, brak zewnętrznych usług poza API Anthropic. Wszystkie dane (sprzęt, zapisane brzmienia, klucz) tylko w telefonie.

## 6. Rozważone podejścia (połączenie z Claude)

| Podejście | Za | Przeciw | Decyzja |
|---|---|---|---|
| A. Artifact na claude.ai (zużywa plan ojca) | brak osobnego rachunku | syn musiałby być zalogowany na konto ojca → pełny wgląd w historię rozmów; niepewny mikrofon w artifakcie na iPhonie | odrzucone przez ojca (prywatność) |
| B. GitHub Pages + klucz API wpisany w telefonie | sam link, brak logowania, pewny mikrofon, brak dostępu do konta ojca | osobny, mały rachunek API (z twardym limitem); klucz leży w telefonie | **wybrane** |
| C. Pośrednik (Cloudflare Worker) z ukrytym kluczem | klucz poza telefonem | dodatkowe konto i infrastruktura | odrzucone (ojciec wybrał prostszą drogę) |
| D. Bez Claude na żywo (gotowa baza brzmień) | zero kosztów | brak czatu i dowolnych utworów | odrzucone |
| Subskrypcja Pro/Max przez OAuth | — | zabronione w warunkach Anthropic, blokowane technicznie | niemożliwe |

## 7. Co zostało ustalone (z rozmowy)

### 7.1 Sprzęt syna (domyślny w „Mój sprzęt”)

- Gitara elektryczna (model do uzupełnienia przez syna; wybór przetworników ma znaczenie dla porad).
- Wzmacniacz **Harley Benton HB-20R** (20 W, tranzystorowy, z pogłosem).
- Pedały: **Boss DS-2 Turbo Distortion** → **Boss CH-1 Super Chorus** → wzmacniacz.
- Łańcuch efektów będzie rozbudowywany — musi dać się dodawać, usuwać i przestawiać urządzenia.

### 7.2 Zakładki (dolny pasek, jak w aplikacji iOS)

1. **Stroik**
   - Tryby: standard E, Drop D, kilka popularnych alternatywnych (np. Eb standard, D standard, Open G), chromatyczny.
   - Duża animowana tarcza / igła, odchyłka w centach, nazwa nuty, podświetlenie strun; po trafieniu: zielony błysk + iskry/cząsteczki.
   - Tryb automatyczny (wykrywa strunę) i ręczny (wybór struny).
2. **Brzmienie** (rdzeń funkcji ToneAdapt/ToneMatcher)
   - Pole: utwór / artysta, opcjonalnie część utworu (riff, zwrotka, solo, intro).
   - Wynik: łańcuch sygnału gitara → pedały → wzmacniacz narysowany jako animowane urządzenia; gałki obracają się na wyliczone pozycje; animowany „sygnał” płynie kablem.
   - Wybór przetwornika / pozycji przełącznika, głośność gitary, krótkie uzasadnienie, wskazówki gry.
   - **Dokładność %** (patrz 7.3).
   - Doprecyzowanie: „więcej przesteru”, „brzmi za ciemno” → poprawione ustawienia.
   - „Moje brzmienia”: zapisywanie, lista, usuwanie.
3. **Ćwicz**
   - Metronom: tempo, tap tempo, metrum, pulsująca animacja, akcent na „raz”.
   - Akordy: biblioteka podstawowych akordów na interaktywnym gryfie (diagram + odtworzenie dźwięku).
   - Mini-gra „trafiaj nuty”: na gryfie / w zapisie tabulaturowym pojawia się nuta (struna + próg — tak jak syn się uczy), syn ją gra, mikrofon sprawdza; punkty, seria, poziomy trudności.
4. **Mój sprzęt**
   - Gitara, wzmacniacz, pedały; wybór z wbudowanej listy lub wpisanie ręczne; zmiana kolejności przeciąganiem; włącz/wyłącz w łańcuchu.
5. **Claude**
   - Czat-pomocnik znający sprzęt syna i ostatnio dobrane brzmienie, np. „buczy, co zmienić?”.

Ustawienia (ikona, np. w nagłówku): klucz API, instrukcja dla rodzica, kopia zapasowa danych.

### 7.3 Dokładność względem oryginału

- Wynik 0–100% przy każdym brzmieniu: na ile posiadany sprzęt + podane ustawienia oddają brzmienie z nagrania.
- Rozbicie na składowe (np. wzmacniacz, przester, efekty, gitara/przetworniki) z krótkim wyjaśnieniem różnic (np. „oryginał: lampowy Marshall, HB-20R jest tranzystorowy”).
- Podpowiedź „co podniosłoby wynik” (np. „z pedałem typu fuzz: ~90%”) — wspiera rozbudowę łańcucha.
- To szacunek Claude'a, nie pomiar — interfejs ma to uczciwie komunikować (np. „szacunek”).

## 8. Decyzje orkiestratora (do weryfikacji przez ojca)

- **Model:** `claude-sonnet-5-5` dla brzmień i czatu — przy budżecie 5 USD/mies. daje ok. 2× więcej zapytań niż Opus. Szacunek: brzmienie ~2 centy, wiadomość w czacie ~1 cent → ok. 250 brzmień albo ~500 wiadomości miesięcznie. `effort`: `low` dla czatu, `medium` dla brzmień. Model to jedna stała w kodzie (łatwa zmiana na `claude-opus-5-5`). Prompt systemowy + definicje sprzętu cache'owane (prompt caching), historia czatu przycinana do kilku ostatnich wymian.
- **Kontrola kosztów w aplikacji:** lokalny licznik zużycia (z `usage` w odpowiedziach, przeliczany na USD) z paskiem „wykorzystano X z 5 USD w tym miesiącu”; przy błędzie limitu z API przyjazny ekran „limit na ten miesiąc wykorzystany — wróć 1-go” zamiast błędu; reszta strony działa dalej.
- **Osobny workspace w konsoli Anthropic** z własnym kluczem i limitem 5 USD — instrukcja krok po kroku dla ojca w ustawieniach strony i w README.
- **Ton (decyzja ojca):** syn jest dojrzały i ma dużą wiedzę — Claude pisze jak do ok. 20-letniego muzyka: rzeczowo, po koleżeńsku, z fachowym słownictwem (gain staging, mid scoop, voicing itp.), bez infantylizowania, bez emotek-zabawek i bez „tłumaczenia jak dziecku”. Dotyczy czatu, uzasadnień brzmień i wszystkich tekstów interfejsu.
- **Bezpieczeństwo czatu (użytkownik ma 12 lat):** mimo dorosłego tonu treści pozostają bezpieczne; prompt systemowy ogranicza tematy do gitary/muzyki/sprzętu, odmowa tematów spoza zakresu; krótka historia, nie przechowywana na stałe; w ustawieniach przełącznik rodzica „wyłącz czat” (brzmienia działają niezależnie). Przełącznik bez PIN-u — syn może go zmieniać (decyzja ojca, 2026-11-28).
- **Etapy z testem na iPhonie:** po każdym etapie wdrożenie na GitHub Pages i test ojca na iPhonie 14 Pro Max: (1) szkielet + stroik, (2) Mój sprzęt + Brzmienie + dokładność, (3) czat, (4) Ćwicz (metronom, akordy, gra), (5) dopieszczenie animacji, PWA, offline.
- **Ustrukturyzowana odpowiedź:** brzmienie zwracane jako JSON zgodny ze schematem (`output_config.format`), walidowany po stronie strony; ustawienia tylko dla kontrolek istniejących w definicji urządzenia.
- **Definicje urządzeń:** wbudowany katalog z listą kontrolek (typ: gałka 0–10 / przełącznik / pozycje) dla sprzętu syna i kilkunastu popularnych pedałów i wzmacniaczy. Dla sprzętu wpisanego ręcznie Claude raz zwraca listę kontrolek (JSON), zapisaną lokalnie, z oznaczeniem „niezweryfikowane”.
- **Bez wyszukiwania w sieci** w MVP (koszt, czas). Ewentualnie później jako opcja „dokładniej”.
- **Czat:** strumieniowanie odpowiedzi, kontekst: sprzęt + ostatnie brzmienie, ograniczona historia lokalna. Prompt systemowy: ton jak do ok. 20-letniego muzyka (patrz niżej), tylko tematy gitarowe/muzyczne, po polsku, bez tabulatur utworów.
- **Stack:** Vite + TypeScript, lekki framework UI wedle uznania wykonawcy (np. Svelte/Preact) lub bez; animacje SVG/CSS + Canvas (stroik, cząsteczki); bez ciężkich bibliotek 3D.
- **Detekcja wysokości dźwięku:** własna implementacja (YIN/McLeod na Web Audio), bez zewnętrznych usług; testy na syntetycznych sygnałach.
- **Dźwięk akordów/metronomu:** synteza w Web Audio (np. Karplus-Strong), bez plików audio.
- **PWA:** manifest + ikona, tryb standalone, działanie offline dla wszystkiego poza Claude.
- **Wdrożenie:** GitHub Actions → GitHub Pages przy każdym pushu na `main`.
- **Wygląd:** ciemny „sceniczny” motyw, akcenty neonowe/podświetlenie jak lampki wzmacniacza; szanuje `prefers-reduced-motion`.
- **Kopia zapasowa:** eksport/import sprzętu i brzmień do pliku JSON.

## 9. Pozostawione wykonawcy

- Dokładna lista kontrolek HB-20R, DS-2, CH-1 — **zweryfikować z instrukcjami producentów** (nie zgadywać).
- Wybór frameworka UI, struktura kodu, biblioteka do animacji (jeśli jakakolwiek).
- Konkretny projekt graficzny w ramach kierunku z pkt 8.
- Treść promptów i schematów JSON.
- Zestaw akordów i poziomy gry.
- Obsługa stanów brzegowych: brak klucza, błędny klucz, przekroczony limit, brak internetu, odmowa mikrofonu, cisza/szum przy strojeniu.

## 10. Sposób realizacji

Budowę prowadzi sesja Claude Code (przez aplikację Orca); orkiestrator przygotowuje plan implementacji, zleca zadania, weryfikuje wyniki. Ojciec testuje na swoim iPhonie 14 Pro Max po każdym etapie (pkt 8), na końcu na iPhonie 16 syna.
