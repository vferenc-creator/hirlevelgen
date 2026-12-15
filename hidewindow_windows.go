package main

import (
	"os/exec"
	"syscall"
)

// hideWindow a külső segédprogram (pl. a PDF-nyomtatáshoz indított Edge) konzolablak nélkül fut.
func hideWindow(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000} // CREATE_NO_WINDOW
}
