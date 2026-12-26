package db

import "testing"

func TestValidateMigrationPrefixes(t *testing.T) {
	if err := validateMigrationPrefixes([]string{
		"migrations/000001_foundation.up.sql",
		"migrations/000004_audit_integrity.up.sql",
		"migrations/000004_billing.up.sql",
		"migrations/000018_immutability_and_constraints.up.sql",
		"migrations/000019_performance_indexes.up.sql",
	}); err != nil {
		t.Fatalf("valid sequence rejected: %v", err)
	}
	if err := validateMigrationPrefixes([]string{
		"migrations/000018_first.up.sql",
		"migrations/000018_second.up.sql",
	}); err == nil {
		t.Fatal("expected duplicate migration prefix error")
	}
}
