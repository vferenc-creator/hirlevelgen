# Felületi (UI) tesztek

A program felületét egy valódi böngésző (Playwright + Chromium) kattintja végig, oda-vissza, minden
lépésen: indulás, partnerek (források, partnerhalmaz, szűrők, mentett halmaz), tartalom, termékek
(„Új termék”, kártyák), előnézet, ellenőrzés, generálás (fájlok a lemezen), küldés (validálás, belső
teszt, éles, dupla küldés elleni védelem, időzítés), kampányok, beállítások (állapot-ellenőrzés + PDF,
átvitel, FTP, alaphelyzet) és kilépés; hibahelyzetek (elérhetetlen partnertörzs, cikktörzs, Postmark, FTP),
képtár és képviselőfotók, fájlok behúzása, újraindítás, kis ablak, billentyűzet, dupla kattintás.

- **Csoportok egymás mellett** (`run.js`, `GROUPS`): minden csoportnak saját programja, portja,
  beállítás-mappája, hamis szolgáltatásai és böngésző-munkamenete van; egyszerre legfeljebb 5 fut
  (`UITESZT_PARHUZAM` környezeti változóval átírható), a leghosszabb indul elsőként.
- **Egy lépés sem veszhet el:** a csoport `lepes` értéke a lefutandó lépések száma. Új lépésnél ezt is át kell
  írni; ha a szám nem egyezik, vagy a csoport megszakad, a futás hibás.

- **Elszigetelt:** a program saját, ideiglenes beállítás-mappával indul (`-beallitasok`), böngészőmódban.
- **Hamis külső szolgáltatások** (`lib.js`): partnertörzs-export (anonimizált lista), 7 cikktörzs,
  képtár, Postmark (`POSTMARK_API_URL`), FTP-szerver (`ftp.js`); mind csak a 127.0.0.1-en. Valódi
  szolgáltatást a teszt nem hív.
- **Előkészítés:** az `elokeszites.js` a felület saját kéréseivel tölti be a partnereket és a termékeket
  (kattintva a 02 és a 04 forgatókönyv próbálja végig).
- **Időzítés:** a teszt az `idozites.json` időpontját írja át, így az ütemező a szokásos útján, de várakozás
  nélkül indítja a küldést.
- **Fájlválasztó ablakok:** az `EF_UITESZT_VALASZTO` környezeti változó mappájában lévő `valasz.txt`
  adja a választ (lásd `dialogs.go`); a megnyitások (mappa, böngésző) csak a `megnyitott.txt`-be kerülnek.
- **Hibának számít:** a lépés elbukása, JavaScript-hiba, konzolhiba, 4xx/5xx betöltés, váratlan piros
  hibaüzenet, a leiratkozó link bármilyen meghívása, token a naplóban.

Futtatás (a kiadó szkript is lefuttatja, `-SkipUITest`-tel kihagyható):

```powershell
go build -o $env:TEMP\hlg.exe .
C:\Github\programok\node22\node.exe uitest\run.js $env:TEMP\hlg.exe
# csak egy-két csoport (fejlesztéshez); UITESZT_KEPEK=1: képek a kis ablakos nézetekről
C:\Github\programok\node22\node.exe uitest\run.js $env:TEMP\hlg.exe $env:TEMP\uiki --csoport=hibak,keptar
```

## Reszponzivitásteszt (`reszponziv.js`)

Mind a beépített sablon × 3 tartalom (minta, szélsőségesen hosszú, szinte üres) × 8 levelező-viselkedés × 28 szélesség
(280–1600 px), valódi böngészőmotorokban: Chromium, Chrome, Edge, Firefox (ami a gépen megvan; ideiglenes profillal).
A „lusta” levelezőket a levél átalakítása utánozza: nincs `<style>`, nincs `@media`, nincs `calc()`, 130%-os betű,
letiltott képek. Hiba: kilógás, egymást fedő szöveg, szó közepén törés, torz kép, rossz terméksor, lapos gomb, apró betű.
Hosszú szó csak 320 px alatt (nagyított betűnél 412 px alatt) törhet ketté. A kiadó szkript is lefuttatja.

```powershell
C:\Github\programok\node22\node.exe uitest\reszponziv.js $env:TEMP\hlg.exe $env:TEMP\reszponziv --bongeszo=chromium,firefox
```

A klasszikus Outlook (Word-motor) böngészőben nem mérhető: a szabályait a `TestTemplatesOutlookReady` ellenőrzi, a
kinézetét a Worddel PDF-be mentett levélen (a `levelek\*~teljes.html` fájlokból) lehet megnézni.

Eszközök: `playwright-core` a `C:\Github\programok\playwright` mappában, Chromium a
`C:\Github\programok\ms-playwright` alatt (vagy a beépített Edge). Eredmény és képernyőképek: a
megadott (vagy ideiglenes) kimeneti mappában, `eredmeny.json`.
