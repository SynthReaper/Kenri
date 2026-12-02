package main

import (
	"fmt"
	"os"
	"path/filepath"
)

func main() {
	if len(os.Args) < 3 {
		fmt.Fprintln(os.Stderr, "usage: scheme-scaffold <jurisdiction> <slug>")
		os.Exit(2)
	}
	jur, slug := os.Args[1], os.Args[2]
	dir := filepath.Join("rulepacks", jur, "draft", slug)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "mkdir: %v\n", err)
		os.Exit(1)
	}
	owners := "# Named jurisdiction reviewers\n@SynthReaper\n"
	scheme := fmt.Sprintf("id: %s.draft.%s\njurisdiction: %s\nauthority: TODO\nnames:\n  en: %s\ncategories:\n  - general\nofficial_url: https://example.org\nlanguages:\n  - en\n", jur, slug, jur, slug)
	if err := os.WriteFile(filepath.Join(dir, "OWNERS"), []byte(owners), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "write OWNERS: %v\n", err)
		os.Exit(1)
	}
	if err := os.WriteFile(filepath.Join(dir, "scheme.yaml"), []byte(scheme), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "write scheme.yaml: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("Scaffolded %s\n", dir)
}
