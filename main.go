// Energofish Partnerhírlevél-generátor
//
// Excel-partnerlistából és a programban megadott közös tartalomból partnerenként
// legenerálja a hírlevelet a tervezett sablonok (v1, v2) valamelyikével.
package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	h "energofish/hirlevel/internal/hirlevel"
)

var version = "1.4.51"

const appTitle = "Energofish Partnerhírlevél-generátor"

func main() {
	var (
		port     = flag.Int("port", 0, "a helyi szerver portja (0 = automatikus)")
		browser  = flag.Bool("bongeszo", false, "saját ablak helyett a böngészőben nyílik meg")
		noOpen   = flag.Bool("nem-nyit", false, "nem nyit ablakot, csak kiírja a címet (fejlesztéshez)")
		debug    = flag.Bool("debug", false, "fejlesztői eszközök engedélyezése")
		cfgDir   = flag.String("beallitasok", "", "a beállítások mappája (alapból a felhasználói AppData)")
		selftest = flag.Bool("onteszt", false, "beépített önteszt (CI)")
		smoke    = flag.Bool("fustteszt", false, "ablak-teszt: megnyitja a felületet, majd kilép (CI)")
		feedtest = flag.Bool("feedteszt", false, "az élő cikktörzs letöltése és feldolgozása, statisztikával (CI)")
		feedURL  = flag.String("feed", "", "feedteszt: a cikktörzs címe (üresen az alapértelmezett)")
		reset    = flag.Bool("alaphelyzet", false, "a program alapállapotban indul (a régi beállítások másolatként megmaradnak)")
		ptest    = flag.String("partnerteszt", "", "a B2B partnertörzs élő exportjának ellenőrzése (pl. B2B_HU; a token a WEBGALAMB_TOKEN_B2B_HU változóból)")
		pdftest  = flag.String("pdfteszt", "", "állapot-ellenőrzés futtatása és mentése PDF-be a megadott fájlba (önteszt)")
	)
	flag.Parse()

	configDir := *cfgDir
	if configDir == "" {
		if d, err := os.UserConfigDir(); err == nil {
			configDir = filepath.Join(d, "EnergofishHirlevel")
		}
	}
	setupLog(configDir, *pdftest != "" || *selftest || *noOpen || *feedtest || *ptest != "")

	if *pdftest != "" {
		if err := runPDFTest(configDir, *pdftest); err != nil {
			log.Printf("PDF-TESZT HIBA: %v", err)
			os.Exit(1)
		}
		log.Printf("pdf-teszt rendben: %s", *pdftest)
		return
	}

	if *ptest != "" {
		if err := runPartnerTest(*ptest); err != nil {
			log.Printf("PARTNERTÖRZS-TESZT HIBA: %v", err)
			os.Exit(1)
		}
		log.Printf("partnertörzs-teszt rendben")
		return
	}

	if *feedtest {
		if err := runFeedTest(*feedURL); err != nil {
			log.Printf("CIKKTÖRZS-TESZT HIBA: %v", err)
			os.Exit(1)
		}
		log.Printf("cikktörzs-teszt rendben")
		return
	}

	if *selftest {
		if err := runSelfTest(); err != nil {
			log.Printf("ÖNTESZT HIBA: %v", err)
			os.Exit(1)
		}
		log.Printf("önteszt rendben")
		return
	}

	if *reset && configDir != "" {
		if b, err := resetSettingsFile(configDir); err != nil {
			log.Printf("alaphelyzet: %v", err)
		} else if b != "" {
			log.Printf("alaphelyzet: a régi beállítások másolata: %s", b)
		}
	}

	app, err := NewApp(configDir)
	if err != nil {
		fatal(err)
	}

	// a program mellé tett partnerforrasok.txt egyszeri beolvasása (titkosítva a beállításokba)
	app.importSourcesFiles()

	ln, err := net.Listen("tcp", "127.0.0.1:"+strconv.Itoa(*port))
	if err != nil {
		fatal(fmt.Errorf("a helyi szerver nem indítható: %w", err))
	}
	addr := ln.Addr().(*net.TCPAddr)
	app.StartScheduler() // időzített küldés
	if !*smoke && !*noOpen || os.Getenv("EF_UITESZT_VPN") != "" {
		app.StartVPN(*cfgDir != "") // a képtár FTP-jéhez
		defer app.StopVPN()
	}
	srv := &http.Server{Handler: hostGuard(addr.Port, app.routes()), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("szerver: %v", err)
		}
	}()
	url := fmt.Sprintf("http://127.0.0.1:%d/", addr.Port)
	log.Printf("%s %s – %s", appTitle, version, url)

	if *smoke {
		app.smoke = true
		time.AfterFunc(90*time.Second, func() {
			log.Printf("FÜSTTESZT HIBA: a felület nem töltődött be")
			os.Exit(2)
		})
	}
	if !*browser && !*noOpen && runWindow(app, url, *debug) {
		app.saveNow()
		if *smoke {
			app.mu.Lock()
			ok := app.inited
			app.mu.Unlock()
			if !ok {
				log.Printf("FÜSTTESZT HIBA: az ablak bezárult, a felület nem töltődött be")
				os.Exit(3)
			}
			log.Printf("füstteszt rendben (%s)", app.mode)
		}
		return
	}
	if *smoke {
		log.Printf("FÜSTTESZT HIBA: a WebView2 ablak nem nyílt meg")
		os.Exit(4)
	}

	app.mu.Lock()
	app.mode = "browser"
	app.lastBeat = time.Now()
	app.mu.Unlock()
	if *noOpen {
		fmt.Println(url)
	} else if err := openURL(url); err != nil {
		fatal(fmt.Errorf("a böngésző nem nyitható meg: %w (cím: %s)", err, url))
	}
	tick := time.NewTicker(10 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-app.quit:
			app.saveNow()
			return
		case <-tick.C:
			app.mu.Lock()
			idle := time.Since(app.lastBeat)
			app.mu.Unlock()
			if !*noOpen && idle > 4*time.Minute {
				log.Printf("a böngészőlap bezárult, kilépés")
				app.saveNow()
				return
			}
		}
	}
}

// hostGuard csak a 127.0.0.1/localhost címre érkező kéréseket engedi (DNS-rebinding ellen).
func hostGuard(port int, next http.Handler) http.Handler {
	ok := map[string]bool{
		"127.0.0.1:" + strconv.Itoa(port): true,
		"localhost:" + strconv.Itoa(port): true,
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !ok[r.Host] {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func setupLog(dir string, console bool) {
	log.SetFlags(log.LstdFlags)
	if dir == "" {
		return
	}
	_ = os.MkdirAll(dir, 0o755)
	path := filepath.Join(dir, "naplo.txt")
	if st, err := os.Stat(path); err == nil && st.Size() > 1<<20 {
		_ = os.Rename(path, path+".regi")
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}
	if console {
		// a fájl az első: ablakos (windowsgui) exe-nél a stderr érvénytelen, és a
		// MultiWriter az első hibánál abbahagyná az írást
		log.SetOutput(io.MultiWriter(f, quietWriter{os.Stderr}))
	} else {
		log.SetOutput(f)
	}
}

// quietWriter a hibát elnyeli (konzol nélküli futásnál a stderr nem írható).
type quietWriter struct{ w io.Writer }

func (q quietWriter) Write(p []byte) (int, error) {
	_, _ = q.w.Write(p)
	return len(p), nil
}

func fatal(err error) {
	log.Printf("végzetes hiba: %v", err)
	showError(appTitle, err.Error())
	os.Exit(1)
}

// runSelfTest a beágyazott demóadatokkal mindhárom sablont legenerálja.
func runSelfTest() error {
	dir, err := os.MkdirTemp("", "energofish-onteszt")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	app, err := NewApp("")
	if err != nil {
		return err
	}
	data, err := fs.ReadFile(demoFS, "demo/Energofish_partner_hirlevel_minta.xlsx")
	if err != nil {
		return err
	}
	if err := app.loadExcelData(data, filepath.Join(dir, "minta.xlsx"), time.Now(), true); err != nil {
		return err
	}
	if n := len(app.excel.Partners); n != 21 {
		return fmt.Errorf("%d partner (21 várt)", n)
	}
	for _, t := range app.tpls() {
		res, err := h.Generate(app.assets, t, app.state.Content, app.state.Products, app.excel.Partners,
			h.GenerateOptions{OutputDir: dir, EML: true})
		if err != nil {
			return fmt.Errorf("%s: %w", t.ID, err)
		}
		if res.Generated != 21 {
			return fmt.Errorf("%s: %d hírlevél", t.ID, res.Generated)
		}
		b, err := os.ReadFile(res.FirstHTML)
		if err != nil || !strings.Contains(string(b), "Kedves Kovács Péter!") {
			return fmt.Errorf("%s: hibás kimenet", t.ID)
		}
		log.Printf("%s: %d hírlevél, %d ms", t.ID, res.Generated, res.Millis)
	}
	return nil
}
