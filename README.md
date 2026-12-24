# Energofish Partnerhírlevél-generátor

Windowsos asztali program, amely egy partnerlistából **partnerenként legenerálja a hírlevelet** a tervezett Energofish-sablonok (v1 Sötét lemez, v2 Waterside, v6 Ősz (avar), v6t Tél, v9 Kiárusítás) valamelyikével.

- Ami partnerenként más (e-mail, név, területi képviselő és a fotója, elérhetőségei), az a **B2B partnertörzsből** jön (célcsoport, képviselő, megye, besorolás… szerint összeállított halmaz).
- A termékek a webshop friss **cikktörzséből** jönnek (*Új termék*: keresés cikkszámra vagy névre). Excel-fájlból 1.4.44 óta nem lehet partnert vagy terméket betölteni.
- Minden más, ami minden partnernél ugyanaz (tárgy, borító, levél, ajánlat szövegei, lábléc…), a **programban** adható meg.
- Gépelés közben **élő előnézet** mutatja a levelet bármelyik partnerre, asztali és mobil nézetben.

**Felhasználói dokumentáció** (lépésről lépésre, képernyőképekkel): [`docs/Felhasznaloi_dokumentacio.docx`](docs/Felhasznaloi_dokumentacio.docx)

![Lépések: Adatok → Tartalom → Termékek → Ellenőrzés → Generálás](docs/kepernyo-adatok.png)

---

## Letöltés és indítás

1. Töltsd le a legfrissebb kiadást a [Releases](https://github.com/vferenc-creator/hirlevelgen/releases/latest) oldalról: `EnergofishHirlevel.exe` (és ha kell, az `Energofish_partner_hirlevel_minta.xlsx` mintát).
2. Indítsd el dupla kattintással. Telepíteni nem kell, egyetlen fájl.

![A program Windows 11-en, kis képernyőn (1024×768) teljes méretre nyitva](docs/kepernyo-windows.png)

**Rendszerigény:** Windows 10 vagy 11. A program a Windowsba épített *Microsoft Edge WebView2* komponenssel jeleníti meg a felületét (Windows 11-en és frissített Windows 10-en megvan). Ha hiányzik, a program automatikusan az alapértelmezett böngészőben nyílik meg, és úgy is teljes értékűen működik.

> **„A Windows megvédte a számítógépet” üzenet:** a program nincs digitálisan aláírva, ezért az első indításnál a SmartScreen figyelmeztethet. Kattints a **További információ → Futtatás mindenképp** gombra.

---

## Használat 6 lépésben

| Lépés | Mit csinálsz |
|---|---|
| **1. Adatok** | *Partnerhalmaz összeállítása…* a B2B partnertörzsből (lásd lent). A program jelzi a hibás rekordokat; a partnerek egyenként ki-be kapcsolhatók; egy sorra kattintva az előnézet arra a partnerre vált. |
| **2. Tartalom** | A közös szövegek, blokkonként (Alapadatok, Borító, Személyes levél, Ajánlat, Képviselő-blokk, Lábléc, Termék-linkek). A karakterszámláló a tervezői hosszkorlátokat figyeli. |
| **3. Termékek** | *Új termék:* keresés a friss cikktörzsben cikkszámra vagy névre, a mezők kitöltésével (lásd lent); ki-be kapcsolás, sorrend, szövegjavítás. |
| **4. Ellenőrzés** | Hibák és figyelmeztetések „Ugrás” gombbal a hibás mezőhöz; *Levélméret ellenőrzése* – partnerenként méri a kész levelet (Gmail-levágás, lásd lent); *Képek ellenőrzése* – letölti és méri a képeket. |
| **5. Generálás** | Sablon, kimeneti mappa, fájlnév-minta, EML-piszkozatok. Egy gomb, és kész. |
| **6. Küldés** | Kiküldés Postmarkon: beállítások, kampánynév, mód (validálás → sandbox → belső teszt → éles), ellenőrzés, küldés, napló (lásd lent). |

Minden beállítás automatikusan mentődik; a program a következő indításkor ugyanonnan folytatja (a betöltött partnerhalmazt is visszaépíti). A munka **kampányként** is menthető, és később újranyitható vagy duplikálható (lásd lent).

---

## Partnerek a B2B partnertörzsből (1.3)

A webshop feliratkozói célcsoportonként (B2B HU, SK, CZ, COM, AT, DE, RO, ES, RS) külön JSON-exportból jönnek.
Az *Adatok* lépés **B2B partnertörzs** kártyáján:

1. **Források** – a linkeket egyszer kell megadni, utána a program titkosítva megjegyzi őket:
   - a legegyszerűbb: tedd a program mellé (vagy a beállítások mappájába) a `partnerforrasok.txt` fájlt, soronként `B2B HU: https://…&token=…` alakban. Indításkor a program beolvassa, titkosítva elmenti, és **a nyílt szöveges fájlt törli**; vagy húzd be a .txt-t az ablakba;
   - vagy a **Források…** gombnál illeszd be a célcsoportok tokenes linkjeit (pl. több sor `B2B HU: https://…&token=…` alakban; a program felismeri, melyik melyik), vagy célcsoportonként a tokent. A tokenek titkosan, a Windows-felhasználóhoz kötve (DPAPI) tárolódnak `%APPDATA%\EnergofishHirlevel\` alatt; a program sehol nem írja ki őket (a felületen is csak az első és utolsó 4 karakterük látszik), és a naplóba sem kerülnek. Környezeti változóból is megadhatók: `WEBGALAMB_TOKEN_B2B_HU`, `WEBGALAMB_TOKEN_B2B_SK`, …
2. **Partnerhalmaz összeállítása…** – célcsoport (ország) választás, **Frissítés most** (letöltés), majd a feltételek:
   - **területi képviselő**, **besorolás** (Basic … Top, Bizományos), **partnerbolt / horgászbolt**, **megye**, *Tulajdonság 6* – több érték is kijelölhető, és mindegyik megfordítható (*kivéve*);
   - **bizományosok** és **belső másolati címek** (Fix): mind / csak ők / nélkülük;
   - **feliratkozás dátuma** (-tól, -ig), **keresés** névre, e-mailre, Nazonra;
   - egyes partnerek **egyenként kizárhatók** a listából (és visszavehetők).

   Egy szemponton belül bármelyik, a szempontok között mindegyik feltételnek teljesülnie kell. Minden érték mellett látszik, hány partner felel meg rá a többi feltétellel együtt. A halmaz **elmenthető névvel**, és később egy kattintással visszatölthető.
   **Országtérkép:** a halmaz száma mellett a célcsoport országának kis térképe látszik, megyénként a partnerek számával (minél sötétebb, annál több partner). **Kattintással szűrhetsz** egy megyére (újabb kattintás: ki), a kijelölt megyék kiemelve, a kiszűrtek szürkén látszanak, alatta pedig a felirat mutatja, mire szűrtél („Szűrés: Pest, Nógrád”, „kivéve” esetén „Kivéve: …”). A térkép és a bal oldali Megye-lista ugyanazt a szűrőt állítja. A betöltött halmaz kártyáján (Adatok fül) is látszik a halmaz térképe.
   Minden célcsoportnak van térképe: Magyarország (19 megye + Budapest), Szlovákia, Csehország, Ausztria, Németország, Románia, Spanyolország (tartományok; a Kanári-szigetek keretben), Szerbia (körzetek). A partnertörzs Megye-értékeit a program név szerint párosítja a térkép régióival – helyi, magyar, angol és német névalakkal is („Bratislavský kraj”, „Pozsony”, „Bratislava”; „Hargita” / „Harghita”; „Bécs” / „Wien”), az összetett értékeknél a legpontosabb részre („ANDALUCÍA - ALMERÍA” → Almería; a javított, csak tartományt tartalmazó „Almería” is működik), és egy név több régiót is jelölhet („Vajdaság”, „Cataluña”). Ami nem párosítható (pl. „Külföld”), vagy aminél nincs megye megadva, a térkép alatt „Nincs a térképen” felsorolásban látszik, és a listában továbbra is választható.
   **Földgömb (B2B COM):** a nemzetközi célcsoportnál lassan forgó földgömb látszik a világ országaival. Egérrel forgatható, az országok fölött súgó mutatja a nevet és a partnerek számát. Ha kijelölsz egy országot (a földgömbön vagy a listában), a gömb odafordul, rázoomol, egy pillanatra megmutatja a nevével, majd visszaáll a teljes bolygóra. (Ha a Windowsban a mozgáscsökkentés be van kapcsolva, a gömb nem forog és nem animál.)
   A partnertörzs a böngészőben letöltött exportból (JSON) is betölthető: húzd be a fájlt az ablakba (a program megkérdezi, melyik célcsoporté), vagy a halmazválasztó **JSON-fájl…** gombja. Ugyanazok a szabályok érvényesek, mint a letöltésnél; régi fájlnál figyelmeztet (az azóta leiratkozottak újra aktívvá válnának).
3. **Betöltés a hírlevélhez** – a halmaz partnerlistaként töltődik be, a program többi része (tartalom, termékek, ellenőrzés, előnézet, generálás) ugyanúgy működik.

**Mi kerül a levélbe:** a partnertörzs mezői így kerülnek a változók helyére:

| Partnertörzs mező | Változó / levélrész |
|---|---|
| `Email_cim` | `{email}`, a címzett |
| `Nev` | `{nev}` **és** `{ceg}` (a csupa nagybetűs nevek olvasható írásmóddal: „JDB HUNGARY ZRT.” → „JDB Hungary Zrt.” – kikapcsolható); eredeti írásmóddal `{partnernev}` |
| `Teruleti_kepviselo_nev` / `_telefonszam` / `_email_cim` | `{kepviselo}` (a „ - Energofish Kft.” utótag nélkül – átállítható), `{kepviselo_telefon}`, `{kepviselo_email}`, a képviselő-blokk |
| `Megye` | `{terulet}` és a képviselő-blokk területe („Pest megye”, „Budapest”), valamint `{megye}` |
| `Teruleti_kepviselo_monogram` | a **képviselő fotója**: alapból a képtárból `<monogram kisbetűvel>.png`; a *Képviselő-fotók…* ablakban feltölthető, vagy a képtárból választható helyette (nélküle monogram), `{tkmonogram}` |
| `Leiratkozas_link` | a lábléc leiratkozó linkje helyén **a partner saját leiratkozó linkje** |
| `Nazon`, `Besor`, `Partnerbolt_statusz`, `Telefonszam`, `Feliratkozas_datum` | `{nazon}`, `{besorolas}`, `{partnerbolt}`, `{telefon}`, `{feliratkozas}`; továbbá `{bizomanyos}`, `{celcsoport}` és az export esetleges új mezői |

A **megszólítás** a *Tartalom › Megszólítás* mező szerint („Kedves {nev}!”) a partner nevével készül; a halmaz-ablak *A levélbe kerülő adatok* részében átállítható, hogy a cégek (csupa nagybetű vagy Kft., Bt., Zrt. …) vagy mindenki a tartalék „Kedves Partnerünk!” megszólítást kapja – a többi változó ettől kitöltve marad. A betöltött lista saját változói a *Tartalom* fülön a változó-listában és a „Változó beszúrása” sávban is megjelennek.

**Szinkron (a partnertörzs saját, helyi adatbázisa):**

- az export lehet lista (`[{…},{…}]`) vagy számozott kulcsú objektum (`{"0":{…},"1":{…},"3":{…}}` – a Webgalamb így írja ki, ha egy rekordot kiszűr a lista közepéről); a program mindkettőt kezeli, a rekordokat a sorszámok szerint olvassa, a lyukakat átugorja. Csak az `Email_cim` kötelező: e-mail cím nélküli rekord figyelmeztetéssel kimarad, a hiányzó vagy üres többi mező nem hiba. Ugyanaz az e-mail cím kétszer: egy partner lesz belőle (egy levél), az Ellenőrzés lépésben látszik, melyik rekord maradt ki.
- új feliratkozó → bekerül; meglévő → frissül; aki újra feliratkozott → újra aktív; **aki kimaradt az exportból (leiratkozott vagy törölték) → inaktív**, és levelet nem kap. Partner soha nem törlődik, minden futás naplózódik (csak darabszámokkal).
- az exporton belül többször szereplő e-mail egy partnerré vonódik össze; az érvénytelen rekordok kimaradnak; a „Torolt” tokenű partnerek token nélkül szerepelnek.
- **biztonsági zár:** ha a letöltés hibás, üres, nem JSON, vagy az export a jelenlegi aktív partnerek 80%-ánál kevesebbet tartalmaz, **semmi nem változik** (a program figyelmeztet; tudatos döntéssel kényszeríthető).
- **generálás előtt a program mindig frissít:** a közben leiratkozottak kimaradnak, a feltételeknek megfelelő új feliratkozók bekerülnek. Ha a frissítés nem sikerül, a program megkérdezi, generáljon-e a legutóbb letöltött adatokkal.

**A leiratkozó linket a program soha nem nyitja meg** (egy megnyitás azonnal leiratkoztatná a partnert): az előnézetben helyettesítő link szerepel, a „Megnyitás” és a link-ellenőrzés tiltja, az áttekintő oldal figyelmeztet. A kész levelekben a valódi link van – ott se kattints rá.

A partner **tokenje** (automatikus bejelentkezés) titkosan tárolódik. Az **Automatikus bejelentkezés a linkekben** kapcsoló (1.4.26 óta) bekapcsolva a saját domainre (energofish.hu és aldomainjei) mutató termék- és ajánlatlinkek végére, az UTM-paraméterek után odateszi a `&v=<token>` paramétert, így a partner a levélből bejelentkezve érkezik a webshopba. Más domainre mutató linkbe a token nem kerül. Az előnézetben és a teszt küldési módokban helyettesítő token áll, a valódi csak az éles levélbe kerül.

## Küldés Postmarkon (1.4)

A 6. lépés a kész, partnerenkénti leveleket a [Postmark](https://postmarkapp.com) REST API-ján küldi ki. A Postmark semmit nem renderel: minden partner pontosan azt a HTML-t kapja, amit a generálás is készít (ugyanaz a sablon és tartalom), csak a képek a **feltöltött képtárból** jönnek (a képtár webcíme kötelező, `cid:` vagy helyi kép nem lehet a levélben). A korábbi lépések és a Generálás nem változtak.

**Postmark beállítások** (*Küldés › Postmark beállítások…*):

| Beállítás | Mire való |
|---|---|
| Éles szerver API token | A Postmark szerver (pl. „My First Server”) *API Tokens* oldaláról. |
| Sandbox szerver API token | Opcionális: egy *Sandbox* típusú Postmark-szerver tokenje (nem kézbesít, a levelek a Postmark felületén látszanak). |
| Üzenetfolyam (stream) | A hírlevelek broadcast streamje, alapból `broadcast`. |
| Feladó | Alapból `Energofish Partner Brief <hirlevel@energofish.hu>` (a domain DKIM-mel és Return-Pathszal ellenőrzött). |
| Belső tesztcímek, tesztlevelek száma | A *Belső teszt* címzettjei; mindegyik ennyi különböző partner levelét kapja. |
| Link-kiegészítés (UTM) | Alapból `utm_source=partnerbrief&utm_medium=email&utm_campaign={kampany}`: minden kimenő http(s) linkhez hozzáfűzve – a leiratkozó link, a `mailto:`/`tel:` és a már `utm_source`-ot tartalmazó linkek kivételével. |
| Megnyitások mérése, linkkövetés | `TrackOpens` (alapból be), `TrackLinks` (alapból `None` – a Postmark linkkövetése csak a fiók jóváhagyása után működik). |
| Válaszcím: a területi képviselő | `ReplyTo` = a partner képviselőjének e-mail címe (képviselő nélkül a feladó). |
| Egykattintásos leiratkozás | `List-Unsubscribe-Post: List-Unsubscribe=One-Click` – csak akkor hagyd bekapcsolva, ha az energofish.hu leiratkozó oldala a POST kérést is kezeli (a Gmail „Leiratkozás” gombja így hívja meg). |

A tokenek a beállítások mappájában, **titkosítva** tárolódnak (`postmark-tokenek.dat`, Windowson a felhasználói fiókhoz kötve); a többi beállítás a `postmark.json`-ban. A token soha nem kerül a forráskódba, az exe-be, naplóba, CSV-be vagy hibaüzenetbe, a felület csak a maszkolt alakot mutatja.

**A négy mód:**

1. **Validálás** (alapértelmezett) – `POSTMARK_API_TEST` tokennel: a Postmark ellenőrzi a kéréseket, de semmit nem küld el.
2. **Sandbox** – a Sandbox szerverre; csak ha van Sandbox token.
3. **Belső teszt** – az éles szerverről, de csak a tesztcímekre, `[TESZT]` tárggyal.
4. **Éles** – a partnereknek. Csak „Custom” leiratkozás-kezelésű streamre küldhető, és a megerősítéshez be kell írni a címzettek számát.

Teszt módokban (1–3) a levelekben a partner **valódi leiratkozó linkje helyett egy ártalmatlan helyettesítő link** áll (a fejlécben is), így egy tesztelő kattintása nem iratkoztathat le senkit. A program a leiratkozó linkeket soha nem hívja meg.

**Ellenőrzés** (semmit nem küld): B2B halmaznál frissíti a partnertörzset; lekéri a stream beállítását (`UnsubscribeHandlingType`) és a letiltott címeket (`suppressions/dump`); összeállítja a leveleket, és összesíti a címzetteket, a kimaradókat (okkal) és a kötegek számát. Kimarad: a hibás vagy hiányzó cím, az ismétlődő cím, a Postmarkban letiltott cím (végleges visszapattanás, spamjelzés, Postmarkos leiratkozás), az importált leiratkozott-listán szereplő cím, illetve ahol nincs érvényes leiratkozó link. Figyelmeztet a 100 KB-nál nagyobb levelekre (a Gmail levágja) és a képviselő nélküli partnerekre; letölti a képeket is (élesen az elérhetetlen kép megállítja a küldést).

- **„Custom” stream:** minden levél `List-Unsubscribe: <a partner saját leiratkozó linkje>` fejlécet kap (ugyanaz a link, mint a láthatóban) és – ha be van kapcsolva – `List-Unsubscribe-Post` fejlécet.
- **„Postmark” stream** (a fiók jóváhagyásáig): saját fejléc nincs (a Postmark a sajátját teszi be és egy saját leiratkozó linket is a levél aljára) – ez teszt módokban figyelmeztetés, élesen tiltott.

**Küldés:** `POST /email/batch`, legfeljebb 500 levél kötegenként, a kötegek egymás után (egyszerre egy kapcsolat). Levelenként: From, To, ReplyTo, Subject, HtmlBody, TextBody (a levél szöveges változata), MessageStream, Tag (= kampány), Metadata (`partner_id`, `campaign`, `nazon`), TrackOpens, TrackLinks. A HTTP 200 nem jelenti, hogy minden levél kiment: a program levelenként nézi az `ErrorCode`-ot, és magyarul írja ki a hibát (pl. *„a fiók még teszt módban van: csak @energofish.hu címekre lehet küldeni”*). „Túl sok kérés” (429) válasznál növekvő várakozással újrapróbál. Ha a kapcsolat küldés közben megszakad, vagy a Postmark szerverhibát (5xx) ad, a küldés megáll, és az a köteg „bizonytalan” lesz: a program magától nem küldi újra, mert a levelek a hiba ellenére kimehettek. Nézd meg a Postmark *Activity* oldalán: ha nem mentek ki, az *Ellenőrzés eredménye* kártya „… bizonytalan levél nem ment ki…” gombjával újraküldhetők; ha kimentek, nincs teendő. A *Megszakítás* a folyamatban lévő köteget még befejezi.

**Napló és folytatás:** kampányonként és módonként egy CSV a kimeneti mappában: `postmark-naplo\<kampány>_<mód>.csv` (UTF-8 BOM, Excelben megnyitható; oszlopok: `partner_id, email, rep_email, MessageID, ErrorCode, Message, mode, timestamp`). Ez az igazság forrása: ugyanazzal a kampánynévvel újraindítva a már sikeresen elküldött partnerek kimaradnak, így egy összeomlás, megszakítás vagy ismételt indítás sem küld duplán. Teszt módok naplója törölhető (*Teszt-napló törlése*), az élesé nem.

**Visszajelzések frissítése:** lekéri a Postmark letiltott címeit, és CSV-be menti (`postmark-visszajelzesek_<dátum>.csv` a kimeneti mappában) a betöltött partnerek adataival – a partnertörzs frissítéséhez. **Leiratkozottak importálása:** bármilyen CSV vagy szövegfájl, amiben e-mail címek vannak; ezek a címek ezután soha nem kapnak levelet.

**A Postmark fiók teszt módjában** (jóváhagyásig) összesen legfeljebb 100 levél küldhető, és csak `@energofish.hu` címekre – ilyenkor a *Belső teszt* használható, az éles küldés a Postmark jóváhagyása és a „Manage unsubscribes on your own” (Custom) beállítás után.

## Képtár feltöltése FTP-re (1.4.22)

A levelek képei (logó, hullámok, borító, portré, a hozzáadott sablonok képei) kiküldéshez egy webes tárhelyen kell legyenek. A *Képtár feltöltése (FTP)* ablak (⚙ Beállítások › Képtár, a ⋮ menü, a Küldés lépés vagy a Generálás figyelmeztetése) ezt elvégzi:

| Beállítás | Mire való |
|---|---|
| FTP szerver, port, felhasználó, jelszó | A tárhely FTP-adatai (a `ftp://szerver:port/mappa` alak is beírható). A jelszó titkosítva tárolódik (`ftp-jelszo.dat`, Windowson a felhasználói fiókhoz kötve), a felület csak azt mutatja, hogy be van-e állítva. |
| Titkosítás | *Automatikus*: titkosítva (FTPS), ha a szerver tudja, különben sima FTP; *Csak titkosítva*; *Titkosítás nélkül*. IP címmel vagy saját aláírású tanúsítvánnyal kapcsold ki a *Tanúsítvány ellenőrzése* beállítást. |
| A képtár mappája a szerveren | Pl. `/public_html/hirlevel/assets` – ha nincs ilyen, a program létrehozza. |
| A képtár webcíme | Ahol ugyanez a mappa a weben látszik, pl. `https://energofish.hu/hirlevel/assets`. Feltöltés után ez lesz a *Képtár webcíme* (kikapcsolható), és a program egy képpel ellenőrzi, hogy tényleg elérhető-e. |
| Saját képek mappája | Opcionális helyi mappa új képekkel (png, jpg, gif, webp, svg); azonos nevű beépített képet felülír. |
| A módosított képek felülírása | Alapból ki: a szerveren már fent lévő fájlhoz a program nem nyúl, csak a hiányzókat tölti fel. Bekapcsolva az eltérő méretű fájlt felülírja. |
| Automatikus feltöltés | A Küldés lépés *Ellenőrzés* gombja előbb feltölti a hiányzó képeket. |

Feltöltésre kerül a beépített képtár (a sablonok alapértelmezett képei), a hozzáadott sablonok saját képei és a saját képek mappája. A szerveren már meglévő fájlt (azonos névvel és mérettel) nem tölti fel újra; az eredmény fájlonként látszik (új, felülírt, már fent volt, eltérő méretű, hiba). A *Kapcsolat ellenőrzése* bejelentkezik és kilistázza a mappát, semmit nem tölt fel. A generálás nem változott: üres képtár-webcímnél továbbra is a kimeneti mappába másolja a képeket.

## Beállítások (⚙ a jobb felső sarokban)

- **Cikktörzs (termékfeed)** – a termékkereső forrása (üresen az Energofish nagyker feed).
- **B2B partnertörzs-források** – a célcsoportok tokenes linkjei (titkosítva tárolva, lásd fent).
- **Átvitel másik gépre** – minden beállítás egy jelszóval titkosított fájlba (`.efbeall`), és onnan egy lépésben egy másik gépre (pl. a területi képviselőére). **Exportálás fájlba…**: jelszó (legalább 8 karakter, kétszer) → mentés. **Importálás fájlból…**: fájl + jelszó → a program megmutatja, mi van benne → **Átvétel**. Benne van: a beállítások és a hírlevél tartalma (termékek, sablonválasztás, cikktörzs-címek, partnerhalmazok), a Postmark-beállítások és -tokenek, az FTP-beállítások és -jelszó, a partnertörzs-források (tokenes linkek), a hozzáadott sablonok, a saját képek (képviselőfotók) és a helyi leiratkozólista. Nincs benne: a letöltött partnertörzs (a forrásokból újra letöltődik), a cikktörzs-gyorsítótár, a naplók és az időzített küldés (különben két gép küldené ki). Titkosítás: PBKDF2-HMAC-SHA256 (600 000 kör) + AES-256-GCM; jelszó nélkül olvashatatlan, a módosítást észleli. A célgépen a titkos adatok újra a gép saját (Windows DPAPI) titkosításával kerülnek mentésre; a gépen nem létező mappák (kimenet, saját képek) alapértékre állnak; a hozzáadott sablonok, saját képek és partnerforrások összefésülődnek, a leiratkozók listája csak bővül; a célgép korábbi beállításairól mentés készül (`mentes-atvitel-…` mappa). **A fájlt és a jelszót külön úton add át.**
- **Visszaállítás alapállapotba** – minden beállítás az első indításkori értékre áll (közös tartalom, mintatermékek, sablon, kimeneti mappa, cikktörzs címe; kérésre a partnertörzs-források és a mentett partnerhalmazok is). A régi beállításokról másolat készül (`beallitasok-mentes-….json`); a hozzáadott sablonok, a letöltött partnertörzs és a cikktörzs megmaradnak. A jobb felső **⋮** menüből is elérhető – akkor is, ha a felület hibás adat miatt nem töltődik be (ilyenkor a program helyreállító panelt mutat). Végső esetben: `EnergofishHirlevel.exe -alaphelyzet`.
- **Alaphelyzet** – a betöltött **termékek** és/vagy **partnerek** törlése a hírlevélből (a források, a beállítások és a közös tartalom megmaradnak). A *Termékek* lépésben az **Összes törlése** gomb is ezt teszi a termékekkel; a törölt terméklistát a program újraindításkor sem tölti vissza.

## Kampányok (1.4.44)

A fejléc **Kampány** gombja (a ⚙ mellett) a hírlevél munkaállapotát kezeli; a gombon az épp megnyitott kampány neve látszik.

- **Mentés új kampányként…** – a mostani munka néven elmentődik: a közös tartalom, a termékek, a sablon, a partnerhalmaz (a feltételeivel: célcsoport és szűrők) és a küldés kampányneve. Partneradat és token nem kerül bele.
- **Mentés** – a megnyitott kampányt felülírja a mostani állapottal.
- **Megnyitás** – a kampány lesz a mostani munka; a partnerhalmaz a gépen lévő partnertörzsből épül újra (generálás és küldés előtt a program úgyis frissít).
- **Duplikálás** – a kampány másolata új néven (pl. a következő havi hírlevél alapja); a mostani munkát nem érinti.
- **Átnevezés**, **Törlés** – a mentett kampányok listáján. A törlés a már legenerált vagy elküldött leveleket nem érinti.

A kampányok a `%APPDATA%\EnergofishHirlevel\kampanyok\` mappában vannak, kampányonként egy JSON-fájlban.

## Állapot-ellenőrzés (1.4.45)

A **Beállítások › Állapot-ellenőrzés** (vagy a ⋮ menü) **Ellenőrzés indítása** gombja egyben megvizsgálja a program összes bemenetét és kapcsolatát, és csoportonként kiírja az eredményt (rendben / figyelem / hiba / tájékoztatás):

- **Partnertörzs-források** – célcsoportonként letölti az exportot, és jelzi: elérhető-e (HTTP-válasz, lejárt token), hány rekord és partner van benne, változott-e a formátuma (lista / számozott objektum, új vagy hiányzó mezők), és nem gyanúsan kevés-e a partner a gépen lévőhöz képest (80%-os zár).
- **Cikktörzsek** – mind a hét országét letölti és feldolgozza: elérhető-e, értelmezhető-e a formátum, hány cikk van benne, és a cikkek hány százalékánál hiányzik név, ár, kép vagy link (ha a többségénél, az formátumváltozásra utal).
- **Képtár** – a webcímről letölthető-e a logó; az FTP-bejelentkezés és a képtár mappájának listázása (titkosított-e a kapcsolat).
- **Postmark** – érvényes-e a token, elérhető-e az üzenetfolyam, és éles küldéshez „Custom”-e a leiratkozás-kezelés.

Semmit nem módosít: a partnertörzs egy ideiglenes mappába töltődik le, a gépen lévő adatbázishoz és a leiratkozó linkekhez nem nyúl. A jelentés minden tételnél megmutatja a vizsgált pontos címet, a végén „Használt címek” összesítővel – így továbbküldhető a webfejlesztőknek; a partnertörzs-exportok tokenje csak rövidítve (első és utolsó 4 karakter) szerepel, jelszó és Postmark-token nem kerül bele. A **Mentés PDF-be…** a jelentést PDF-fájlba menti (a Windowsba épített Microsoft Edge nyomtatja); ha a PDF nem készül el, HTML-be ment, és a naplóba írja az okát.

## Levélméret és Gmail-levágás (1.4.44)

A Gmail a kb. 100 KB-nál nagyobb levelet levágja („Az üzenet le van vágva”): a levél alja, a lábléc és a leiratkozó link sem látszik. Az *Ellenőrzés* lépés **Levélméret ellenőrzése** gombja a kijelölt partnerek kész levelét (a kampány UTM-paramétereivel együtt) leméri, és listázza a határ fölötti és a határhoz közeli (90–100 KB) leveleket, előnézet-ugrással. A generálás és a küldés előtti ellenőrzés is figyelmeztet, a partnerek nevével. A képek nem számítanak bele, csak a levél szövege és felépítése: a méret a sok szövegtől és terméktől nő.

## Termékek

A termékek a webshop cikktörzséből kerülnek a hírlevélbe, felülről lefelé a *Termékek* lépés sorrendjében. A rács asztali nézetben 3 oszlopos, ezért **3, 6 vagy 9 termék** mutat a legjobban. Termékképnek fehér hátterű, legalább 260 px-es JPG/PNG a jó (a WEBP-t az Outlook nem jeleníti meg).

## Hírek (1.4.50)

A **Hírek (v10)** sablon termékek helyett híreket tartalmaz. Az *Adatok* lépés tetején a *Hírek* típussal választható, ilyenkor a 3. lépés neve *Hírek* lesz:

- **Új hír** – legfeljebb 8 hír, felülről lefelé a levél sorrendjében. Az **első bekapcsolt hír a kiemelt**: nagy képpel, narancs gombbal jelenik meg.
- **Mezők:** cím (kötelező), szöveg, kép, a kép helyettesítő szövege, link, rovat (a cím feletti kis felirat), gombfelirat. Kép nélkül a szöveg tölti ki a kártyát, link nélkül a gomb elmarad.
- **Kép:** a kiemelt hírhez fekvő, 1200 px széles; a többihez négyzetes vagy 4:3 arányú, legalább 600 px széles.
- Új hírlevélben három **mintahír** áll; amíg valamelyik nincs átírva vagy törölve, a program figyelmeztet.
- A blokk közös szövegei (címke, bevezető, „Minden hír” link) a *Tartalom* lépés **Hírek** csoportjában vannak. A `{hirszam}` változó a levélbe kerülő hírek száma.

## Akció, kampány (1.4.50)

Az **Akció (v12)** sablonnál a 3. lépés neve *Akció*: felül az akció mezői, alattuk a termékek.

- **Színvilág** – Black Friday, Karácsony, Tél, Tavasz, Nyár: a nyitó panel, a gombok és az árak színe. A hozzá illő borítóképet a *Tartalom* lépés **Borító** csoportjában lehet kiválasztani.
- **Kedvezmény és határidő** – a kedvezmény óriási betűkkel, a határidő színes sávban; a kuponkód szaggatott keretben. Ami üres, az kimarad.
- **Fő gomb és feltételek** – a gomb a nyitó panelen, a feltételek apró betűvel a levél alján.
- **Termékek** – mint a termékajánlóban, de nem kötelezők. Itt látszik az **Eredeti ár (áthúzva)** mező is; ha a cikk a cikktörzsben akciós, a felvételekor magától kitöltődik. Korábban felvett terméknél kézzel vagy a cikktörzsből való újrakitöltéssel adható meg.

## Tájékoztató, köszöntő (1.4.50)

A **Tájékoztató (v13)** sablon rövid, levélszerű üzenethez való, borítókép nélkül. A főcím a *Tartalom* lépés **Borító**, a szöveg a **Személyes levél** csoportjában van; a 3. lépésben (egyik sem kötelező):

- **A lényeg kiemelve** – egy mondat színes keretben.
- **Kis táblázat** – legfeljebb 8 sor, pl. nyitvatartás vagy határidők.
- **Gomb** és **Kép** – a kép a levél tetejére kerül, ünnepi köszöntőhöz ajánlott.

## Bejelentés, meghívó (1.4.50)

A **Bejelentés (v11)** sablon egyetlen témáról szól. A 3. lépés neve ilyenkor *Bejelentés*:

- **Fő gomb** – a felirata és a linkje; a főcím alatt és a levél végén, a záró mondat után jelenik meg. Link nélkül elmarad.
- **Esemény adatai** – időpont, helyszín, határidő narancs sávban a főcím alatt. Ha nem eseményről írsz, az *Ürítés* gombbal törölhetők, és a sáv elmarad.
- **Fontos pontok vagy program** – legfeljebb 5 számozott pont; az üresek kimaradnak.
- A főcím, a bevezető és a borítókép a *Tartalom* lépés **Borító** csoportjában van. A mintaszövegekre a program figyelmeztet.

### Új termék a cikktörzsből (1.2)

Több cikkszám egyszerre is beilleszthető a keresőbe (vesszővel, szóközzel vagy külön sorokban, például Excelből): a program megmutatja, mit talált, felsorolja a hiányzókat, és a *Mind hozzáadása* gombbal egyszerre felveszi őket; ami már a listában van, kimarad.

A *Termékek* lépés **Új termék** gombja a webshop friss cikktörzsében keres
(`https://energofish.hu/listak/feeds/wholesale/termekadatok_hu.xml`, kb. 12 400 cikk):

- **Keresés cikkszámra vagy névre** – kötőjel nélkül is (`10000327`), ékezet és kis-nagybetű nélkül, több szóval (`wizard crab`). A találatnál látszik a kép, a márka, a kategória, a kisker- és nagyker ár (akcióval), a készlet és a kifutó/kiárusítás jelölés; a már felvett cikkeket a lista jelzi.
- **Hozzáadás** gombbal, dupla kattintással vagy **Enterrel** kerül a termékek közé – egymás után több cikkszám is beírható, az ablak nyitva marad.
- **Kitöltött mezők:** cikkszám, cikknév, rövid leírás (a paraméterekből, pl. „12 cm · Red · Crab”, 30 karakterig), ár, akció („−23%, kifutó”), kép és gomb link. A beszúrás után **minden mező szabadon átírható**.
- **Beállítások az ablakban** (megjegyzi őket): ár – *kisker bruttó* (alap) / *nagyker nettó „+ áfa”* / üresen; előnyben részesített kép – *cikkkép* / nagy / kis / bélyegkép; gomb link – a *webshop termékoldala* vagy a *Haladó beállítások* mintája.
- **Képméret-váltó:** a termékkártyán a cikk összes kitöltött képe (bélyeg-, cikk-, kis, nagy és galériaképek) kis előnézettel és pixelmérettel látszik; egy kattintással cserélhető. Ha az előnyben részesített méret üres, a program a következő kitöltöttet választja. (A *cikkkép* és a *nagy kép* a változat saját képe, a többi a főtermék közös képe.)
- **Korábban felvett termékeknél** is működik: ha a cikkszám szerepel a cikktörzsben, megjelenik a képváltó és a *Kitöltés a cikktörzsből* gomb (az üres mezőket tölti ki).

A cikktörzs a gépre mentődik (`%APPDATA%\EnergofishHirlevel\cikktorzs\`, tömörítve): induláskor onnan azonnal kereshető, az ablak megnyitásakor pedig a program a szerverről csak akkor tölti le újra, ha ott változott. Ha a szerver épp nem érhető el, a legutóbb letöltött változatból keres. A cím az ablak alján (*Cikktörzs címe*) módosítható.

---

## Változók

A közös szövegekben (tárgy, megszólítás, levél, linkek…) használhatók, partnerenként cserélődnek:

| Változó | Érték |
|---|---|
| `{nev}` | partner neve |
| `{email}` | partner e-mail címe |
| `{ceg}` | cégnév |
| `{kepviselo}` | területi képviselő neve |
| `{kepviselo_email}`, `{kepviselo_telefon}`, `{terulet}` | a képviselő elérhetőségei |
| `{termekszam}` | a levélben szereplő termékek száma (pl. „{termekszam} termék”) |
| `{assets}` | a képtár (assets) webcíme |
| `{mezőnév}` | a partnertörzs további mezői (lásd a B2B partnertörzs fejezetét) |

Linkekben az értékek automatikusan URL-kódolódnak, pl. a kérdés válaszlinkje: `https://energofish.hu/kerdes/2026-10?valasz=feeder&partner={email}`.

---

## Kimenet

Minden generálás egy új, dátummal jelölt mappába kerül a kimeneti mappán belül:

```
2026-10-01_09-30_v1-sotet-lemez\
  attekinto.html          ← áttekintő: minden partner, egy kattintással megnyitható levelek
  kuldesi-lista.csv       ← e-mail, név, cég, képviselő, tárgy, fájl (Excelben megnyitható)
  tartalom.json           ← a felhasznált közös tartalom (archívum, újra betölthető)
  html\001_partner@cim.hu.html   ← a kész levelek, partnerenként
  eml\001_partner@cim.hu.eml     ← (ha kéred) Outlookban megnyitható, elküldhető piszkozat
  assets\                 ← (ha nincs megadva képtár-cím) a sablon képei
```

- A **HTML** fájlok a küldőrendszerbe (Mailchimp, SendGrid, saját rendszer…) tölthetők be.
- Az **EML** fájl dupla kattintással Outlookban nyílik meg, címzettel, tárggyal kitöltve, azonnal elküldhető (HTML + egyszerű szöveges változattal).
- A fájlnév mintája állítható (`{sorszam}`, `{email}`, `{nev}`, `{ceg}`, `{kepviselo}`).

### Kiküldés előtt: a képtár

A sablonok saját képei (logó, hullámok, mélységtérkép, alapértelmezett borító és portré) az [`assets/`](assets) mappában vannak. **Kiküldés előtt** ezt a mappát fel kell tölteni egy nyilvános https tárhelyre, és a címét megadni a *Tartalom → Alapadatok → Képtár (assets mappa) webcíme* mezőben. Amíg ez üres, a program a kimenet mellé másolja a képeket: helyben minden jól látszik, de a címzettnél nem.

---

## Sablonok

Beépítve a tervező három **reszponzív** sablonja (1.1-es változat, lásd [`docs/SABLON-CHANGELOG.md`](docs/SABLON-CHANGELOG.md)): asztali gépen 600 px, tableten középre igazítva, mobilon 2 oszlopos termékrács és egymás alá rendezett gombok. Az előnézetben asztali, tablet (768 px) és mobil (390 px) nézet is választható.

A sablonok a tervezői formátumot követik ([`docs/MEZOK-ES-GENERATOR.md`](docs/MEZOK-ES-GENERATOR.md), `{{kulcs}}` helyőrzők). A program betöltéskor kiegészíti őket; alapesetben a kimenet **bájtra azonos** a tervezői előnézettel (ezt teszt ellenőrzi):

- a fix terméktéglák helyett 1–12 termék (Outlookban is a sablon oszlopszámával);
- **képviselő fotója** kör alakban, narancs kerettel; ha nincs fotó, a monogram;
- a telefon- és e-mail-gomb, a „teljes ajánlat” link, a webes verzió linkje és a közösségi ikonok üres érték esetén elmaradnak;
- kérdés-blokkos (hozzáadott) sablon: az „Egy kérdés” csoport csak ilyen sablonnál jelenik meg; üres kérdésnél a blokk elmarad, a preheaderhez automatikusan hozzáfűzi a „Plusz egy kérdés.” szöveget.

### Új sablon hozzáadása (1.1)

![Sablonválasztó élő bélyegképekkel és a „Sablon hozzáadása” kártyával](docs/kepernyo-sablonok.png)

*Generálás → Sablon → Sablon hozzáadása* (vagy a menüből, vagy egyszerűen az ablakba húzva):

- **egy `.html` sablon** a tervezői formátumban, vagy
- **a tervezőtől kapott `.zip` csomag** – a benne lévő összes sablont felveszi (a kitöltött előnézeteket kihagyja), a saját képeikkel együtt.

A program ellenőrzi a sablont: ismeretlen `{{mezőt}}` használó fájlt nem vesz fel, a hiányzó képeket és a nem átalakítható részeket (pl. nem szabványos termékrács → fix termékhelyek) jelzi, és megméri, reszponzív-e a mobilos stílust nem ismerő levelezőkben is (kártyán: „reszponzív” / „nem minden levelezőben reszponzív”). A hozzáadott sablonok a gépen maradnak (`%APPDATA%\EnergofishHirlevel\sablonok\`), átnevezhetők és törölhetők.

**A beépített sablonok frissítése:** ha a tervező egy beépített sablon új változatát küldi, ugyanazzal a fájlnévvel (pl. `v1-sotet-lemez.html`) hozzáadva lecseréli a beépítettet – nem kell új program. A frissített változat törlésével az eredeti tér vissza. Ha egy új programverzió új beépített sablonokat hoz, a korábban kézzel hozzáadott, eltérő felülíró változatok „(korábbi hozzáadott változat)” néven külön sablonként megmaradnak, és az új beépített érvényes.

**Sablonszabályok a tervezőnek:** `docs/RESZPONZIV-SZABALYOK.md` (stílus nélkül is reszponzív felépítés, csak világos megjelenés) és `docs/EXPORT-SZABALYOK.md` (ZIP-csomag szerkezete). A beépített sablonok ezek szerint készültek; az app csak kitölti őket, a HTML felépítéséhez nem nyúl.

> Saját képet (`{{assets.base}}/sajat-kep.png`) használó sablonnál a képet is fel kell tölteni a képtár webcímére. A program a kimenetbe is kimásolja.

---

## Változások

A verziószám a kiadás száma (`v1.4.<build>`): ugyanez látszik a programban, a kiadás címében és a Windows-fájltulajdonságokban. (A régebbi, 1.4.1–1.4.15 belső számokat ez a lista már a kiadás számával mutatja.)

**1.4.51** – **Automatikus VPN:** a program induláskor az OpenVPN GUI-val magától kapcsolódik a céges VPN-hez, amelyen át a képtár (FTP) elérhető, és FTP-feltöltés előtt visszakapcsolja, ha közben megszakadt. Az állapotot a fejléc VPN gombja mutatja; a Beállítások › VPN részben kikapcsolható, másik profil választható, és kérhető a bontás kilépéskor. A VPN jelszavát a program nem látja. Biztonságosabb küldés, gyorsabb termékfelvétel. **Mintaszöveg-őr:** a program jelzi, ha a tárgy, a főcím, a levél szövege, a termékek vagy a lábléc címe még a gyári minta; teszteknél figyelmeztet, éles küldésnél tilt. Ami szándékos, az „Így jó” gombbal elfogadható (a helyőrzős lábléc nem). **Ellenőrzés:** ha a levél vagy a küldési beállítás az Ellenőrzés óta megváltozott, újra kell ellenőrizni – eddig a módosított levél a régi ellenőrzéssel is kimehetett. **Éles küldés előtt összefoglaló:** tárgy, típus, partnerek, címzettek, nyitott figyelmeztetések, és hogy ment-e belső teszt pontosan ebből a levélből. **Több cikkszám egyszerre:** a termékkeresőbe Excelből vagy e-mailből beillesztett lista egy gombbal felvehető, a hiányzókat felsorolja. **Kampányok:** a másolat saját küldési nevet kap (eddig az eredetiét örökölte, és mindenki „már elküldve” lett), a beírt, még nem használt küldési név is mentődik. Kisebb javítások: az Éles mód induláskor nincs kiválasztva, rövidebb levélre váltva nem marad üres hely az előnézet alján, az Adatok kártyáin nem törnek ketté a szavak; ha mentés közben más program (pl. vírusirtó) olvassa a fájlt, a mentés nem vész el, és az időzített küldés nem marad „folyamatban” állapotban; a kiküldött kampány újranyitva is megőrzi a küldési nevét, így senki nem kapja meg kétszer; az ellenőrzés közben végzett módosítás után újra kell ellenőrizni.

**1.4.50** – **A hírlevél típusa az első lépésben:** az *Adatok* lépés tetején választható, mit készítesz: *Termékajánló* (az eddigi, cikkes levél), *Akció, kampány*, *Hírek*, *Bejelentés, meghívó* vagy *Tájékoztató*. A lépések sorrendje ugyanaz, a 3. lépés és a mezők a típushoz igazodnak; az előnézet feletti választó és a Generálás lépés a típus sablonjait mutatja. **Új sablon: Tájékoztató (v13)** – rövid, levélszerű üzenet kiemelt lényeggel, kis táblázattal (pl. ünnepi nyitvatartás) és nem kötelező képpel, köszöntőnek is. **Új sablon: Akció (v12)** – nagy kedvezmény, határidősáv, kuponkód, feltételek és öt választható színvilág (Black Friday, karácsony, tél, tavasz, nyár); a termékeknél áthúzott eredeti ár, amelyet akciós cikknél a cikktörzsből a program tölt ki. Termékek nélkül is küldhető. **Új sablon: Bejelentés (v11)** – egyetlen téma nagy főcímmel és egy gombbal; meghívóhoz időpont, helyszín, jelentkezési határidő és program. **Új sablon: Hírek (v10)** – csak hírekből álló levél, termékek nélkül, a Sötét lemez stílusában: egy kiemelt hír nagy képpel, alatta a többi kártyán. Ennél a sablonnál a 3. lépés neve *Hírek*: legfeljebb 8 hír vehető fel (cím, szöveg, kép, link, rovat, gombfelirat), sorba rendezhető, kikapcsolható; kép és link nélkül is működik. Termék ilyenkor nem kell a generáláshoz és a küldéshez, a felvett termékek megmaradnak a termékes sablonokhoz. A hírek a kampányokba, az időzített küldésbe és az átvitelbe is bekerülnek. A Tartalom lépés csak azokat a mezőket mutatja, amelyeket a választott sablon használ. **Megjelenés:** mind a kilenc sablon új, részletes reszponzivitásteszten ment át (24 192 nézet, 4 böngésző, a stílusokat eldobó androidos levelezők utánzásával). Javítva a klasszikus Outlookban a megnyúló képek, a lapos gombok és a hiányzó térközök, a keskeny telefonon kilógó fejléc, a levelet szétfeszítő hosszú szavak, és a 641–647 px-es kijelzőn a kétoszlopos termékrács.

**1.4.49** – **Küldés:** ha a Postmark szerverhibát (5xx) ad, a küldés azonnal megáll, és a program nem küldi újra magától a köteget – eddig ötször újrapróbálta, és ha a Postmark a hiba ellenére átvette a leveleket, a partnerek kétszer kaphatták meg. Az érintett levelek „bizonytalan” jelölést kapnak; ha a Postmark *Activity* oldalán látszik, hogy nem mentek ki, az Ellenőrzés eredménye kártya új gombjával újraküldhetők. **Partnerek:** a listában kézzel kivett partnereket a program megjegyzi: újraindítás, frissítés és a kampány újranyitása után is kivéve maradnak (a fájlokba e-mail cím nem kerül, csak annak kivonata). Másik halmaz betöltésekor mindenki kijelölt.

**1.4.48** – Javítások, amelyeket a 145 lépésesre bővített felületi tesztsor talált. **Küldés:** ha az ellenőrzés és a küldés között valaki leiratkozott, az újraellenőrzés után egy kézzel kivett partner is levelet kaphatott – a kijelölést a program most e-mail cím szerint követi (küldés, időzítés, generálás, levélméret). **Kijelölés:** a képviselőfotó mentése és a partnertörzs kézi frissítése nem jelöli vissza a kivett partnereket. **Időzítés:** az elmaradt küldést a program induláskor rögtön kiírja; a felajánlott időpont mindig elfogadható. A megszakított küldés üzenete „Megszakítva” (nem „Kész”). **Partnerhalmaz:** célcsoport-váltáskor nem jelenhet meg az előző célcsoport adata, és a megszólítás beállítása nem vész el. **Ablakok:** az Esc mindig csak a legfelső ablakot zárja be, a dupla kattintás nem nyit két ablakot, nem ad hozzá többször és nem töröl két terméket; szövegkijelölés közben nem záródik be az ablak. Kis képernyőn (1024 px alatt is) minden gomb elérhető.

**1.4.47** – Felületi (UI) tesztek: a program teljes felületét egy böngésző kattintja végig minden lépésen, hamis külső szolgáltatásokkal (`uitest/`), és a kiadó szkript minden kiadás előtt lefuttatja. Javítva: a Küldés lépés Ellenőrzés gombja elakadt (JavaScript-hiba), ha minden kép rendben volt.

**1.4.46** – Állapot-ellenőrzés: a jelentésben (a felületen és a PDF-ben is) ott vannak a vizsgált pontos címek és a „Használt címek” összesítő (a partnertörzs tokenje rövidítve); a PDF-készítés megbízhatóbb (ideiglenes helyre nyomtat, a régi fej nélküli móddal is próbálkozik, a hibát a naplóba írja), és ha mégsem sikerül, a jelentés HTML-ben mentődik. Új önteszt: `-pdfteszt <fájl>`. Felhasználói dokumentáció 1.5.

**1.4.45** – **Állapot-ellenőrzés** (Beállítások › Állapot-ellenőrzés, a ⋮ menüből is): egy gombnyomással megvizsgálja a partnertörzs-forrásokat (célcsoportonként), mind a hét cikktörzset, a képtár webcímét, az FTP-t és a Postmarkot, és kiírja, mi nem elérhető, mi hibás, és hol változott a formátum (új vagy hiányzó mezők, más szerkezet, gyanúsan kevés partner vagy cikk). Semmit nem módosít; a jelentés PDF-be menthető. A Kampányok ablakban és a Beállítások leírásaiban a szövegek nem törnek szó közepén. Felhasználói dokumentáció 1.4.

**1.4.44** – **Kampányok:** a fejléc Kampány gombjával a mostani munka (közös tartalom, termékek, sablon, partnerhalmaz a feltételeivel, a küldés kampányneve) néven menthető, később újranyitható, duplikálható, átnevezhető és törölhető. **Levélméret (Gmail-levágás):** az Ellenőrzés lépésben partnerenként lemérhető a kész levél mérete; a 100 KB fölötti (a Gmail által levágott) és a határhoz közeli levelek listája előnézet-ugrással; a generálás és a küldés előtti ellenőrzés is figyelmeztet, a partnerek nevével. **Az Excel-bemenet kikerült:** a partnerek csak a B2B partnertörzsből, a termékek a cikktörzsből („Új termék”) jönnek; megszűnt az Excel betöltése, a minta Excel, az Import Excel beállítás és a parancssori `-batch -excel` mód. A kiadás mostantól helyben készül (`release.ps1`), és a forráskód zip-ben is mellékelve van.

**1.4.43** – Képviselőfotók PNG-ben: a fotó alapból `<képtár webcíme>/<monogram kisbetűvel>.png` (pl. GÁL → `gal.png`), mert a PNG-t minden levelező, az asztali Outlook is megjeleníti; a programból feltöltött fotó is PNG-ként mentődik. (A korábban feltöltött fotók PNG párja már megvan, azok továbbra is működnek.) A Képviselő-fotók ablakban képviselőnként **Képtár…** gomb: a képtár (assets mappa) bármelyik képe választható fotónak – azonnal és véglegesen megjegyezve ezen a gépen (a beállításokban; az *Átvitel másik gépre* fájlba is bekerül), amíg az **Alapértelmezett** gombbal vissza nem állítod.

**1.4.42** – **Beállítások átvitele másik gépre** (Beállítások › Átvitel másik gépre): minden beállítás – a Postmark-tokenekkel, az FTP-jelszóval, a partnertörzs-források linkjeivel, a hozzáadott sablonokkal, a képviselőfotókkal és a leiratkozólistával együtt – egyetlen, jelszóval titkosított `.efbeall` fájlba exportálható, és egy másik gépen (pl. a területi képviselőén) egy lépésben importálható. Részletek a Beállítások fejezetben.

**1.4.41** – Új beépített sablonok (tervezői csomag 1.13/1.14): **v1 Sötét lemez**, **v2 Waterside**, **v6 Ősz (avar)**, **v6t Tél** és **v9 Kiárusítás**. Mindegyik stílus nélkül is reszponzív: asztalon 3 oszlop, telefonon 1 oszlop, és a levél semmilyen levelezőben nem lóg ki (Gmail céges fiókkal, Outlook web / új Outlook keskeny panelben, Outlook mobil, Thunderbird). Csak világos megjelenésűek. Az asztali kinézet nem változott. Mind az öt sablonon lefutott az 50 szimulált nézet (telefon stílussal / stílus nélkül 375 és 320 px, keskeny Outlook-panel, calc nélkül, asztal 600–800 px), és az app kitöltése betűre egyezik a tervező előnézetével. **Az app már nem módosítja a levél felépítését** (kikerült a termékrács- és gombjavítás); a „csak világos” jelölést is csak a régi, nem szabály szerinti hozzáadott sablonokra teszi rá. A korábban kézzel hozzáadott, eltérő v1/v2/v6/Tél/Kiárusítás változatok „(korábbi hozzáadott változat)” néven megmaradnak. Új képek: `tel-*.png`, `kiar-*.png` és a két minta-borítókép. Dokumentáció: `docs/RESZPONZIV-SZABALYOK.md`, `docs/EXPORT-SZABALYOK.md`.

**1.4.40** – Reszponzivitás-ellenőrzés. Az előnézetben két új nézet: **„Telefon, stílus nélkül”** (mint a Gmail alkalmazás céges / nem Google-fiókkal) és **„Outlook, keskeny panel”** (Outlook web / új Outlook keskeny olvasópanelben, Outlook mobil, Thunderbird: nincs média-lekérdezés és calc()). Mindkettő megméri, kilóg-e a levél, és egymás alá kerülnek-e a termékek. A sablonok kártyáján „reszponzív” / „nem minden levelezőben reszponzív” jelzés látszik (részletek a jelzés fölé húzva), és sablon hozzáadásakor az eredményablak is kiírja. A sablonok átdolgozásához a tervezőnek szóló utasítás: `docs/CLAUDE-DESIGN-RESZPONZIV-PROMPT.md` (a sablon maga legyen stílus nélkül is reszponzív; az app csak kitölt). A mostani elrendezés-javítások (termékrács, képviselőgombok) a szabály szerinti sablonokat nem módosítják, és az új sablonok beépítésekor kikerülnek.

**1.4.39** – Csak világos megjelenés: a generált, kiküldött és előnézeti levél „csak világos” jelölést kap (`color-scheme: light only`, minden sablonnál, a hozzáadottaknál is), így sötét módú telefonon az Apple Mail, a Thunderbird, a Samsung Email és az Outlook egy része nem színezi át. A Gmail alkalmazás ezt a jelölést nem veszi figyelembe, ott sötét módban továbbra is átszínez. A kézbesítést és a spamszűrést nem érinti.

**1.4.38** – Frissített beépített sablonok (tervezői csomag 1.3/1.4): a **v1 Sötét lemez** és a **v2 Waterside** új változata (telefonon a termékek egymás alatt, balra kép, jobbra adatok; a fix magasságok mobilon megszűnnek), és új beépített sablon a **v6 Ősz (avar)** (őszi színek, levél ikonok, eredeti színű közösségi ikonok; a v1 mezőivel). Az új képek (`osz-*.png`, `social-*.png`) a beépített képtárba kerültek, FTP-feltöltésnél automatikusan felmennek. Ha a V6-ot korábban kézzel hozzáadtad, az a beépítettet „frissített változatként” felülírja; törölve a beépített marad. A képviselő gombsora (telefon + e-mail) a `<style>` blokkot eldobó levelezőkben is egymás alá kerül, így a hosszú e-mail-cím nem tolja ki a levelet a telefon képernyőjéből.

**1.4.37** – A termékek keskeny helyen (telefon, Thunderbird keskeny olvasópanel) most már a sablon teljes szélességét kitöltik, nem a 177 px-es asztali szélességgel állnak egymás alatt. A téglák szélessége a rendelkezésre álló helyhez igazodik („Fab Four” technika): ha a rács 480 px-nél keskenyebb, egy termék tölt ki egy sort, egyébként soronként 3 termék marad, mint eddig. Ehhez sem a `<style>` blokk, sem média-lekérdezés nem kell. Asztali nézetben és Outlookban a levél változatlan.

**1.4.36** – Telefonos megjelenés a kész levélben: a termékek a `<style>` blokkot eldobó levelezőkben is (pl. Gmail alkalmazás céges / nem Gmailes fiókkal, több Android-levelező) egymás alá kerülnek. Eddig ott soronként három keskeny, egymásra csúszó oszlop maradt, mert a mobilos elrendezés csak a sablon média-lekérdezéseiből jött. A generált HTML-ben, a teszt- és éles küldésben és az előnézetben a terméktéglák mostantól „rugalmasak” (legfeljebb 177 px szélesek, és ha nem férnek el, maguktól új sorba törnek); asztali nézetben és Outlookban a levél változatlan. A sablonokat nem kell újra exportálni.

**1.4.35** – Külföldi cikktörzsek: a név nélküli cikkek (a valódi fájlokban pl. a szlováknál 29%, a csehnél 20%) a főtermék nevét és a változat méretét / kiszerelését / színét kapják cikknévként (pl. „MUSTAD KAIJU … HÁČEK 8/0”), így a Cikk / Főtermék váltó náluk is működik; ha a két név azonos, a váltó egy gombot mutat. Beállítások › Cikktörzs: országonként saját cikktörzs-cím adható meg (az „Új termék” ablak „Cikktörzs címe” sora az épp használt országra vonatkozik).

**1.4.34** – Országonkénti cikktörzs: a magyar mellett az osztrák, cseh, szlovák, nemzetközi (EN), román és spanyol cikktörzs (`termekadatok_<kód>.xml`). Hogy melyikben keres az „Új termék” ablak, azt a betöltött partnerhalmaz célcsoportja dönti el (AT/DE → at, CZ → cz, SK → sk, COM/RS → en, RO → ro, ES → es; Excel-partnerlistánál a magyar), kézzel is átállítható. A külföldi cikktörzsek angol mezőnevűek (`<Product>`, `Item_codeK`, `Wholesale_net_price` …) és tizedesvesszős árúak – a program mindkét szerkezetet olvassa. Az ár az ország pénznemében jelenik meg (Ft, €, Kč, lei – felülírható), a nettó ár az ország ÁFA-feliratával; külföldi cikknél az akció csak a százalék. Minden ország cikktörzse külön mentődik a gépre. Az EN cikktörzs nem létező `energofish.en` linkjeit a program `energofish.com`-ra javítja.

**1.4.33** – Partnerhalmaz: a keresőmező nem veszít el karaktereket gépelés közben (eddig a találatok frissülésekor a mező a korábbi keresőszöveget kapta vissza, és a közben begépelt betűk elvesztek).

**1.4.32** –
- **Időzített küldés** (Küldés lépés, „Időzítés…”): ellenőrzés után megadható a kiküldés időpontja (legfeljebb 31 nappal előre). A beütemezéskori tartalom, termékek, sablon és címzettek rögzülnek; az időpontban a program frissíti a partnertörzset, feltölti a képeket, újra ellenőriz, és csak hibátlan állapotban küld. A programnak futnia kell (amíg az időzítés vár, Windowson nem engedi elaludni a gépet); ha az időpontban nem futott, a küldés később sem indul el magától („elmaradt”).
- **A személyes levelet a területi képviselő írja alá** (Tartalom › Személyes levél, kapcsoló): az aláíró neve, beosztása („Beosztás, ha a képviselő írja alá”) és fotója partnerenként a képviselőé; képviselő nélküli partnernél a közös aláíró marad.
- **Képtár-böngésző**: a képmezők (borítókép, aláíró portréja, termékkép) melletti „Képtár…” gombbal a webes assets mappa (FTP) és a csak helyben meglévő képek közül lehet választani; a kép `{assets}/…` formában kerül a mezőbe.
- A B2B partnereknél a képviselő neve alatt nem jelenik meg a partner megyéje (a `{terulet}` változó megmarad).

**1.4.31** – Képviselő-fotók feltöltése a programból: a Képviselő-fotók ablakban a „Fotó…” gombbal (vagy a képet a sorra húzva) a program négyzetesre vágja, 192×192 px-re méretezi, `<monogram>.webp` néven (PNG párral) a saját képek mappájába menti, és ha az FTP be van állítva, azonnal feltölti. Outlook-barát képek (FTP-beállítások, alapból bekapcsolva): az asztali Outlook nem mutatja a WEBP-t, ezért feltöltéskor minden WEBP mellé PNG pár készül, és a levélben a webes képtárra mutató WEBP képek helyett a PNG szerepel; a képellenőrzés is ezt nézi.

**1.4.30** – Előnézet: a sablon képei mindig a program helyi képeiből jönnek (beépített képtár, hozzáadott sablonok képei, saját képek mappája), így egy új, még fel nem töltött sablon (pl. v6 Ősz) sem esik szét; ami helyben nincs meg (pl. képviselő-fotó), az a webes képtárból töltődik. A feltöltöttséget továbbra is a képellenőrzés és a küldés előtti ellenőrzés vizsgálja.

**1.4.29** – Képviselő-fotók: a fájlnév mindig ékezet nélküli kisbetűs monogram (pl. GÁL → `gal.webp`).

**1.4.28** – Képviselő-fotók a képtárból: a B2B partnerek képviselőjének fotója alapból `<képtár webcíme>/<monogram kisbetűvel>.webp` (pl. ZSO → `zso.webp`); a Képviselő-fotók ablakban megadott kézi link felülírja. A képellenőrzés (Ellenőrzés lépés és a küldés előtti ellenőrzés) képviselőnként, fájlnévvel jelzi a hiányzó fotót; éles küldésnél ez blokkoló hiba.

**1.4.27** – A v4 Partnerjelentés (kérdés-blokkos) sablon kikerült a beépített sablonok közül, és vele a Közös tartalom „Egy kérdés” csoportja is; az alapértelmezett sablon a v1 Sötét lemez (a v4-et használóknál is erre áll át). A kérdés-blokk kezelése a hozzáadott sablonokhoz megmaradt: ilyen sablonnál a csoport újra megjelenik.

**1.4.26** – Termékek: „Automatikus bejelentkezés a linkekben” kapcsoló. Bekapcsolva a saját (energofish) domainre mutató termék- és „teljes ajánlat” linkek legvégére a B2B partner tokenje kerül (`&v=<Token>`, a UTM-paraméterek után), így a partner belépve érkezik a weboldalra. Token nélküli partnernél kimarad; a leiratkozó, a közösségi és a külső linkekre nem kerül. Az előnézetben és a teszt küldésekben helyettesítő áll a valódi token helyett.

**1.4.25** – Termékek: a cikktörzsből jött cikkek kártyáján lenyitható „Cikk / Főtermék” fül – cikkenként átrakható a név (Fotermek), az azonosító (Fotermek id) és a gomb link (Termek_link) a főtermékre, és vissza.

**1.4.24** – Az FTP és a Postmark beállítások ablaka a fejlécben X gombbal (és Esc billentyűvel) is bezárható; kis képernyőn a gombsor mindig látszik, a tartalom görgethető.

**1.4.23** – FTP: ha a szerver nem engedi a titkosított adatkapcsolatot (425 – pl. ProFTPD, amely a TLS-munkamenet újrahasználatát kéri), automatikus módban a program magától TLS 1.2-vel, majd titkosítás nélkül próbálkozik, és kiírja, melyikkel sikerült.

**1.4.22** – képtár feltöltése FTP-re (FTPS-sel is): beállító ablak titkosított jelszóval, a sablonok képei és saját képek feltöltése, a már fent lévő fájlok kihagyása, a képtár webcímének beállítása és ellenőrzése, automatikus feltöltés a küldés előtti ellenőrzésnél.

**1.4.21** – a Webgalamb export beolvasása robusztus: lista és számozott kulcsú objektum (lyukakkal, numerikus sorrendben), BOM, burkoló objektum; csak az e-mail cím kötelező, a hiányzó / null / számként érkező mezők nem okoznak hibát; magyar hibaüzenetek sor- és oszlopszámmal; az Ellenőrzés lépésben a beolvasás formátuma és a duplikált címek (melyik rekord maradt ki).

**1.4** – 6. lépés: **Küldés Postmarkon** – négy mód (validálás, sandbox, belső teszt, éles), küldés előtti ellenőrzés (stream-beállítás, letiltott címek, leiratkozottak, képek, méret), kötegelt küldés újrapróbálással, levelenkénti hibakezelés, CSV-napló a dupla küldés ellen, visszajelzések exportja; titkosított tokenek.

**1.3.18** – a cseh célcsoport térképe újra csak Csehország (a helyes forrással a cseh kerületek jönnek).

**1.3.17** – a spanyol („KÖZÖSSÉG - TARTOMÁNY”) Megye-értékek is a térképre kerülnek; a B2B COM célcsoportnál forgó földgömb ráközelítéssel.

**1.3.16** – országtérkép a partnerválasztóban: kattintással szűrhető megyék, a szűrés kiemelve a térképen és a betöltött halmaz kártyáján, mind a 9 célcsoporthoz.

**1.3** – partnerek a B2B partnertörzsből: célcsoport (ország) választás, összetett partnerhalmaz (képviselő, besorolás, partnerbolt, megye, bizományos, belső címek, feliratkozás dátuma, keresés, egyenkénti kizárás, „kivéve”), mentett halmazok, helyi adatbázis szinkronnal (új / frissített / leiratkozott → inaktív, biztonsági zár), frissítés minden generálás előtt, a partnerek saját leiratkozó linkje a láblécben, képviselő-fotók monogramonként, titkosított tokenek.

**1.2** – „Új termék” a friss cikktörzsből: keresés cikkszámra vagy névre, a mezők kitöltése (ár, leírás, akció, kép, link), képméret-váltó a termékkártyán, kitöltés cikkszám alapján; a cikktörzs helyi tárolása és feltételes frissítése.

**1.1** – reszponzív sablonok (mobil + tablet); új sablonok hozzáadása és mentése (.html vagy .zip), a beépítettek frissítése fájlból; tablet előnézet; élő bélyegképek a sablonválasztóban; több e-mail cím egy partnercellában.

**1.0** – első kiadás.

---

## Hibaelhárítás

| Jelenség | Megoldás |
|---|---|
| Képtár (FTP): „a VPN nincs kapcsolódva” | Kattints fent a **VPN** gombra. Ha az OpenVPN ablaka jelszót vagy kódot kér, ott add meg. Ha a gomb nem látszik: Beállítások › VPN › *Automatikus kapcsolódás*; ha ez a rész sincs meg, a gépen nincs OpenVPN GUI vagy VPN-profil. |
| SmartScreen figyelmeztetés | *További információ → Futtatás mindenképp.* |
| FTP: „425 Unable to build data connection: Operation not permitted” | A szerver (pl. ProFTPD) a titkosított adatkapcsolatnál a TLS-munkamenet újrahasználatát kéri. *Titkosítás: Automatikus* mellett a program magától titkosítás nélkül tölt fel (és kiírja); titkosítva csak akkor megy, ha a tárhelyszolgáltató bekapcsolja a „TLSOptions NoSessionReuseRequired” beállítást. |
| FTP: „a szerver TLS-tanúsítványa nem ellenőrizhető” | IP címmel vagy saját aláírású tanúsítvánnyal csatlakozva kapcsold ki a *Tanúsítvány ellenőrzése* beállítást (a kapcsolat titkosított marad). |
| FTP: a feltöltés kész, de „a webcím valószínűleg nem a feltöltési mappára mutat” | A *Képtár webcíme* és a *mappa a szerveren* nem ugyanaz a hely – pl. a mappa elejéről hiányzik vagy fölösleges a `/public_html`. |
| A partnertörzs nem tölthető be / „ismeretlen szerkezetű” JSON | A Webgalamb export lehet lista vagy számozott objektum, az app mindkettőt kezeli. Ha mégis hibát jelez, a hibaüzenet megmondja a fájlnevet és a hiba sorát, oszlopát (pl. csonka letöltés, HTML hibaoldal érvénytelen token miatt). |
| Küldés: „érvénytelen vagy hiányzó API token” | A *Postmark beállítások*ban a szerver *Server API token*jét add meg (nem az Account tokent). |
| Küldés: „a fiók még teszt módban van…” | A Postmark fiók jóváhagyásáig csak `@energofish.hu` címekre lehet küldeni (Belső teszt). |
| Éles küldés tiltva: leiratkozás-kezelés „Postmark” | A Postmarkban a broadcast streamen kapcsold be a „Manage unsubscribes on your own” beállítást (a fiók jóváhagyása után). |
| „bizonytalan” levelek a küldési naplóban | A kapcsolat a küldés közben szakadt meg, vagy a Postmark szerverhibát adott; a program ezeket magától nem küldi újra. Nézd meg a Postmark *Activity* oldalán, hogy kimentek-e. Ha nem: *Ellenőrzés*, majd a „… bizonytalan levél nem ment ki…” gomb, és újra küldhetők. |
| „Nem sikerült létrehozni az adatkönyvtárat” (Microsoft Edge), értelmetlen nevű mappák a program mellett, csak rendszergazdaként indul | A korábbi változatok hibája volt (a WebView2 adatmappa útvonala sérülhetett). Töltsd le a legfrissebb kiadást, a program mellett keletkezett furcsa nevű mappákat pedig nyugodtan töröld. Rendszergazdai jog nem kell. Ha mégis előjönne, a `naplo.txt` „WebView2 … betöltő … adatmappa” sora segít a hiba azonosításában. |
| Böngészőben nyílik meg ablak helyett | Hiányzik a WebView2: [telepíthető a Microsofttól](https://developer.microsoft.com/microsoft-edge/webview2/), de böngészőben is minden működik. Kilépés: jobb felső menü → *Kilépés a programból*. |
| A termékképek nem látszanak | Az *Ellenőrzés → Képek ellenőrzése* megmutatja, melyik link rossz. |
| Üres, szétesett felület (pl. hibás betöltött adat után) | Jobb felső **⋮** menü → *Visszaállítás alapállapotba…*, vagy a megjelenő helyreállító panel gombjai. Ha a program el sem indul: `EnergofishHirlevel.exe -alaphelyzet` (a régi beállítások másolatként megmaradnak). |
| „Gyanúsan kevés partner” a partnertörzs frissítésekor | Az export a jelenlegi aktívak 80%-ánál kevesebbet adott, ezért a program nem inaktivált senkit. Ha tényleg ennyien maradtak, a figyelmeztetésben kényszeríthető. |
| „A szerver válasza HTTP 403” a partnertörzsnél | A célcsoport tokenje érvénytelen vagy lejárt: *Források…* → új token. |
| „A cikktörzs nem érhető el” | Internetkapcsolat vagy tűzfal/proxy; a hibaüzenet megmondja az okát. Ha korábban már letöltődött, a mentett változatból lehet keresni; terméket kézzel is fel lehet venni. |

Beállítások és napló: `%APPDATA%\EnergofishHirlevel\` (`beallitasok.json`, `naplo.txt`) – a program menüjéből is megnyitható.

---

## Parancssor (haladóknak)

`-bongeszo`: saját ablak helyett böngészőben nyílik meg. `-feedteszt [-feed <cím>]`: letölti és feldolgozza a cikktörzset, statisztikát és mintákat ír (a CI is ezzel ellenőrzi az élő feedet). `-pdfteszt <fájl.pdf>`: állapot-ellenőrzés a mentett beállításokkal, és a jelentés PDF-be (a kiadó szkript is lefuttatja). `-partnerteszt B2B_HU`: a partnertörzs élő exportjának ellenőrzése (a token csak a `WEBGALAMB_TOKEN_B2B_HU` környezeti változóból jöhet; a kimenetben csak darabszámok vannak). A helyi kiadó szkript (`release.ps1`) is lefuttatja, ha a `WEBGALAMB_TOKEN_B2B_HU` környezeti változó be van állítva. (A korábbi `-batch -excel …` mód 1.4.44-ben kikerült.)

---

## Fejlesztőknek

Go 1.25+, külső futtatókörnyezet nélkül; a felület beágyazott HTML/CSS/JS (Open Sans betűkészlettel), Windowson WebView2 ablakban.

```
./build.sh 1.4.44       # tesztek + dist/EnergofishHirlevel.exe (Linuxról is fordítható)
./release.ps1 -NoPublish  # helyi kiadás próbája: tesztek, exe, öntesztek, UI-tesztek (közzététel nélkül)
node uitest/run.js <exe>  # csak a felületi tesztek (lásd uitest/README.md)
go test ./...           # egység- és API-tesztek
go run . -bongeszo      # fejlesztői futtatás böngészőben
```

| Hely | Tartalom |
|---|---|
| `main.go`, `app.go` | indítás, helyi HTTP API (csak 127.0.0.1, tokennel védve) |
| `platform_windows.go` | WebView2 ablak, natív fájlválasztók, DPI-kezelés |
| `internal/hirlevel/` | sablonmotor és -átalakító, sablontár, cikktörzs (feed) feldolgozó és keresés, B2B partnertörzs (szinkron, szűrés), validálás, generálás (HTML, EML, CSV) |
| `web/` | a felület |
| `sablonok/`, `assets/` | a tervező nyers (reszponzív) sablonjai és képeik; átalakítás betöltéskor |
| `demo/`, `tools/minta_excel.py` | az önteszt demóadatai (minta-partnerlista) és előállító szkriptje |
| `web/terkepek.json`, `tools/terkepek.py` | a partnerválasztó országtérképei és a földgömb adatai, előállító szkriptjük (Natural Earth közkincs adatokból, mapshaperrel egyszerűsítve; a párosítás: `internal/hirlevel/maps.go`) |
| `app_ftp.go`, `internal/hirlevel/ftpsync.go` | képtár feltöltése FTP-re: beállítások, kapcsolat (github.com/jlaffaye/ftp), a feltöltendő fájlok és a hiányzók feltöltése |
| `web/vendor/` | d3-geo és d3-array (ISC-licenc, `LICENSE-d3.txt`) a földgömb vetítéséhez |
| `app_postmark.go`, `internal/hirlevel/postmark.go`, `send.go` | Postmark-küldés: beállítások és API, a Postmark REST kliens (újrapróbálás, hibakódok), a küldési terv (UTM, leiratkozó fejlécek, kizárások), kötegelés és napló |
| `winres/` | ikon, manifest, verzióinfó (`go-winres make --in winres/winres.json --out rsrc`) |

A `.github/workflows/windows-build.yml` minden pushnál Windows gépen fordít, lefuttatja a teszteket, az öntesztet és egy valódi WebView2-ablakos tesztet, az exe-t pedig letölthető artefaktként csatolja.
