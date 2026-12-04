# Miami + Icon 2026 — PWA v0.9.4 build 12 (wydanie testowe)

**Wydanie testowe na głównej gałęzi za zgodą właściciela; test fizycznego telefonu pozostaje otwarty.** Baza: wydanie v0.9.3 build 2, commit `33f44da2d9b99903c83a8411c9a41ae60ca2762f`, GitHub Pages run `47306957388`, artifact `15826288083`.

## Zakres

- SMART TIME: lokalna strefa Miami niezależnie od strefy telefonu; na statku ręcznie potwierdzona aktualna data i godzina Royal (ważność do 12 h w sesji). Dni z mieszanymi strefami (9.12) korzystają z planu, bez sztucznego odliczania. W podglądzie innego dnia nie ma odliczania.
- Ręczny etap podróży; cele czasowe nie są terminami oficjalnymi. All-aboard wpisany ręcznie może wyłącznie przyspieszyć cel powrotu (co najmniej 30 min wcześniej). Nie zastępuje komunikatów Royal.
- GPS tylko na żądanie: współrzędne, dokładność i wiek odczytu. Po 5 min nie używamy odczytu. Brak automatycznego śledzenia, historii i wysyłania. Mapy dostają współrzędne wyłącznie po świadomym kliknięciu. Brak routingu/ETA i automatycznego rozpoznawania fazy.
- TRIP STATE: 90 odwracalnych znaczników wykonania, klucze według daty i treści punktu; lokalny zapis. Brak zapisu => tryb sesyjny. Nie ma automatycznego potwierdzenia czynności z czasu lub GPS.
- NEXT ACTION: najpierw bliski/miniony cel czasowy; w pozostałych sytuacjach pierwsza nieoznaczona pozycja (nie dowód aktualnego etapu). Plan B przy bliskim terminie ogranicza czas na atrakcje i nadal respektuje rzeczywisty etap.
- Opcjonalny adres prywatny zapisuje się lokalnie po wpisaniu przez użytkownika, bez preinstalowanych prywatnych danych; nie jest to sejf szyfrowany. Google Maps otwiera się tylko po kliknięciu.
- OFFLINE: 11 zasobów wydania, SHA-256 przed instalacją lub naprawą, cache-first w obrębie wersji, kontrola aktywnego workera i kompletu zasobów, ręczna naprawa online. Linki zewnętrzne i dane LIVE nie są cache'owane przez ten moduł.

## Zgodność i status

`trip-data.js` pozostaje identyczny bajtowo z v0.9.3 build 2 (Git blob `ec4f73c371f6a3f03c0ac387348d9c4ab2c4a939`). Nie zmieniono harmonogramu ani istniejących reguł `buildReplan`. Jedynym źródłem treści planu pozostaje dotychczasowy dokument kanoniczny. Word i HTML nie wymagają zmiany harmonogramu, lecz dokumentacja wszystkich wersji musi zostać sprawdzona przy publikacji. Usunięto z kandydata dosłowne prywatne identyfikatory z dawnego skryptu QA; historia repozytorium nie została przepisana.

## Testy i uruchomienie

W katalogu aplikacji: `python scripts/qa.py`, `node scripts/test-execution.mjs`, `node scripts/test-sw.mjs`, `node scripts/test-ui-sim.mjs` (Node 22+). Testy logiki i symulacje nie są testami fizycznego telefonu. `scripts/test-browser.py` zawiera test w Chromium (Playwright). Lokalny adres HTTP został zablokowany administracyjnie w środowisku testowym; test prawdziwego SW/Chromium i telefonu nieukończony. Nie obchodzić zabezpieczeń. Do testu PWA potrzebne jest uprawnione środowisko HTTPS lub lokalny localhost obsługujący service workery. Samo otwarcie pliku HTML z ZIP nie instaluje PWA.

Bramka przed promocją: test online/instalacja, tryb samolotowy/reload, przejście z v0.9.3, zapis/odczyt postępu, zgoda/odmowa GPS i ręczny czas statku na Androidzie. Przy problemach użyć prywatnego HTML; powrót do v0.9.3 wymaga kontrolowanego przywrócenia. Nie uznawać wydania za stabilne bez testu telefonu. Żadnych rezerwacji, płatności, kont użytkowników ani płatnych API.
