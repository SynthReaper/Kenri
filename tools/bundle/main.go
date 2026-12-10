package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"os"
	"time"

	"github.com/SynthReaper/Kenri/packages/engine"
	"github.com/SynthReaper/Kenri/packages/engine/rpfile"
)

type bundleManifest struct {
	Entries   map[string]string `json:"entries"`
	Rulepacks []engine.Rulepack `json:"rulepacks"`
	Signature string            `json:"signature_hex"`
	PublicKey string            `json:"public_key_pem,omitempty"`
}

func main() {
	if len(os.Args) == 3 && os.Args[1] == "web" {
		doc, err := rpfile.Load(os.Args[2])
		if err == nil {
			if problems := rpfile.Lint(doc); len(problems) != 0 {
				err = fmt.Errorf("%s: %v", os.Args[2], problems)
			} else if _, dateErr := time.Parse(time.DateOnly, doc.ReviewDue); dateErr != nil {
				err = fmt.Errorf("%s: web rulepack needs a valid review_due date", os.Args[2])
			} else {
				err = json.NewEncoder(os.Stdout).Encode(struct {
					Rulepack  engine.Rulepack `json:"rulepack"`
					ReviewDue string          `json:"review_due"`
				}{Rulepack: doc.Rulepack, ReviewDue: doc.ReviewDue})
			}
		}
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}

	if len(os.Args) >= 4 && os.Args[1] == "verify" {
		if err := verifyBundle(os.Args[2], os.Args[3]); err != nil {
			fmt.Fprintf(os.Stderr, "bundle verify failed: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("bundle verify: OK")
		return
	}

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
	rulepacks := make([]engine.Rulepack, 0, len(files))
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			fmt.Fprintf(os.Stderr, "read %s: %v\n", f, err)
			os.Exit(1)
		}
		sum := sha256.Sum256(raw)
		entries[f] = hex.EncodeToString(sum[:])
		if doc, err := rpfile.Load(f); err == nil {
			rulepacks = append(rulepacks, doc.Rulepack)
		}
	}
	payload, _ := json.Marshal(entries)
	digest := sha256.Sum256(payload)
	key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	sig, err := ecdsa.SignASN1(rand.Reader, key, digest[:])
	if err != nil {
		fmt.Fprintf(os.Stderr, "sign: %v\n", err)
		os.Exit(1)
	}
	pubDER, _ := x509.MarshalPKIXPublicKey(&key.PublicKey)
	pubPEM := string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: pubDER}))

	out, _ := json.MarshalIndent(bundleManifest{
		Entries:   entries,
		Rulepacks: rulepacks,
		Signature: hex.EncodeToString(sig),
		PublicKey: pubPEM,
	}, "", "  ")
	fmt.Println(string(out))
}

func verifyBundle(manifestPath, pubKeyPath string) error {
	raw, err := os.ReadFile(manifestPath)
	if err != nil {
		return err
	}
	var m bundleManifest
	if err := json.Unmarshal(raw, &m); err != nil {
		return err
	}
	pubPEM, err := os.ReadFile(pubKeyPath)
	if err != nil {
		return err
	}
	block, _ := pem.Decode(pubPEM)
	if block == nil {
		return fmt.Errorf("invalid PEM public key")
	}
	pubAny, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		return err
	}
	pub, ok := pubAny.(*ecdsa.PublicKey)
	if !ok {
		return fmt.Errorf("not an ECDSA public key")
	}
	payload, _ := json.Marshal(m.Entries)
	digest := sha256.Sum256(payload)
	sig, err := hex.DecodeString(m.Signature)
	if err != nil {
		return err
	}
	if !ecdsa.VerifyASN1(pub, digest[:], sig) {
		return fmt.Errorf("ECDSA P-256 signature verification failed")
	}
	return nil
}
