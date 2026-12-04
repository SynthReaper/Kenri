package main

import (
	"errors"
	"path/filepath"
	"strings"
)

// ResolveTemplatePath enforces a strict path jail under templateRoot (ADR-0007 / §6.4).
func ResolveTemplatePath(templateRoot, rel string) (string, error) {
	if rel == "" || filepath.IsAbs(rel) {
		return "", errors.New("template path must be relative")
	}
	rootAbs, err := filepath.Abs(templateRoot)
	if err != nil {
		return "", err
	}
	targetAbs, err := filepath.Abs(filepath.Join(rootAbs, rel))
	if err != nil {
		return "", err
	}
	if targetAbs != rootAbs && !strings.HasPrefix(targetAbs, rootAbs+string(filepath.Separator)) {
		return "", errors.New("template path escapes jail")
	}
	return targetAbs, nil
}

func main() {}
