package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"

	"github.com/SynthReaper/Kenri/tools/internal/rpfile"
)

type bundleManifest struct {
	Entries   map[string]string `json:"entries"`
	Signature string            `json:"signature_hex"`
}

func main() {
	target := "./rulepacks"
	if len(os.Args) > 1 {
		target = os.Args[1]
	}
	files, err := rpfile.FindRulepacks(target)
	if err != nil {
		fmt.Fprintf(os.Stderr, "bundle: %v\n", err)
		os.Exit(1)
	}
	entries := make(map[string]string, len(files))
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			fmt.Fprintf(os.Stderr, "read %s: %v\n", f, err)
			os.Exit(1)
		}
		sum := sha256.Sum256(raw)
		entries[f] = hex.EncodeToString(sum[:])
	}
	payload, _ := json.Marshal(entries)
	digest := sha256.Sum256(payload)
	key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	sig, err := ecdsa.SignASN1(rand.Reader, key, digest[:])
	if err != nil {
		fmt.Fprintf(os.Stderr, "sign: %v\n", err)
		os.Exit(1)
	}
	out, _ := json.MarshalIndent(bundleManifest{
		Entries:   entries,
		Signature: hex.EncodeToString(sig),
	}, "", "  ")
	fmt.Println(string(out))
}
