//go:build !windows

package main

func newVPNDriver() vpnDriver { return nil }
