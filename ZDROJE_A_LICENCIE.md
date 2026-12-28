# Zdroje, nástroje a licencie

Aplikácia **Tichá čitáreň** je vytvorená s dôrazom na **100 % bezplatnú, etickú a legálnu prevádzku**. Všetky použité knižnice, nástroje, textúry, modely aj dátové zdroje sú voľne použiteľné bez skúšobných verzií, platených účtov a kreditov.

---

## 1. Všetky npm balíky z `package.json` s overenými licenciami

Licencie všetkých balíkov boli overené priamo v ich definičných súboroch `node_modules/*/package.json`:

### Runtime závislosti (`dependencies`)

| Balík | Verzia | Overená licencia | Účel v aplikácii |
| --- | --- | --- | --- |
| **`@langchain/anthropic`** | `^1.6.12` | **MIT** | Voliteľný adaptér pre modely Anthropic Claude |
| **`@langchain/core`** | `^1.5.7` | **MIT** | Základné rozhrania a štruktúrované správy LangChain |
| **`@langchain/google-genai`** | `^2.3.12` | **MIT** | Voliteľný adaptér pre modely Google Gemini |
| **`@langchain/ollama`** | `^1.3.2` | **MIT** | Adaptér pre 100 % lokálnu Ollamu bez internetu |
| **`@langchain/openai`** | `^1.9.1` | **MIT** | Voliteľný adaptér pre modely OpenAI |
| **`@tailwindcss/vite`** | `^4.3.3` | **MIT** | Integrácia Tailwind CSS v4 do Vite prostredia |
| **`@types/three`** | `^0.188.0` | **MIT** | TypeScript typové definície pre knižnicu Three.js |
| **`@vitejs/plugin-react`** | `^6.1.1` | **MIT** | Oficiálny React plugin pre Vite (Babel/Fast Refresh) |
| **`dotenv`** | `^17.2.3` | **BSD-2-Clause** | Bezpečné načítanie lokálnych premenných z `.env` na serveri |
| **`express`** | `^4.21.2` | **MIT** | Lokálny HTTP server počúvajúci striktne na `127.0.0.1:3000` |
| **`jszip`** | `^3.10.1` | **MIT / GPL-3.0-or-later** | Vytváranie a čítanie archívov `.zip` pri zálohe a prenose |
| **`langchain`** | `^1.6.14` | **MIT** | Zjednocujúce prostredie pre voliteľné jazykové modely |
| **`lucide-react`** | `^0.546.0` | **ISC** | Vektorové ikony tichého používateľského rozhrania |
| **`react`** | `^19.0.1` | **MIT** | Deklaratívna UI knižnica pre správu stavu a modálnych okien |
| **`react-dom`** | `^19.0.1` | **MIT** | Vykresľovanie React komponentov do DOM stromu prehliadača |
| **`three`** | `^0.188.0` | **MIT** | 3D WebGL2 grafické jadro, tiene, materiály a post-processing |
| **`vite`** | `^8.3.0` | **MIT** | Lokálny zostavovací nástroj a vývojový server |
| **`zod`** | `^4.6.7` | **MIT** | Typová schéma a validácia vstupov na serveri aj v úložisku |

### Vývojové závislosti (`devDependencies`)

| Balík | Verzia | Overená licencia | Účel pri vývoji |
| --- | --- | --- | --- |
| **`@types/express`** | `^4.17.21` | **MIT** | TypeScript typové definície pre Express |
| **`@types/node`** | `^22.14.0` | **MIT** | TypeScript typové definície pre Node.js runtime |
| **`@types/react`** | `^19.3.0` | **MIT** | TypeScript typové definície pre React |
| **`@types/react-dom`** | `^19.3.0` | **MIT** | TypeScript typové definície pre ReactDOM |
| **`autoprefixer`** | `^10.4.21` | **MIT** | Dopĺňanie CSS prefixov pre kompatibilitu prehliadačov |
| **`esbuild`** | `^0.25.0` | **MIT** | Rýchly bundler a kompilátor JavaScriptu |
| **`tailwindcss`** | `^4.3.3` | **MIT** | Nástroj na štýlovanie a optimalizáciu CSS pravidiel |
| **`tsx`** | `^4.21.0` | **MIT** | Priame spúšťanie TypeScript skriptov v Node.js bez zdržania |
| **`typescript`** | `^7.0.2` | **Apache-2.0** | Statická typová kontrola a overenie kódu pred spustením |

---

## 2. Bibliografické údaje: Open Library API

- **Zdroj údajov:** [Internet Archive — Open Library](https://openlibrary.org/)
- **API dokumentácia:** [https://openlibrary.org/developers/api](https://openlibrary.org/developers/api)
- **Licencia dát:** Open Library poskytuje svoje bibliografické dáta pod voľnou licenciou **CC0 1.0 Universal (Public Domain Dedication)** a **ODC-PDDL (Open Data Commons Public Domain Dedication and License)**.
- **Použitie v aplikácii:** Pri kliknutí na tlačidlo *„Pomoc s údajmi“* sa pri zadanom názve alebo ISBN odošle voliteľná požiadavka na verejný endpoint `https://openlibrary.org/search.json`. Výsledok sa najprv predloží používateľovi na potvrdenie, pričom značky (tagy) sa automaticky filtrujú (najviac 5 krátkych kľúčových slov, bez zátvoriek a bez opakovania názvu knihy).
- **Offline chovanie:** Ak je internet nedostupný, server okamžite a ticho prepne na lokálny generátor údajov bez chybového hlásenia.

---

## 3. 3D modely a textúry z Poly Haven (`CC0 1.0 Universal`)

Všetky 3D modely a materiály z knižnice Poly Haven sú voľné diela (**Public Domain — CC0 1.0 Universal**) a sú uložené **výhradne lokálne** v priečinku `public/assets/polyhaven/`:

### 3D Modely (glTF)
- `sofa_03` — Hlboká viktoriánska pohovka
- `throw_pillows_01` — Vankúše na pohovke
- `fancy_picture_frame_02` — Vyrezávaný zlatý rám obrazu na stene
- `mantel_clock_01` — Starožitné stolové hodiny na rímse kozubu
- `brass_vase_01` — Mosadzná váza v polici a na rímse
- `antique_ceramic_vase_01` — Keramická váza s patinou kameniny
- `vintage_oil_lamp` — Olejová lampa v poličke

### PBR Materiály a textúry
- `smoked_walnut_veneer` / `black_walnut_veneer_01` — Orechové drevo knižníc a obloženia
- `old_wooden_floor_01` — Stará dosková drevená podlaha
- `castle_wall_varriation` — Kameň komína kozubu
- `byzantine_stone_wall` — Kamenná dlažba ohniska
- `velour_velvet` — Tmavý zamat závesov pri okne
- `knitted_fleece` — Pletená deka na pohovke
- `wool_boucle` — Vlnená štruktúra koberca
- `rough_linen` — Tienidlo stojacej lampy a plátenné knižné väzby
- `brown_leather` / `fabric_leather_01` — Reliéf kožených knižných chrbtov a dosiek

---

## 4. Vlastné procedurálne prvky a kód vytvorený pre tento projekt

Všetky nasledujúce prvky boli navrhnuté a naprogramované priamo pre projekt Tichá čitáreň pod licenciou **MIT**:
- **Procedurálne shadery (`src/library/shaders.ts`):** Oheň a uhlíky v kozube, plameň sviečok, súmrak za oknom, dážď na skle s reálnym lomom svetla, čajová para.
- **Predpečené osvetlenie (`public/assets/baked/`):** Vopred vypočítané pole polohových HalfFloat sond (`gi-probes.bin`) a mapa odrazov izby (`room-env.bin`).
- **Web Audio syntetizér (`src/library/audio.ts`):** Procedurálny ružový a červený šum, nelineárne praskanie dreva a tlmený dážď.
- **Knižné textúry s vysokým rozlíšením (`src/library/bookTextures.ts`):** Kreslenie strán vo formáte 1536 × 2048 s teplým krémovým laid-papierom, mramorovaným predsádkovým papierom a zlatou razbou.
