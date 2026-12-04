package main

import "testing"

func TestResolveTemplatePathJail(t *testing.T) {
	if _, err := ResolveTemplatePath("packages/form-templates", "../secret.txt"); err == nil {
		t.Fatal("expected path traversal to be rejected")
	}
	if _, err := ResolveTemplatePath("packages/form-templates", "in.example.merit-scholarship.json"); err != nil {
		t.Fatalf("expected valid template path, got %v", err)
	}
}
