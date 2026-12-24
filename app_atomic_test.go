package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Windowson az átnevezés elbukik, amíg más (a felület lekérdezése, vírusirtó) nyitva tartja a fájlt: az
// időzített küldés állapota így „folyamatban” maradhatott. Rövid ideig újra kell próbálni.
func TestWriteFileAtomicWhileOpen(t *testing.T) {
	p := filepath.Join(t.TempDir(), "a.json")
	if err := writeFileAtomic(p, []byte("1")); err != nil {
		t.Fatal(err)
	}
	f, err := os.Open(p)
	if err != nil {
		t.Fatal(err)
	}
	time.AfterFunc(150*time.Millisecond, func() { f.Close() })
	if err := writeFileAtomic(p, []byte("2")); err != nil {
		t.Fatalf("nyitott fájl mellett elveszett a mentés: %v", err)
	}
	if b, _ := os.ReadFile(p); string(b) != "2" {
		t.Errorf("tartalom: %q", b)
	}
}
