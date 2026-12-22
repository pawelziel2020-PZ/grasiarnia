# grASIArnia

Prosty katalog rekwizytów fotograficznych przechowywanych w kartonach. Działa w przeglądarce telefonu i komputera, także bez internetu.

- **Szukaj** po nazwie, kolorze i okazji (bez polskich liter i z literówkami też)
- **Kartony** z kodami QR, etykiety i listy zawartości w PDF, lista rzeczy na sesję w PDF
- **Skanuj** kod kartonu albo sam rekwizyt
- **Sesje**: lista rzeczy do zabrania, odhaczanie, powtórzenie za rok, odłożenie wszystkiego naraz, do 12 zdjęć z sesji na pamiątkę (bez wysyłania ich do rozpoznawania)
- Dodawanie zdjęć z aparatu i z galerii z podpowiedzią nazwy

## Budowa

Strona nie wymaga budowania. `index.html` i moduły w `js/` są tym, co działa na serwerze.

| Plik | Zadanie |
|---|---|
| `js/app.js` | ekrany i działania |
| `js/store.js` | dane na urządzeniu i wysyłanie w tle |
| `js/ai.js` | podpowiedzi i rozpoznawanie rekwizytu |
| `js/pdf.js`, `js/backup.js`, `js/zip.js` | PDF-y, kopia i jej wczytanie |
| `supabase/` | tabele, reguły dostępu i funkcja rozpoznawania |
| `tests/` | testy w Chrome na udawanej bazie |

Klucz w `js/config.js` jest publiczny z założenia. Dane chronią reguły dostępu w bazie. Klucz Gemini jest wyłącznie w sekretach Supabase (`GEMINI_API_KEY`).

## Wydanie nowej wersji

1. Zmień numer w `js/config.js` **i** `sw.js` (muszą być takie same).
2. Uruchom testy: `npm install`, a potem `npm test` (potrzebny Chrome i ffmpeg).
3. Wyślij zmiany do gałęzi `main`. GitHub Pages opublikuje je sam.
