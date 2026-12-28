# Tichá čitáreň

> *„Nadýchni sa. Chvíľu zostaň.“*

**Tichá čitáreň** je osobná večerná 3D knižnica a bezpečný domov pre tvoju zbierku kníh, poznámok a myšlienok. Aplikácia beží **plne lokálne na Windows** na adrese **`http://localhost:3000`**, je **100 % zadarmo**, bez skúšobných verzií, platených účtov a kreditov. Po úvodnej príprave knižníc funguje **úplne bez internetu**.

---

## 1. Rýchle spustenie na Windows

### Dvojklikom (najjednoduchší spôsob)
1. Uisti sa, že máš nainštalovaný bezplatný **Node.js LTS** (stiahneš ho zo stránky [nodejs.org](https://nodejs.org)).
2. Dvakrát klikni na súbor **`start.bat`** v hlavnom priečinku aplikácie:
   - Skript automaticky overí prítomnosť `node` a `npm` (ak chýbajú, zrozumiteľne po slovensky vysvetlí, ako ich stiahnuť, a okno sa nezavrie).
   - Pri prvom spustení automaticky stiahne potrebné knižnice (`npm install`).
   - Nastaví bezpečné lokálne rozhranie `HOST=127.0.0.1` a port `3000`.
   - Spustí aplikáciu a automaticky otvorí prehliadač na adrese [http://localhost:3000](http://localhost:3000).
   - Pri prípadnej chybe okno zostane otvorené s vysvetlením príčiny.

### Ručné spustenie cez terminál (PowerShell / Command Prompt)
```powershell
npm install
npm run dev
```
Server počúva striktne lokálne na `127.0.0.1:3000`.

---

## 2. Kde a ako sa ukladajú tvoje údaje

Všetky knihy, police, zápisky a obálky sa ukladajú **výhradne lokálne do databázy IndexedDB tvojho prehliadača**, ktorá je bezpečnostne viazaná na lokálny pôvod `http://localhost:3000`.
- **Názov databázy:** `TichaCitarenDB` (schéma verzie 3).
- **Trvácnosť:** Údaje zostávajú v prehliadači natrvalo aj po reštarte počítača alebo zatvorení prehliadača.
- **Súkromie:** Zbierka zostáva v tvojom prehliadači. Von sa niečo pošle iba vtedy, keď to sám spustíš: „Pomoc s údajmi“ pošle názov knihy verejnému katalógu Open Library a po vložení API kľúča pošlú AI funkcie potrebný text zvolenému poskytovateľovi (aj úryvky poznámok pri hľadaní podľa významu a pri otázke na knižnicu).
- **Odolnosť proti poškodeniu:** Pri každom uložení sa vytvára atómový snapshot v `localStorage` ako okamžitá záloha.

---

## 3. Záloha, export a prenos zbierky

V okne **Prenos a police** (klávesová skratka **`T`** alebo ikona v tichom ovládaní) máš plnú kontrolu nad svojou zbierkou:
- **Export do ZIP balíka (`.zip`):**
  - Obsahuje kompletný strojovo čitateľný súbor `zaloha.json`.
  - Obsahuje samostatné Markdown súbory pre každú knihu v priečinku `knihy/` s čitateľnou typografiou, kapitolami a poznámkami (ideálne na archiváciu alebo čítanie v programe Obsidian / Notepade).
  - Obsahuje všetky vlastné či vygenerované obrázky obálok v priečinku `obalky/`.
- **Jednorazový JSON export (`.json`):** Rýchly prenos pre okamžitú zálohu.
- **Import zálohy:**
  - Podporuje spätné nahratie balíkov `.zip` aj `.json`.
  - Možnosť **Zlúčiť so súčasnou zbierkou** (ponechá existujúce knihy a pridá nové) alebo **Nahradiť celú knižnicu** (obnoví presný stav zo zálohy).
  - Po importe sa automaticky prepočíta index sémantického vyhľadávania a usporiadanie políc.

---

## 4. Čo všetko funguje bez kľúčov a bez internetu (100 % offline)

Aplikácia je navrhnutá s princípom **Offline-First**. Ani po odpojení sieťového kábla či vypnutí Wi-Fi nestratíš žiadnu z kľúčových funkcií:
- **Kompletná 3D miestnosť a atmosféra:** Procedurálne shadery ohňa v krbe, sviečok, večerného dažďa na skle, nočnej oblohy, teplej stojacej lampy a čajovej pary.
- **Procedurálny ambientný zvuk:** Syntetizér dažďa a praskania dreva generovaný čisto cez Web Audio API (žiadne sťahovanie MP3).
- **Manipulácia s knihami:** Vyťahovanie, otváranie knihy, listovanie strán, prekladanie kníh na iné police klávesom `P` alebo myšou.
- **Pokojný režim čítania (`C`):** Čistá, veľká, posúvateľná strana s knižnou typografiou a možnosťou okamžite pridať rýchlu poznámku.
- **Trojitý vyhľadávací systém:**
  1. *Presné hľadanie:* Ignoruje diakritiku, malé/veľké písmená a toleruje drobné preklepy.
  2. *V texte a poznámkach:* Vyhľadáva vo vnútri kapitol a zápiskov s podporou skracovania slovenských koncoviek a 4-písmenných koreňov slov (napr. dopyt *„zenevske jazero“* nájde poznámku s textom *„Ženevskom jazere“*).
  3. *Podľa významu:* Používa lokálnu databázu slovenských koreňov slov a tematických synonymických skupín (láska, príroda, sloboda, smútok, filozofia, cesta atď.).
- **Lokálny asistent (Opýtaj sa knižnice):** Zostaví odpoveď a presné citácie z tvojich kníh a poznámok lokálne, aj bez pripojenia k jazykovému modelu.
- **Lokálne generovanie obálok:** Ak nemáš pripojený AI model, systém vygeneruje elegantnú procedurálnu koženú obálku s ornamentálnym zlatým emblémom a typografiou priamo na plátno.

---

## 5. Voliteľná AI pomoc a nastavenie `.env`

Aplikácia **nikdy nevyžaduje API kľúč** a nikdy nič negeneruje sama na pozadí bez tvojho vedomia.
Ak však chceš využiť pomoc jazykových modelov (na navrhnutie osnovy kapitol, doplnenie bibliografie, učesanie poznámky alebo fotorealistickú obálku), môžeš si pripojiť ľubovoľného poskytovateľa:

1. Skopíruj vzorový súbor `.env.example` do súboru s názvom `.env`:
   ```powershell
   copy .env.example .env
   ```
2. Nastav premennú `AI_PROVIDER` na jedného z podporovaných poskytovateľov:

| Poskytovateľ (`AI_PROVIDER`) | Nastavenie v `.env` | Kde získať kľúč / podmienky |
| --- | --- | --- |
| **`openai`** (predvolené) | `AI_PROVIDER=openai`<br>`OPENAI_API_KEY=tvoj_kluc`<br>`AI_MODEL=gpt-4o-mini` | Vlastný účet OpenAI |
| **`ollama`** (lokálna AI) | `AI_PROVIDER=ollama`<br>`OLLAMA_BASE_URL=http://127.0.0.1:11434`<br>`AI_MODEL=llama3.2` | **100 % zadarmo a offline**, beží priamo na tvojom počítači cez bezplatnú [Ollamu](https://ollama.com) |
| **`google-genai`** | `AI_PROVIDER=google-genai`<br>`GOOGLE_API_KEY=tvoj_kluc`<br>`AI_MODEL=gemini-2.5-flash` | Bezplatný / vlastný kľúč z Google AI Studio |
| **bez kľúča** | Kľúč nechaj prázdny | Aplikácia použije lokálne náhrady a verejný katalóg Open Library |
| **`anthropic`** | `AI_PROVIDER=anthropic`<br>`ANTHROPIC_API_KEY=tvoj_kluc`<br>`AI_MODEL=claude-3-5-haiku-latest` | Vlastný účet Anthropic |

### Zásada ľudského potvrdenia
Každá funkcia využívajúca AI (označená jemnou ikonou pierka) najprv zobrazí **návrh na schválenie**. Údaje sa do knihy zapíšu až vtedy, keď výslovne klikneš na tlačidlo **„Prijať návrh“**.

---

## 6. Kompletný zoznam klávesových skratiek

| Kláves | Akcia |
| --- | --- |
| **`1`** | **Pohľad 1: Čitáreň** — široký filmový záber na celú miestnosť, knižnice, krb, okno a lampu |
| **`2`** | **Pohľad 2: Kozub** — detail praskajúceho ohňa a kamennej rímsy so starožitnými hodinami |
| **`3`** | **Pohľad 3: Knižnica** — kolmý pohľad zblízka na police pripravený na výber kníh |
| **`4`** | **Pohľad 4: Stolík** — zátišie s rozčítanými knihami v koženej väzbe a šálkou čaju |
| **`5`** | **Pohľad 5: Okno** — pohľad na nočný dážď a kvapky stekajúce po skle |
| **`N`** | **Pridať knihu** — otvorí čistý formulár na zaradenie nového zväzku (stačí zadať iba názov) |
| **`/`** alebo **`Ctrl + K`** | **Kartotéka a hľadanie** — vyhľadávanie v knihách, kapitolách, poznámkach a otázky zbierke |
| **`C`** | **Pokojné čítanie** — veľká, ostrá strana s knižnou typografiou nad stlmenou izbou |
| **`P`** | **Presunúť knihu** — zapne interaktívny režim premiestnenia vytiahnutej knihy na inú policu |
| **`S`** | **Zoradiť police** — zoradenie kníh podľa autora, názvu, roku vzniku, žánru, farby či výšky |
| **`T`** | **Prenos a police** — správa záloh (`.zip` / `.json`), import a prístavba knižníc 3 a 4 |
| **`M`** | **Stíšiť / zapnúť zvuk** — prepína jemný zvuk ohňa v krbe a dažďa |
| **`Space`** (Medzerník) | **Otvoriť / zatvoriť knihu** — roztvorí vytiahnutú knihu priamo na 1. strane |
| **`←` / `→`** (Šípky vľavo/vpravo) | Výber susednej knihy na polici; pri otvorenej knihe listovanie medzi stranami |
| **`↑` / `↓`** (Šípky hore/dole) | Presun na policu vyššie alebo nižšie |
| **`Esc`** | Vrátenie knihy späť do police alebo zatvorenie otvoreného dialógového okna |

---

## 7. Príkazy pre vývojárov a testovanie

Projekt má integrovaný kompletný balík testov a overovacích nástrojov:
```powershell
# Spustenie sady unit testov (dátový model, algoritmy políc, indexovanie, vyhľadávanie, server)
npm test

# Kontrola typov a lintovanie cez TypeScript
npm run lint

# Zostavenie produkčného balíka aplikácie (Vite build)
npm run build
```

---

## 8. Štruktúra projektu

```
ticha-citaren/
├── start.bat                     # Štartovací skript pre Windows (jeden krok)
├── server.ts                     # Lokálny Express server (127.0.0.1) a bezpečné endpointy
├── index.html                    # Vstupný bod webovej aplikácie
├── package.json                  # Konfigurácia projektu, skripty a zoznam závislostí
├── .env.example                  # Vzorové nastavenie voliteľných jazykových modelov
├── ZDROJE_A_LICENCIE.md          # Zoznam všetkých npm balíkov s overenými licenciami
├── docs/
│   ├── book-schema.json          # Formálna JSON schéma záznamu knihy (v3)
│   ├── chunk-schema.json         # Schéma indexovaných úryvkov pre hľadanie
│   └── BUDUCNOST.md              # Plán rozvoja (VR/WebXR, ďalšie izby, lokálne embeddingy)
├── public/
│   └── assets/
│       ├── baked/                # Vopred vypočítané nepriame svetlo (sondy a odrazy)
│       └── polyhaven/            # Lokálne uložené CC0 modely a textúry
└── src/
    ├── main.tsx                  # Štart React aplikácie
    ├── App.tsx                   # Hlavný komponent prepájajúci scénu a tiché ovládanie
    ├── index.css                 # Globálne štýly Tailwind CSS
    ├── components/               # Modálne okná tichého rozhrania
    │   ├── BookFormModal.tsx     # Pridanie a úprava zväzku (akordeóny, obálka, história)
    │   ├── LibraryCatalogModal.tsx # Kartotéka, 3 režimy hľadania a otázky s citáciami
    │   ├── CalmReaderModal.tsx   # Pokojný režim čítania (veľká strana s rýchlou poznámkou)
    │   ├── ShelfSortModal.tsx    # Triedenie kníh na policiach
    │   └── TransferAndShelvesModal.tsx # Export/import ZIP a prístavba knižníc 3 a 4
    └── library/                  # Jadro aplikácie a 3D logika
        ├── bookModel.ts          # Typy, palety väzieb a generátor východiskovej zbierky
        ├── bookOperations.ts     # Operácie nad zbierkou (pridanie, úprava, mazanie, triedenie)
        ├── bookPages.ts          # Zdieľaný model strán pre 3D knihu a Pokojné čítanie
        ├── bookTextures.ts       # Kreslenie strán, obálok a chrbátov vo vysokom rozlíšení
        ├── searchEngine.ts       # Trojitý vyhľadávací motor so slovenským stemmerom
        ├── chunkIndex.ts         # Inkrementálny FNV-1a index pre sémantické hľadanie
        ├── dateParser.ts         # Flexibilný analyzátor historických a čitateľských dátumov
        ├── exportZip.ts          # Tvorba a validácia ZIP archívu (Markdown + JSON + obálky)
        ├── libraryStorage.ts     # Klient lokálneho úložiska IndexedDB a migrácie
        ├── LibraryScene.ts       # Three.js scéna, kamera, tiene, post-processing a interakcie
        ├── geometryBuilders.ts   # Tvorba nábytku, knižníc, kníh a vyhradených svetiel
        ├── shaders.ts            # GLSL shadery pre oheň, sviečky, okno s dažďom a lampu
        └── audio.ts              # Procedurálny Web Audio syntetizér dažďa a kozubu
```
