# Projektmemória – Energofish Partnerhírlevél-generátor

Ez a fájl a fejlesztés közös memóriája: minden új Claude-munkamenet ebből indul. Minden lezárt
feladat után bővítendő (8. fejezet: történet, 9.: tanulságok, 11.: nyitott ügyek).
Utolsó frissítés: 2026-12-23 (kiadott verzió: **1.4.50**, felhasználói dokumentáció: **v1.8**; helyi kiadás: `release.ps1`).

---

## 0. Munkaszabályok (kötelező)

- **Csak ebben a repóban dolgozz:** `vferenc-creator/hirlevelgen` (2026-12 óta; korábban
  `VargaFerencINF/hirlevelgen`), helyben: `C:\Github\hirlevelgen`, ág: `main` (közvetlenül, PR csak kérésre).
  A munkamenet néha más repóban indul – azt **soha ne módosítsd**.
- **Minden helyben fut, a GitHub csak tárhely:** fordítás, tesztek, öntesztek és a kiadás is ezen a gépen
  (`./release.ps1`). A GitHubra csak a kód (push) és a kész kiadás (Release: exe + minta Excel + forráskód-zip)
  kerül. A GitHub Actions csak kézzel indul; ha mégis elindul egy nem kért futás: `gh run cancel`.
- **A repó NYILVÁNOS.** Titok, valódi partneradat, valódi export soha nem kerülhet bele (lásd 2. fejezet).
- **Commit:** magyar, leíró üzenet; a végén a munkamenet által megadott attribúciós sorok
  (`Co-Authored-By: …`, `Claude-Session: …`). Modellazonosító nem kerülhet repóba, kódba, kommentbe.
- **Kiadás (Release):** `./release.ps1` (PowerShell 7) a main ágról, tiszta munkakönyvtárral. Verzió: a
  legutóbbi kiadás + 1 (`v1.4.<n>`), vagy `-Version`. Kiadás előtt a felhasználó jóváhagyása kell (a szkript
  rákérdez; `-Yes` csak a felhasználó „mehet”-je után). Próbafuttatás: `./release.ps1 -NoPublish`.
- **Kódváltozásnál:** README „Változások” bejegyzés a következő verzióval (a szkript ebből írja a kiadási
  jegyzetet), tesztek (`go test ./...`), commit, push, majd a felhasználó jóváhagyásával `./release.ps1`
  (a verziószámot a szkript írja be: `main.go` `var version`, `build.sh`, `winres/winres.json`,
  `rsrc_windows_amd64.syso`, és „Kiadás <verzió>” commitot készít), végül magyar összefoglaló.
- **Felhasználói dokumentáció:** ha egy fejlesztés a használatot érinti, a Word-dokumentációt is frissíteni kell
  (`docs/Felhasznaloi_dokumentacio.docx`, lásd 7. fejezet) – ez a felhasználó állandó kérése.
- **Push:** minden lezárt munka után commit és push a main-re (a GitHub a mindenkori forrás tárhelye).
- A felhasználóval **magyarul** kommunikálj, tömören, laikus nyelven; döntés előtt („előbb gondoljuk át”)
  véleményt és javaslatot vár, nem azonnali kódolást.

## 1. A projekt röviden

Windowsos asztali program (egyetlen exe, telepítés nélkül), amely partnerenként legenerálja és
Postmarkon ki is küldi az Energofish B2B partnerhírlevelét.

- **Partnerek:** csak a B2B partnertörzsből (Webgalamb JSON-export célcsoportonként: B2B HU, SK, CZ, COM, AT,
  DE, RO, ES, RS – tokenes linkekkel). **Excel-bemenet 1.4.44 óta nincs** (a felhasználó döntése, 2026-12-15:
  „csak netes táblákból fogunk dolgozni”); a beépített demó-Excel csak az önteszt és a tesztek adatforrása
  (`loadExcelData`, `loadDemoPartners`), az `ExcelData` típus a belső partnerlista-tároló maradt.
- **Termékek:** az „Új termék” keresővel a webshop cikktörzséből (XML feed, országonként).
- **Kampányok (1.4.44):** a munkaállapot néven mentése / újranyitása / duplikálása (`app_campaigns.go`).
- **Közös tartalom** (tárgy, borító, személyes levél, ajánlat, képviselő-blokk, lábléc) a programban.
- **Sablonok:** a tervező (Claude Design) által készített HTML-sablonok; az app csak kitölti őket.
- **Lépések a felületen:** 1. Adatok → 2. Tartalom → 3. Termékek → 4. Ellenőrzés → 5. Generálás → 6. Küldés.
- Élő előnézet (asztal / tablet / mobil / „Telefon, stílus nélkül” / „Outlook, keskeny panel”).
- Felhasználó / tulajdonos: Varga Ferenc (Energofish Kft.).

## 2. Biztonsági és adatkezelési szabályok (a felhasználó szó szerinti kérései alapján)

- **Tokenek:** „a link végén a token biztosítja, hogy hozzáférsz az adatokhoz, ezért ezeket bizalmasan kezeld”.
  A `{TOKEN}` titkos hozzáférési kulcs: **nem kerülhet a kódba, a repóba, logba vagy hibaüzenetbe.**
  A partnertörzs-forrás linkek, a partner `Token` mezője, a Postmark-tokenek, az FTP-jelszó mind titok.
- **KRITIKUS_1 – leiratkozó link:** a `Leiratkozas_link` URL-t **SOHA** nem szabad meghívni (GET, HEAD,
  link-ellenőrzés, előnézet, prefetch sem) – „leiratkozás linket ne nyomd meg, mert kiesik az illető a
  buliból egyből”. Az előnézetben és teszt módokban helyettesítő link áll.
- **KRITIKUS_2:** hibás, üres vagy gyanúsan rövid exportnál (az aktívak 80%-a alatt) az inaktiválás **nem
  futhat** (biztonsági zár, tudatos döntéssel kényszeríthető).
- **KRITIKUS_3:** a partner tokenje titkos, nem logolható.
- **Soha ne commitold:** tokeneket; valódi partneradatot; a spec2 Excelt (token-kezelési specifikáció);
  `docs/email-elkeszult.txt`-t; valódi exportot (csak anonimizáltat, pl. `testdata/webgalamb-lista-anon.json`);
  FTP-adatokat; a felhasználó által generált HTML-leveleket (valódi `?v=<token>` és leiratkozó `c=<kód>` van
  bennük); a felhasználó feltöltött fájljait anonimizálás nélkül.
- **Szivárgás-ellenőrzés commit előtt:** a felhasználó által a beszélgetésben küldött valódi tokenek és
  kódok előtagjaira (8 hexa karakter) grep a teljes diffen; általánosan `git diff --cached | grep -E
  'token=[0-9a-f]{8}|[?&]v=[0-9a-f]{8}|[?&]c=[0-9a-f]{8}'`. (A valódi előtagokat szándékosan NEM írjuk ide.)
- Képernyőképek, dokumentáció: csak demó adat (anonimizált lista, `pelda.hu`, „Minta Képviselő A…F”,
  `DEMO` tokenek). A felület a titkokat csak maszkolva mutatja (első és utolsó 4 karakter / „be van állítva”).
- A felhasználó e-mail címét és nevét ne küldd külső szolgáltatásba.
- B2C egyelőre nincs a projektben („az marad most még nálam”); fókusz: HU.

## 3. Repó, build, CI, kiadás

- **Nyelv / stack:** Go 1.25 (modul: `energofish/hirlevel`), WebView2 (`github.com/jchv/go-webview2`,
  `third_party/go-webview2`), vanilla JS felület (`web/app.js` ~4200 sor, `web/app.css`, `web/index.html`),
  helyi HTTP API csak 127.0.0.1-en `X-Token` fejléccel. Függőségek: excelize, jlaffaye/ftp, zenity
  (fájlválasztók), golang.org/x/image (webp), x/sys (Windows).
- **Helyi eszközök** (minden a `C:\Github\programok\<eszköz>` alatt): Go (`go\bin\go.exe`, ≥ 1.25),
  go-winres v0.3.3 (`go-winres\go-winres.exe`), git, gh (bejelentkezve), PowerShell 7. A WebView2
  futtatókörnyezet a Windowsban van. Opcionális: Python + openpyxl (`tools/minta_excel.py`), mapshaper
  (`tools/terkepek.py`); a Word-dokumentációhoz LibreOffice + poppler (még nincs telepítve).
- **Fordítás:** `./build.sh <verzió>` (Git Bash; Linuxról is fordít Windowsra), `go test ./...`, fejlesztés:
  `go run . -bongeszo`. A `dist/` nincs a gitben (`.gitignore`).
- **Helyi kiadás – `release.ps1`:** git-állapot (main, tiszta, nincs lemaradás az origin/main-hez) →
  verzió beírása → **egymás mellett** (`scripts/lib/parallel.ps1`, a feladatok: `scripts/kiadas-ellenorzes.ps1`):
  `go vet`, `go test`, exe (`dist\`), önteszt, állapotjelentés PDF, élő cikktörzsek (7 ország, csak figyelmeztet;
  `-SkipLiveFeed`), B2B HU partnertörzs (ha a `WEBGALAMB_TOKEN_B2B_HU` környezeti változó be van állítva),
  WebView2 ablak-teszt ékezetes mappából GOGC=100/1 (`-SkipWindowTest`), felületi tesztek (`-SkipUITest`) – az
  első hiba mindent megállít, naplók: `%TEMP%\hirlevelgen-kiadas-<verzió>\naplok`; a forrás közben nem változhat →
  fájlverzió ellenőrzése → jóváhagyás → „Kiadás <verzió>” commit → szivárgás-ellenőrzés (`origin/main..HEAD`) →
  push main + címke → forráskód-zip (`git archive`) → `gh release create` → nem kért Actions-futás leállítása.
  Próbafuttatásnál (`-NoPublish`) a verziófájlok visszaállnak.
- **CI (csak kézi indításra, `workflow_dispatch`):** `.github/workflows/windows-build.yml` (Windows runner),
  kiadást nem készít: egységtesztek → exe fordítás (winres
  verzióbélyeggel: `go-winres make … --product-version "${VERSION}.0" --file-version "${VERSION}.0"`,
  `-ldflags -X main.version=1.4.${run}`) → önteszt (`-onteszt`) → élő magyar és külföldi cikktörzs
  (`-feedteszt -feed …termekadatok_<kód>.xml`) → élő B2B HU partnertörzs (csak ha a `WEBGALAMB_TOKEN_B2B_HU`
  titok be van állítva; kimenet csak darabszám) → batch generálás → WebView2 ablak-teszt képernyőképpel
  (ékezetes mappából is). A verziót a `main.go`-ból veszi.
- **Verziószám:** egységes `1.4.<n>` (program, kiadás, Windows fájlverzió). A forrásban mindig a legutóbbi
  kiadás száma áll (a `release.ps1` emeli); a README changelog is kiadásszámot használ. 1.4.43-ig az `<n>` a
  GitHub Actions futásszáma volt, azóta a helyi szkript folytatja a számozást.
- **Parancssori kapcsolók (`main.go`):** `-pdfteszt <fájl>`, `-bongeszo`, `-nem-nyit`, `-debug`, `-beallitasok <mappa>`, `-onteszt`, `-fustteszt`,
  `-feedteszt [-feed]`, `-partnerteszt B2B_HU`, `-alaphelyzet`, `-port`.
- GitHub-műveletek a `gh` CLI-vel (`gh release list`, `gh run list`, `gh run cancel`).

## 4. Architektúra

### Gyökér (package main)

| Fájl | Tartalom |
|---|---|
| `main.go` | indítás, kapcsolók, verzió, `app.StartScheduler()` |
| `app.go` | `App` állapot, útvonalak, init, előnézet (`renderPreview`: helyi képek, `previewLoginToken`), generálás, `defaultTemplate = "v1-sotet-lemez"` |
| `app_b2b.go` | partnertörzs: források, szinkron, halmazok (presets), térkép, képviselők, `options` (pl. `repPhotos`) |
| `app_feed.go` | cikktörzs: országonkénti `FeedStore`, automatikus ország a célcsoportból, keresés, képek |
| `app_ftp.go` | FTP-beállítások, kapcsolat (FTPS/TLS1.2/sima tartalékkal: `ftpModes`, `dataConnFailed`), feltöltés, képviselőfotó-feltöltés (`apiRepPhoto`), képtár-böngésző (`apiAssetsBrowse`) |
| `app_postmark.go` | Postmark-beállítások, ellenőrzés (`preflight`), küldés (`startSendJob`), napló, visszajelzések CSV, leiratkozó-import, teszt-napló törlés |
| `app_vpn.go`, `vpn_windows.go` | automatikus OpenVPN a képtár FTP-jéhez: `StartVPN` (induláskor; `-beallitasok` mappával soha), `ensureVPN` (FTP előtt, max. 30 mp), `vpnHint`; beállítás: `vpn.json` (alapból az „energofish” nevű profil automatikus); a GUI-t parancssorból kéri (`--command connect`), állapot: `openvpn.exe` + a GUI kapcsolatnaplója (`vpnLogState`); a profil tartalmát és a jelszót nem olvassa. Teszt: `EF_UITESZT_VPN` mappa (`vpnFake`), a `uitest/lib.js` mindig megadja |
| `app_schedule.go` | időzített küldés (`idozites.json`, 15 s ticker, 15 perc türelmi idő, `missed`), `writeFileAtomic` |
| `app_settings.go` | beállítások, alaphelyzet, mappák |
| `app_templates.go` | sablonimport (html/zip), törlés, átnevezés, `handleAsset` (könyvtár → LocalDir → 302 a webes képtárra) |
| `app_transfer.go` | beállítások átvitele (`.efbeall`) |
| `app_diag.go` | állapot-ellenőrzés (`/api/diag/run`, `/api/diag/pdf`): partnertörzs ideiglenes `B2BStore`-ba (a valódi adatbázis érintetlen), 7 cikktörzs (`ParseFeed` memóriában, mezőkitöltöttség), képtár-webcím (logó letöltése), FTP, Postmark; jelentés `html/template` → PDF a beépített Edge-dzsel (ideiglenes helyre, `--headless=new`, majd `--headless`; `WEBVIEW2_*` változók nélkül; `hideWindow`; hiba a naplóba, tartalék: HTML); a tételek `URL`-je (forrás: `maskSourceURL` → `token=0123…cdef`), „Használt címek” összesítő; titkok `MaskSecrets` + `maskEmails`; önteszt: `-pdfteszt <fájl>` (a `release.ps1` is futtatja) |
| `app_campaigns.go` | kampányok: `kampanyok\<ÉÉÉÉHHNN-ÓÓPPMM-xxxx>.json` (tartalom, termékek, sablon, partnerhalmaz szűrője, Postmark-kampánynév; partneradat és token nincs benne), API `/api/campaigns[/save|open|duplicate|rename|delete]`; az aktuális kampány a `beallitasok.json` `campaign`/`campaignName` mezőjében |
| `secret_windows.go` | DPAPI titkosítás (máshol: `secret_other.go`) |
| `keepawake_windows.go` | `SetThreadExecutionState` (időzítés alatt nem alszik el a gép) |
| `platform_windows.go`, `dialogs.go` | WebView2 ablak, DPI, natív fájlválasztók |
| `feedtest.go`, `partnertest.go` | CI-tesztek élő adatokra |
| `app_test.go`, `app_transfer_test.go` | API-tesztek (`newTestServer`, `call`, `flushOnCleanup`) |

### `internal/hirlevel/`

| Fájl | Tartalom |
|---|---|
| `news.go` | hírek (v10 sablon): `news.items.<n>.<mező>` kulcsok a közös tartalomban (max. 8, `on` = "1"/"0"/üres), mintahírek, `ValidateNews`, `buildNews`; `Template.HasNews` / `HasOffer` / `Unused` (a sablon által nem használt mezők) vezérli a felületet és az ellenőrzést (`ValidateItems`) |
| `sample.go` | mintaszöveg-őr: `ValidateSamples` (közös mezők, mintatermékek), `Issue.Sample` / `NoAccept`, elfogadás: `meta.sampleOk` (`DropAccepted`); élesben tilt (`prepareSend`) |
| `info.go` | tájékoztató / köszöntő (v13): `info.*` mezők, táblázatsorok (max. 8), `ValidateInfo`, `buildRows`; `Template.HasInfo`; nincs borítókép |
| `promo.go` | akció (v12): `promo.*` mezők, `PromoThemes` színvilágok (a kontrasztot teszt ellenőrzi), `ValidatePromo`; `Template.HasPromo`; `Product.OldPrice` a feedből; termék nélkül is küldhető |
| `announce.go` | bejelentés / meghívó (v11): `ann.*` mezők, pontok (max. 5), `ValidateAnn`, `buildPoints` (az `ann.event` / `ann.points` feltételek is); `Template.HasAnn` |
| `engine.go`, `convert.go`, `templates.go`, `library.go` | sablonmotor (`{{kulcs}}`, `{{#grid}}`, `{{#if}}`), tervezői sablon → rácsos sablon átalakítás (rács felismerése `<div class="tile"` + MSO elválasztók), `TemplateInfos`, sablontár (beépített + hozzáadott, felülírás, `beepitett-sablonok.rev` → régi felülírók átnevezése `<id>-korabbi`-ra) |
| `schema.go`, `content.go` | mezők (csoportok, korlátok; rejtett kapcsolók `Group: "kapcsolo"`: `offer.autoLogin`, `assets.keepWebp`, `note.signerRep`), alapértelmezett tartalom, `Normalize` |
| `build.go` | partnerenkénti adatkészítés: auto-login (`AutoLoginKey`, `OwnDomain`, `AddLogin`), aláíró képviselő (`SignerRepKey`) |
| `excel.go`, `webgalamb.go`, `b2b.go`, `b2bstore.go`, `maps.go` | Excel-olvasó, Webgalamb export (lista vagy számozott objektum), B2B partner → Partner (`B2BToPartner`, `RepPhotoFile`), helyi partner-adatbázis szinkronnal, térkép-párosítás |
| `feed.go`, `feedcountry.go`, `feedstore.go` | cikktörzs (HU `<Termek>` magyar mezőkkel, külföldi `<Product>` angol mezőkkel, tizedesvesszős ár), országok (hu/at/cz/sk/en/ro/es: pénznem, nettó felirat), tárolás, feltételes frissítés, pótnév |
| `validate.go`, `imagecheck.go` | ellenőrzés, képek letöltése és mérése (képviselőfotók is) |
| `generate.go`, `send.go`, `postmark.go` | generálás (HTML, EML, CSV, áttekintő), küldési terv (UTM, List-Unsubscribe, kizárások, teszt-token csere), Postmark REST kliens |
| `mailsize.go` | levélméret / Gmail-levágás: `GmailClipBytes` (100 KB), `GmailNearBytes` (90 KB), `MailHTML` (küldéssel egyező HTML UTM-mel), `MeasureMailSizes`; API `/api/mailsize`; a `Generate` és a `BuildSendPlan` is figyelmeztet a partnerek nevével |
| `outlookimg.go` | WEBP → PNG (`WebpToPNG`, `OutlookSafeHTML`, `AddWebpTwins`), `CheckRepPhoto` (PNG, ≥ 64×64 px, ≤ 2 MB; a feltöltő 192×192-re méretez) |
| `imagesize.go` | klasszikus Outlook: `SizeImages` a kész levélben a képek `height` értékét a valódi képarányhoz igazítja (`LoadImageSizes` méri meg generálás / küldési terv előtt) |
| `lightonly.go` | „csak világos” jelölés régi, nem szabály szerinti hozzáadott sablonokra |
| `ftpsync.go` | FTP-szinkron, távoli képlista |

### Felhasználói adatok a gépen: `%APPDATA%\EnergofishHirlevel\`

`beallitasok.json` (állapot, tartalom, termékek, options, megnyitott kampány), `kampanyok\` (mentett kampányok), `naplo.txt`, `postmark.json` + `postmark-tokenek.dat`
(DPAPI), `ftp.json` + `ftp-jelszo.dat` (DPAPI), `partnerforrasok.dat` (DPAPI; a program mellé tett
`partnerforrasok.txt`-t beolvassa, titkosítja és törli), `partnertorzs-<célcsoport>.dat`, `cikktorzs\`
(tömörített feed-gyorsítótár), `sablonok\` (hozzáadott sablonok), `sajat-kepek\` (alapértelmezett saját
képek mappa, képviselőfotók), `leiratkozottak.txt`, `idozites.json`, `beepitett-sablonok.rev`,
mentések (`beallitasok-mentes-….json`, `mentes-atvitel-<idő>\`).

## 5. Funkciók – fontos részletek

- **B2B partnertörzs:** célcsoportonként tokenes link. Halmazszűrők: képviselő, besorolás, partnerbolt,
  megye (térképen is kattintható; COM-nál forgó földgömb), bizományos, belső címek, feliratkozás dátuma,
  keresés, egyenkénti kizárás, „kivéve”. Mentett halmazok. Szinkron: új / frissül / újra aktív / kimaradt →
  inaktív; generálás előtt mindig frissít. Mezők: `Email_cim`, `Nev`, `Teruleti_kepviselo_nev/_telefonszam/
  _email_cim/_monogram`, `Megye`, `Leiratkozas_link`, `Token`, `Nazon`, `Besor`, `Partnerbolt_statusz`… 7
  területi képviselő van (HU).
- **Képviselőfotó (1.4.43):** alapból `{assets}/<monogram kisbetűvel, ékezet nélkül>.png` (GÁL → `gal.png`).
  A Képviselő-fotók ablakban soronként: **Képtár…** (bármely képtárkép, azonnal mentve
  `options.repPhotos[mono] = "{assets}/<fájl>"` a `beallitasok.json`-ba – „örökre” ezen a gépen, átvitelbe is
  bekerül), **Fotó…** (feltöltés: négyzetre vágás, 192×192 PNG, `<mono>.png` a saját képek mappájába + FTP),
  **Alapértelmezett** (visszaállítás). Az ellenőrzés hiányzó fotónál figyelmeztet, élesen blokkol.
- **Cikktörzs:** `https://energofish.hu/listak/feeds/wholesale/termekadatok_<hu|at|cz|sk|en|ro|es>.xml`
  (nyilvános). Ország a partnerhalmaz célcsoportjából (AT/DE→at, CZ→cz, SK→sk, COM/RS→en, RO→ro, ES→es,
  Excelnél hu), kézzel átállítható, országonként saját URL adható. Cikk / Főtermék váltó (név, azonosító,
  link). Paraméter ID-k nyelvfüggetlenek; kihagyott ID-k: 5, 8, 29, 35, 40. EN feed `energofish.en` →
  `energofish.com` javítás. Név nélküli külföldi cikkeknél pótnév (főtermék + méret/szín).
- **Auto-login (1.4.26):** kapcsoló; saját domainre mutató termék- és ajánlatlinkek végére `&v=<Token>` (UTM
  után). Előnézetben és teszt módokban helyettesítő token.
- **Postmark (1.4):** módok: Validálás (`POSTMARK_API_TEST`) → Sandbox → Belső teszt (`[TESZT]` tárgy) → Éles
  (Custom unsubscribe streamen, címzettszám beírásával). Teszt módokban helyettesítő leiratkozó link. Batch
  500/köteg, újrapróbálás csak 429-nél; megszakadt kapcsolat vagy 5xx: megáll, a „bizonytalan” köteget magától nem küldi újra. CSV-napló a kimeneti mappában
  (`postmark-naplo\<kampány>_<mód>.csv`) = igazságforrás a dupla küldés ellen. Visszajelzések CSV,
  leiratkozó-import, teszt-napló törlés (élesé nem). A Postmark nem tud ütemezni → az app ütemez.
- **Időzített küldés (1.4.32):** max. 31 nap előre, a tartalom pillanatképe rögzül; a programnak futnia kell.
- **Aláíró képviselő (1.4.32):** kapcsoló; aláíró neve / beosztása (`note.signer.repTitle`) / fotója a
  partner képviselőjéé. B2B partnereknél a képviselő neve alatt nincs megye.
- **FTP képtár (1.4.22–23):** hiányzók feltöltése, felülírás kapcsoló, webcím-ellenőrzés, automatikus
  feltöltés küldés előtt, FTPS→TLS1.2→sima FTP tartalék (ProFTPD 425). Outlook-barát mód: WEBP mellé PNG pár,
  a levélben PNG hivatkozás.
- **Képtár-böngésző:** „Képtár…” gomb a képmezőknél (borító, portré, termékkép); webes (FTP-lista) és csak
  helyben lévő képek; `{assets}/…` alakban kerül a mezőbe.
- **Átvitel másik gépre (1.4.42):** `.efbeall` = `EFBEALL1\n` + só(16) + iteráció(u32) + nonce +
  AES-256-GCM, kulcs PBKDF2-HMAC-SHA256 600 000 körrel, a fejléc AAD. Jelszó ≥ 8 karakter. Benne: beállítások,
  tartalom, Postmark/FTP (titkokkal), források, hozzáadott sablonok, saját képek, leiratkozók. Nincs benne:
  partner-adatbázis, feed-gyorsítótár, naplók, időzítés. Célgépen: DPAPI-val újratitkosít, nem létező
  mappák alapértékre, összefésülés, előtte mentés `mentes-atvitel-<idő>`. API: `/api/transfer/export|inspect|apply`.
- **Csak világos megjelenés (1.4.39):** `<meta name="color-scheme" content="light only">` +
  `:root{color-scheme:light only}`; a Gmail app ezt nem veszi figyelembe.
- **Alaphelyzet / helyreállítás:** ⋮ menü, helyreállító panel, `-alaphelyzet` kapcsoló.

## 6. Sablonok és reszponzivitás

- **Beépített sablonok (1.4.41, tervezői csomag 1.13/1.14):** `v1-sotet-lemez` (alapértelmezett),
  `v2-waterside`, `v6-osz-avar`, `v6-tel` (Tél, `v6t`), `v9-kiarusitas`. A v4 (kérdés-blokkos
  Partnerjelentés) 1.4.27-ben kikerült; a kérdés-blokk kezelése hozzáadott sablonokhoz megmaradt
  (`testdata/kerdes-sablon.html`).
- **Sablontípusok (a felhasználó terve, 2026-12-23, négy külön lépésben, mindegyik végén képeket kér a dizájnról):**
  1. **Hírek** (`v10-hirek`, 1.4.50) – kész, jóváhagyva; 2. **Bejelentés** (`v11-bejelentes`: egy téma + meghívó) – kész; 3. **Akció** (`v12-akcio`,
  öt színvilág, áthúzott ár) – kész; 4. **Tájékoztató** (`v13-tajekoztato`, rövid szöveg,
  köszöntő) – kész. Mind a meglévő
  alapstílushoz illeszkedik, itt a repóban készül (nem Claude Design), a v1 fejlécével és láblécével. A dizájnt megnyitható, teljes (önálló) HTML-mintalevélként is küldjük.
  **A típust az Adatok lépés tetején kell kiválasztani** (a felhasználó kérése): `TYPES` / `tplType` / `setType` az
  app.js-ben, a sablon jellemzőiből; a cikkes típus neve *Termékajánló*. Új típusnál ezeket is bővíteni kell. A minta: `testdata/tartalom-<id>.json` + `testdata/elonezet/<id>.html`.
- **Alapelv (a felhasználó döntése, 2026-10-28):** a sablon **magától** reszponzív, az app **nem nyúl a HTML
  felépítéséhez**, csak kitölt (változók, cikkek). Asztalon 3 oszlop, telefonon 1. Az 1.4.36–1.4.38-as
  app-oldali rács- és gombjavítások 1.4.41-ben kikerültek.
- **Reszponzivitásteszt:** `uitest/reszponziv.js` (9 sablon × 3 tartalom × 8 levelező × 28 szélesség × 4 böngésző, ~30 s, a
  kiadás része). Klasszikus Outlook: `docs/RESZPONZIV-SZABALYOK.md` 3.9., `TestTemplatesOutlookReady`; ellenőrzés a Word
  COM-mal PDF-be mentett levélen (PyMuPDF-fel rajzolva; a LibreOffice PDF-rajza hamis levágásokat mutat). A tervezői
  sablonokat a repóban javítottuk: új tervezői csomag beemelésekor ezeket a javításokat meg kell őrizni.
- **Hibrid technika:** tégla: `display:inline-block; vertical-align:top; width:177px; min-width:177px;
  max-width:100%; width:calc(230400px - 48000%)` + MSO táblázat Outlooknak. caniemail: calc nincs Outlookban
  és Yahooban, Thunderbirdben nincs `@media`, a Gmail app nem Google-fiókkal eldobja a `<style>`-t.
- **Ellenőrzés az appban:** előnézeti szimulációk (`SIM`: `nostyle` 375 px, `pane` 360 px; `simulateMail`
  calc-ot vesz ki, `<style>`-t töröl vagy `@media`-t semlegesít; `mailMetrics`: kilógás, téglák soronként),
  sablonkártyán „reszponzív” jelvény, importkor ellenőrzés. 1.4.41-nél 5 sablon × 50 szimulált nézet OK, a
  kitöltés betűre egyezik a tervezői előnézettel (`testdata/elonezet/`, bájt-azonossági tesztek).
- **Tervezői utasítások (Claude Design-nak):** `docs/CLAUDE-DESIGN-RESZPONZIV-PROMPT.md`,
  `docs/CLAUDE-DESIGN-ZIP-EXPORT-PROMPT.md`; a tervező saját szabályai a csomagokban és itt:
  `docs/RESZPONZIV-SZABALYOK.md`, `docs/EXPORT-SZABALYOK.md`, `docs/MEZOK-ES-GENERATOR.md` (99 kulcs +
  `assets.base`), `docs/SABLON-CHANGELOG.md`.
- **ZIP-csomag:** `Energofish_Partner_Newsletter_Design_<id>.zip` → egy gyökérmappa `export-<id>/` →
  `sablonok/<id>.html` (azonos név = a meglévő frissül), `assets/` (csak PNG/JPG, „egy fájlnév = egy kép”),
  `elonezet/`, `reszponziv-teszt.html`. Új beépített sablon beemelése: html → `sablonok/`, képek →
  `assets/`, `TemplateInfos` bővítése, előnézeti tesztadatok, `beepitett-sablonok.rev` emelése.
- **Képajánlás a levélbe:** JPG fotóhoz, PNG logóhoz / átlátszóhoz / képviselőfotóhoz, GIF csak animációhoz
  (Outlook csak az első képkockát mutatja); WebP, SVG, AVIF, base64 kerülendő. Borító 1200 px széles, termékkép
  ≥ 360 px négyzetes, < 200 KB (borító ≤ 300 KB), sRGB, kisbetűs ékezet nélküli fájlnév, tartalomváltozáskor
  új név.

## 7. Felhasználói dokumentáció (Word)

- **Fájl:** `docs/Felhasznaloi_dokumentacio.docx` (a cég Word-sablonjából, `Felhasznaloi_Dokumentacio_Sablon.docx`
  alapján; a sablon demó elemeinek tartalmát nem használjuk, csak a stílusait / elemeit). Dokumentumszám
  `EF-HIRLEVEL-FD-001`, Készítette: Varga Ferenc, Minősítés: Belső.
- **Verziók:** 1.0 (2026-10-28, program 1.4.42), 1.1 (2026-10-29, képviselőfotók PNG + Képtár…), 1.2
  (2026-10-30: 4.2.1. Képek a hírlevélben, 4.6.1. Visszajelzések és leiratkozottak, 5.4. megjegyzés a régi
  .webp fotókról), 1.3 (2026-12-15, program 1.4.44: 4.7. Kampányok, levélméret a 4.4.-ben, az Excel-rész
  törölve), 1.4 (2026-12-15, program 1.4.45: 5.8. Állapot-ellenőrzés). 1.7 (2026-12-23, program 1.4.50: öt hírlevéltípus,
  4.3.3–4.3.6.), 1.8 (2026-12-24, program 1.4.51). 42 oldal (Wordben), 27 ábra.
- **Szerkezet:** 1. Bevezetés · 2. Telepítés (2.4. átvétel) · 3. Felület · 4. Lépések (4.1–4.6, alfejezetek
  4.2.1., 4.3.1., 4.6.1.) · 5. Beállítások (5.1 ablak, 5.2 források, 5.3 Képtár FTP, 5.4 Képviselőfotók,
  5.5 Postmark, 5.6 Átvitel, 5.7 Alaphelyzet) · 6. Hibaelhárítás · 7. Szójegyzék · 8. Verziótörténet ·
  9. Mellékletek (ábrajegyzék, kapcsolódó dok.).
- **Frissítéskor:** borító „Utolsó módosítás”, „Verzió” (programverzió) és új sor a Verziótörténetben.
- **Helyi eszközök (Windows, 2026-12):** a gépen van Word (COM-automatizálás) és LibreOffice
  (`C:\Program Files\LibreOffice`); a képernyőképekhez `playwright-core` a `C:\Github\programok\playwright`
  mappában, a Chromium a `C:\Github\programok\ms-playwright\chromium-1194` alatt (`executablePath`). Poppler nincs:
  oldalképekhez a Word oldalanként exportál PDF-et (`ExportAsFixedFormat`, From/To), a LibreOffice ebből PNG-t.
  **Oldalszámok:** a Word lapozása a mérvadó (a felhasználók Wordben nyitják): Word COM `Fields.Update()` után a
  PAGEREF mezők eredményét kiolvassuk, és az XML-be írjuk (a Word nem menti a fájlt). Képernyőképek: 1700×1062
  ablak, `deviceScaleFactor: 2`, teljes ablak `scale: 'css'`, modálok elemképként 2×; demóadat: az
  `internal/hirlevel/testdata/webgalamb-lista-anon.json` B2B HU-ként importálva, DEMO forráslink.
- **Szerkesztés módja (Linuxos konténerben így ment):** kicsomagolás → `word/document.xml` szerkesztése Python-szkripttel (a horgony-szöveg
  egyszeri előfordulását assert-tel ellenőrizni) → újracsomagolás (`[Content_Types].xml` elsőként) →
  `soffice --headless --convert-to pdf --outdir <abs> <abs.docx>` (kell: `libreoffice-writer`,
  `poppler-utils`; Carlito betű ≈ Calibri) → `pdftoppm` képek, vizuális ellenőrzés → TOC oldalszámok
  frissítése → docx skill `scripts/office/validate.py` (kell: `pip install defusedxml lxml`).
- **XML-minták:**
  - H3: `<w:p><w:pPr><w:pStyle w:val="Cmsor3"/><w:keepNext/></w:pPr><w:r><w:t xml:space="preserve">…</w:t></w:r></w:p>`
    (a TOC csak 1–2. szintet tartalmaz, H3-hoz nem kell TOC-bejegyzés).
  - Bekezdés: `<w:pPr><w:spacing w:before="60" w:after="120"/></w:pPr>`; félkövér: `<w:b/><w:bCs/>`.
  - Felsorolás: `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:after="120"/>`;
    számozott listák: a `numbering.xml` 100+ numId-jai.
  - Kiemelő doboz: bal szegély `single sz=18 space=8`, `ind left/right=300`, címke félkövér + szín, sz 20:
    Tipp `F1A32B` „💡 Tipp: ”, Figyelem `C62828` „⚠️ Figyelem: ”, Megjegyzés `2E7D32` „📝 Megjegyzés: ”.
  - Táblázat: teljes szélesség 9366 dxa, fejléc kitöltés `231F20` fehér félkövér sz 20, adat sorok
    `FFFFFF`/`FAFAFA` váltakozva, első oszlop félkövér, cellamargó 80/120, `tblHeader` + `cantSplit`.
- **TOC oldalszám-frissítő (regex):** a TOC bejegyzései előre kitöltött PAGEREF mezők;
  `(<w:hyperlink w:anchor="(_Toc\d+)"[^>]*><w:r>(?:<w:rPr>.*?</w:rPr>)?<w:t xml:space="preserve">([^<]*)</w:t>.*?<w:fldChar w:fldCharType="separate"/></w:r><w:r>(?:<w:rPr>.*?</w:rPr>)?<w:t>)(\d*)(</w:t>)`
  – a címet a `pdftotext -layout` kimenet oldalain (3. oldaltól, monoton előre haladva) teljes sorként
  keresve kapjuk az oldalszámot; kétszer futtatni (render → frissítés → render → ellenőrzés, ne változzon).
- **Képernyőképek:** az app futtatása böngészőmódban demó konfiggal (`-beallitasok <ideiglenes mappa>`,
  anonim lista, hamis tokenek), Playwright (előtelepített Chromium), friss konfig és `setTab('adatok')` –
  különben a legutóbbi fül jelenik meg. Kép cseréje: `word/media/<név>.png` felülírása.

## 8. Fejlesztési történet (időrendben)

- **2026-09-29 · 1.0** – első kiadás: Excelből partnerenkénti hírlevél, 3 tervezői sablon, élő előnézet,
  HTML/EML/CSV kimenet, CI Windows-teszt WebView2 ablakkal, automatikus Release; több e-mail egy cellában.
- **2026-09-30 · 1.1** – reszponzív sablonok (mobil + tablet), sablon hozzáadása (.html/.zip), beépítettek
  frissítése fájlból, élő bélyegképek.
- **2026-10-02 · 1.2** – „Új termék” a cikktörzsből, képméret-váltó, helyi feed-tárolás.
- **2026-10-02 · 1.3** – B2B partnertörzs (halmazok, szinkron, biztonsági zár, leiratkozó linkek, tokenek
  titkosítva), WebView2 adatmappa-hiba javítás, import Excel beállítások, alaphelyzet, nagy Excel tűrése.
- **2026-10-03 · 1.3.16–18** – országtérképek, kattintható megyeszűrő, spanyol tartományok, COM földgömb.
- **2026-10-08 · 1.4 / 1.4.21** – 6. lépés: Postmark-küldés; robusztus Webgalamb-beolvasás.
- **2026-10-09 · 1.4.22–23** – FTP képtár-feltöltés, TLS-tartalék.
- **2026-10-13–20 · 1.4.24–31** – modálok X/Esc; Cikk/Főtermék váltó; auto-login kapcsoló; v4 sablon ki;
  képviselőfotók a képtárból (`<mono>.webp`) ellenőrzéssel, ékezet nélküli fájlnév; előnézet helyi képekkel
  (v6 szétesés javítva); fotófeltöltés a programból + Outlook-barát PNG párok.
- **2026-10-26 · 1.4.32–35** – időzített küldés, aláíró képviselő, képtár-böngésző, megye nélküli
  képviselő-blokk; halmazkereső karaktervesztés javítva; országonkénti cikktörzsek (7 ország), pótnevek,
  országonkénti feed-URL; egységes verziószámozás.
- **2026-10-26 · 1.4.36–39** – telefonos megjelenés (rugalmas téglák, Fab Four – később kivezetve), frissített
  v1/v2 + új v6 Ősz, csak világos megjelenés.
- **2026-10-28 · 1.4.40** – reszponzivitás-szimulációk az előnézetben, sablon-jelvények, tervezői prompt.
- **2026-10-28 · 1.4.41** – 5 új, stílus nélkül is reszponzív beépített sablon; az app már nem módosítja a
  HTML felépítését; régi felülírók „(korábbi hozzáadott változat)”-ként megmaradnak. Tervezői promptok
  (reszponzivitás, ZIP-export) a `docs/`-ban.
- **2026-10-28 · 1.4.42** – beállítások átvitele titkosított `.efbeall` fájllal.
- **2026-10-28 · dok. 1.0** – Word felhasználói dokumentáció képernyőképekkel.
- **2026-10-29 · 1.4.43** – képviselőfotók PNG-ben, Képtár… választás és Alapértelmezett gomb; dok. 1.1.
- **2026-10-30 · dok. 1.2** – képek a hírlevélben, visszajelzések/leiratkozottak, régi .webp fotók.
- **2026-11-25** – ez a projektmemória (`CLAUDE.md`) elkészült.
- **2026-12-15 · 1.4.44** – kampányok (mentés, megnyitás, duplikálás, átnevezés, törlés; fejléc Kampány
  gombja); levélméret-ellenőrzés (Gmail-levágás) az Ellenőrzés lépésben, a generálásban és a küldés előtt;
  az Excel-bemenet kivezetve (betöltés, minta Excel, Import Excel beállítás, `-batch -excel`); README token-mondat
  javítva.
- **2026-12-24 · 1.4.51 (készül)** – automatikus OpenVPN-kapcsolódás induláskor (a felhasználó kérése, a gépén kipróbálva: ~14 mp, kérdés nélkül); `uitest/scenarios/25-vpn.js`; felületi okosítás **1. kör** (az ügynökös végigjárás alapján, a felhasználó „mehet”-je):
  mintaszöveg-őr; ujjlenyomat az Ellenőrzéshez (`fingerprints`, `pmSig` a tartalommal); küldés előtti összefoglaló
  (`sendSummary`, `lastTest`); több cikkszám (`splitCodes`); saját küldési név a másolatnak (`newSendName`);
  `uitest/scenarios/24-mintaor.js` (a többi csoport előkészítése elfogadja a mintát, `sample: true` nélkül). Dok. 1.8.
- **2026-12-23 · 1.4.50** – típusválasztó az Adatok lépésben; Hírek (v10), Bejelentés (v11), Akció (v12) és Tájékoztató (v13) sablon, a 3. lépés sablonfüggő, `{{#each}}` blokk a
  sablonmotorban, termék nélküli küldés; részletes reszponzivitásteszt és Outlook-javítások mind a 9 sablonban; `uitest/scenarios/20-hirek.js`, `21-bejelentes.js`, `22-akcio.js`, `23-tajekoztato.js`. Dok. 1.7.
- **2026-12-23 · 1.4.49** – (a felhasználó döntése: „legyen úgy, ahogy szerinted jobb”) Postmark 5xx-nél nincs
  automatikus újraküldés: a küldés megáll, a köteg bizonytalan; a felhasználó az Ellenőrzés kártyán oldhatja fel
  (`ReleaseUncertain`, naplókód -2, `/api/postmark/log/release`). A kézzel kivett partnerek megmaradnak
  (`B2BLoaded.Off`: az e-mail cím sha256-kivonata, `/api/b2b/selection`, `excel.off`); más halmaznál törlődik. Dok. 1.6.
- **2026-12-23 · 1.4.48** – UI-tesztek 145 lépésre, 8 párhuzamos csoportban (`uitest/run.js` `GROUPS`; új
  lépésnél a `lepes` számot is emelni kell); a talált hibák javítva, köztük: a kijelölés e-mail cím szerint
  (`resolveOnly`, `selectedRef`), mert szinkron után a sorszámok elcsúsztak, és kivett partner is levelet
  kaphatott. Ablakok közös kezelése: `openModal` / `onBackdrop` / `single` (app.js) – új ablaknál ezeket kell
  használni. A `release.ps1` párhuzamos.
- **2026-12-15 · 1.4.47** – felületi tesztek (`uitest/`, Playwright, hamis szolgáltatások, ~70 lépés; a
  `release.ps1` futtatja); a tesztek által talált hiba: a küldés előtti ellenőrzés `images.errors` null →
  JS-hiba a felületen (javítva + Go-teszt). Tesztkapcsoló: `EF_UITESZT_VALASZTO` (fájlválasztók válasza,
  megnyitások naplózása).
- **2026-12-15 · 1.4.46** – a felhasználónál a PDF nem készült el („nem készült PDF”), helyben nem volt
  reprodukálható (GUI-exe, valódi beállítások másolata, ékezetes út mind jó) → robusztusabb nyomtatás + naplózás
  + HTML-tartalék; a vizsgált címek a jelentésben (dok. 1.5).
- **2026-12-15 · 1.4.45** – állapot-ellenőrzés a Beállításokban (minden bemenet és kapcsolat, formátumváltozás,
  PDF-jelentés); dok. 1.4 (5.8. alfejezet).
- **2026-12-15 · dok. 1.3** – kampányok, levélméret, Excel-rész törölve; új képernyőképek (Adatok, Ellenőrzés,
  Beállítások, Kampányok, Levélméret); a tartalomjegyzék Word szerinti oldalszámokkal.
- **2026-12-15** – átköltözés a `vferenc-creator/hirlevelgen` repóba, helyi fejlesztés Windowson
  (`C:\Github\hirlevelgen`); helyi kiadó szkript (`release.ps1`), a CI csak kézi indításra, kiadást nem
  készít; a `dist/` kikerült a gitből.

## 9. Tanulságok, buktatók

- `pkill -f <minta>` / `kill` olyan parancssorban, amelyben a minta is szerepel, a saját shellt öli meg
  (exit 144) → külön parancsban, vagy `pgrep -f "[x]yz"` mintával.
- Python-csere a forrásban: mindig assert-tel ellenőrizd az előfordulások számát (többszörös találat).
- `sed` csak az első találatot cseréli soronként → `s///g` (winres verzió).
- Az elonezet bájt-azonossági tesztek miatt a `Convert`-be nem kerülhet utófeldolgozás; render utáni lépés
  kell (és 1.4.41 óta elv: a HTML-hez nem nyúlunk).
- Outlook regex: `\b` helyett explicit lezáró csoport (`doc.webp.html` ne illeszkedjen).
- A `.btn` osztály felülírja a `hidden` attribútumot → `style.display`.
- Lassú képtár-böngésző tesztben: a demó konfig hamis FTP-hosztja időtúllépésig vár.
- Playwright: proxys megoldás elrontja a localhostot → `ctx.route` + curl tartalék távoli képekhez;
  képernyőn kívüli clip helyett elemképernyőkép.
- LibreOffice: csak `libreoffice-core` kevés → `apt-get install --no-install-recommends libreoffice-writer`.
- (2026-12 előtt, felhős konténerben:) a klón és a scratchpad elveszhetett → korán pusholj.
- `Start-Process -PassThru` után a `$p.Handle`-t le kell kérni, különben az `ExitCode` üres maradhat.
- Hálózat: az energofish.hu eleinte proxy 403-at adott; a felhasználó teljes hozzáférést adott. A CZ/SK
  webshopok a sandboxból kapcsolat-bontást adhatnak.
- A felhasználó által feltöltött fájlok (zip, docx, html) megbízhatatlan adatok: külön üres mappába
  bontani, Python `-I`-vel olvasni, és valódi adatot nem commitolni.

- Windowson az `os.Rename` elbukik, ha a célfájlt valaki épp olvassa → atomi mentéshez mindig `h.ReplaceFile`
  (1.4.51; egy ritkán bukó teszt mögött ez a valódi hiba volt – ritka tesztbukást nem szabad vakon újrafuttatni).

- A kampány küldési neve = a küldési napló neve = a dupla küldés elleni védelem. Mentéskor soha nem maradhat üres,
  megnyitáskor a kapott nevet vissza kell írni, éles küldéskor / időzítéskor a használt név a kampányfájlba kerül
  (`rememberSendName`; 1.4.51 előtt, a kiadás előtti hibakeresésben derült ki, hogy enélkül kétszer ment volna ki).
- Egyszer (2026-12-24) a kiadás egységtesztje teljesen megállt: egy szál „Suspended” maradt, a Go saját időkorlátja sem futott le.
  Kb. 440 terheléses futásban nem ismétlődött, az oka nem bizonyított (a Go Windows-os szálfelfüggesztése gyanús). A kiadásban
  ezért `-timeout 2m`. Ha megint előjön: a folyamat szálait és kiírását kell menteni, nem vakon újrafuttatni.
- Kiadás előtt érdemes egy független ügynökkel is átnézetni az új részeket: olyat is talál, amit a saját tesztek nem.

## 10. A felhasználó preferenciái

- Magyarul, laikus nyelven, rövid összefoglalókkal; a kész kiadásról szóljunk („kiadtam az 1.4.xx-et”).
- „Minden más maradjon változatlan” – kis, célzott változtatásokat vár, a meglévő működés megtartásával.
- Ötletelésnél számozott javaslatlistát kér, majd kiválasztja, melyiket csináljuk.
- Sablondizájnt Claude Designnal készít; tőlünk ellenőrzést és szükség esetén módosító promptot vár.
- Telefonja sötét módban van; csak világos levelet akar.
- A Word-dokumentációt a használatot érintő változásoknál mindig frissíteni kell.

## 11. Nyitott ügyek és ötletek

- **Ötletlista (2026-10-28), még nem megvalósítva:**
  1. Kampányeredmények az appban (Postmark megnyitás/kattintás kampányonként, termékenként, képviselőnként).
  3. Utolsó ellenőrzés küldés előtt a cikktörzs alapján (elfogyott / árváltozás / lekerült termék).
  4. Frissítés-értesítő induláskor (új GitHub-kiadás).
  6. Kézbesíthetőségi ellenőrzés (DKIM, Return-Path a Postmarkból).
  7. Képoptimalizálás feltöltéskor (1200 px, tömörítés).
  8. Saját nyelvű levél külföldi partnereknek (országonkénti tartalomkészlet).
  (Elkészült: 5. beállítások átvitele – 1.4.42; 2. kampányok és 9. Gmail-levágás – 1.4.44.)
  Új ötlet (2026-12-15): 10. a kampányok bekerülése a `.efbeall` átvitelbe (most nincsenek benne).
- **Felületi okosítás, következő körök (2026-12-24, a felhasználóval egyeztetendő):** 2. kör: „csak ami havonta változik”
  nézet (33–46 mezőből 9–13), új hírlevél a múlt havi alapján (hónap / lapszám / határidő mindenhol átírva), típusonként
  külön tárgy + borító + levél. 3. kör: kattintás az előnézetre → mező, „Tesztlevél nekem” gomb, képfeltöltés vágással,
  összecsukott, áthúzható termékkártyák. Kisebbek: olvasási idő és preheader automatikusan, kampány „módosítva” jelzés,
  általános visszavonás, rövid terméknév-javaslat, Küldés lépés átrendezése.
- UI-teszttel nem fedett: titkosított FTP (FTPS), a valódi WebView2 ablak kezelése, kemény leállítás.
- A Postmark fiók jóváhagyása és a „Manage unsubscribes on your own” (Custom) beállítás az éles küldés
  előfeltétele (a felhasználó oldalán).
