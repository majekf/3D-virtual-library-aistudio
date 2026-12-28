# Budúcnosť projektu — Tichá čitáreň

Tento dokument zhŕňa premyslené smery ďalšieho rozvoja, na ktoré je dátový model (`docs/book-schema.json`), vyhľadávací index (`docs/chunk-schema.json`) aj 3D grafická architektúra pripravená bez potreby prepisovať existujúce jadro.

---

## 1. Nové relaxačné miestnosti

Dnešná `LibraryScene` a modul predpečeného osvetlenia (`public/assets/baked/`) sú úplne oddelené od samotného dátového modelu kníh. To umožňuje rozšíriť aplikáciu o výber z viacerých tematických večerných priestorov:

- **Zimná záhrada (Orangerie za dažďa):**
  - Vysoká presklená konštrukcia z tepaného železa, bubnovanie silného dažďa na sklenenej streche, husté tropické paprade, fikusy a staré prútené kreslo so zelenou dekou.
  - Vlastné predpečené nepriame svetlo reflektujúce modrastý večerný súmrak a teplé lampáše medzi listami.
- **Podkrovná pracovňa s výhľadom na nočné mesto:**
  - Šikmé drevené trámy, vikierové okno so stekajúcimi kvapkami dažďa a vzdialenými svetlami večerného mesta.
  - Masívny dubový písací stôl so starou zelenou bankovou lampou, otvoreným zápisníkom a šálkou kávy.
- **Zmena ročných období a denných dôb:**
  - Možnosť prepnúť z jesenného večerného dažďa na tichú zimnú snehovú fujavicu za oknom alebo pokojnú letnú noc so svätojánskymi muškami.

---

## 2. Bohatšie triedenie a ukladanie na police

Súčasný poličkový model počíta presné fyzické rozmery kníh a voľné segmenty. Plánované vylepšenia zahŕňajú:

- **Vizuálne rozdeľovače a štítky políc:**
  - Mosadzné alebo drevené zasúvacie tabuľky na hranách políc s vyrytým názvom kategórie (napr. *Slovenská klasika*, *Filozofia*, *História*).
- **Dvojradové ukladanie (predný a zadný rad):**
  - Možnosť zasunúť menej čítané zväzky do zadného radu a nechať pred nimi voľný priestor pre obľúbené knihy.
- **Kôpky kníh a voľné aranžmány:**
  - Podpora pre vodorovne naukladané knihy na stolíku pri kresle, na rímse kozubu alebo na spodných širokých policiach knižníc.
- **Automatické tematické usporiadanie:**
  - Inteligentné rozdelenie zbierky podľa čitateľských cyklov, farebných odtieňov chrbtov (estetické prechody od tmavohnedej po zlatistú) alebo historických období vzniku.

---

## 3. Virtuálna realita a WebXR (VR/WebXR)

Aplikácia je postavená na modernom Three.js WebGL2 pipeline, čo otvára priamu cestu k pohlcujúcemu zážitku vo VR:

- **Podpora WebXR (`navigator.xr`):**
  - Priame spustenie v headsetoch Meta Quest 3, Apple Vision Pro, Valve Index alebo HTC Vive priamo z prehliadača bez inštalácie softvéru.
- **Priama manipulácia s knihami pomocou 6DoF ovládačov a sledovania rúk:**
  - Možnosť chytiť knihu fyzickým pohybom ruky, vytiahnuť ju z police, otočiť v dlani a palcom listovať strany.
- **Binaurálny priestorový 3D zvuk:**
  - Prepojenie existujúceho Web Audio syntetizéra s `PannerNode`, vďaka čomu používateľ počuje praskanie ohňa presne z ľavej strany od kozubu a šumenie dažďa z pravej strany od okna podľa rotácie hlavy.

---

## 4. Lokálne embeddingy a sémantické modely (Ollama / WebGPU)

Index úryvkov (`src/library/chunkIndex.ts`) už dnes uchováva hash textu (`fnv1aHash`) aj identifikátor embedding modelu. Plán rozvoja počíta s:

- **WebGPU embeddingy priamo v prehliadači:**
  - Integrácia malého kompaktného viacjazyčného modelu (napr. `all-MiniLM-L6-v2` alebo slovenský model cez ONNX Runtime Web / Transformers.js).
  - Vektory sa vypočítajú čisto na grafickej karte používateľa bez nutnosti spúšťať externý server či inštalovať dodatočné programy.
- **Natívne prepojenie na Ollamu:**
  - Podpora pre lokálne bežiace modely `nomic-embed-text` alebo `bge-m3` pre hlboké porozumenie zložitým filozofickým či historickým poznámkam v slovenčine s nulovým únikom dát na internet.
- **Vizuálne grafy myšlienok (Zettelkasten):**
  - Zobrazenie prepojení medzi myšlienkami z rôznych kníh vo forme súhvezdia v nočnej izbe, kde hviezdy predstavujú jednotlivé zápisky a čiary ich významovú príbuznosť.
