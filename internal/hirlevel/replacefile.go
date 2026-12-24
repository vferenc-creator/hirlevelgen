package hirlevel

import (
	"os"
	"time"
)

// ReplaceFile a kész ideiglenes fájlt a végleges helyére teszi. Windowson az átnevezés elbukik, amíg más
// program (a felület épp olvassa, vírusirtó, biztonsági mentés) nyitva tartja a célfájlt, ezért legfeljebb
// két másodpercig újrapróbálja – enélkül a mentés elveszne.
func ReplaceFile(tmp, dst string) error {
	var err error
	for wait := 5 * time.Millisecond; ; wait *= 2 {
		if err = os.Rename(tmp, dst); err == nil || os.IsNotExist(err) || wait > time.Second {
			return err
		}
		time.Sleep(wait)
	}
}
