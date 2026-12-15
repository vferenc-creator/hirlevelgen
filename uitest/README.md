# Felületi (UI) tesztek

A program felületét egy valódi böngésző (Playwright + Chromium) kattintja végig, oda-vissza, minden
lépésen: indulás, partnerek (források, partnerhalmaz, szűrők, mentett halmaz), tartalom, termékek
(„Új termék”, kártyák), előnézet, ellenőrzés, generálás (fájlok a lemezen), küldés (validálás, belső
teszt, éles, dupla küldés elleni védelem, időzítés), kampányok, beállítások (állapot-ellenőrzés + PDF,
átvitel, FTP, alaphelyzet) és kilépés.

- **Elszigetelt:** a program saját, ideiglenes beállítás-mappával indul (`-beallitasok`), böngészőmódban.
- **Hamis külső szolgáltatások** (`lib.js`): partnertörzs-export (anonimizált lista), 7 cikktörzs,
  képtár, Postmark (`POSTMARK_API_URL`). Valódi szolgáltatást a teszt nem hív.
- **Fájlválasztó ablakok:** az `EF_UITESZT_VALASZTO` környezeti változó mappájában lévő `valasz.txt`
  adja a választ (lásd `dialogs.go`); a megnyitások (mappa, böngésző) csak a `megnyitott.txt`-be kerülnek.
- **Hibának számít:** a lépés elbukása, JavaScript-hiba, konzolhiba, 4xx/5xx betöltés, váratlan piros
  hibaüzenet, a leiratkozó link bármilyen meghívása, token a naplóban.

Futtatás (a kiadó szkript is lefuttatja, `-SkipUITest`-tel kihagyható):

```powershell
go build -o $env:TEMP\hlg.exe .
C:\Github\programok\node22\node.exe uitest\run.js $env:TEMP\hlg.exe
```

Eszközök: `playwright-core` a `C:\Github\programok\playwright` mappában, Chromium a
`C:\Github\programok\ms-playwright` alatt (vagy a beépített Edge). Eredmény és képernyőképek: a
megadott (vagy ideiglenes) kimeneti mappában, `eredmeny.json`.
