package patients

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
)

var ErrAmbiguousIdentity = errors.New("patients: multiple exact identity matches")

type IdentityConfirmation struct {
	DisplayName string `json:"displayName"`
	BirthDate   string `json:"birthDate"`
	Phone       string `json:"phone"`
	PostalCode  string `json:"postalCode"`
}

// ConfirmNoID requires all three clinic-specified attributes. It does not
// merge records or treat a partial search result as identity confirmation.
func (s *Service) ConfirmNoID(ctx context.Context, actor string, input IdentityConfirmation) (Patient, error) {
	if !validUUID(actor) {
		return Patient{}, ErrForbidden
	}
	if !validName(input.DisplayName) || !validBirthDate(input.BirthDate) {
		return Patient{}, ErrInvalidPatient
	}
	if (input.Phone == "") == (input.PostalCode == "") {
		return Patient{}, ErrInvalidPatient
	}
	var contact string
	contactClause := "p.phone=$2"
	var err error
	if input.Phone != "" {
		contact, err = NormalizePhone(input.Phone)
	} else {
		contact, err = NormalizePostalCode(input.PostalCode)
		contactClause = `p.phone IS NULL AND p.postal_code=$2 AND NOT EXISTS
			(SELECT 1 FROM patient_identities i WHERE i.patient_id=p.id)`
	}
	if err != nil {
		return Patient{}, ErrInvalidPatient
	}
	if s == nil || s.pool == nil || s.access == nil {
		return Patient{}, ErrForbidden
	}
	searchCoversRead := false
	if policy, ok := s.access.(searchCoversReadPolicy); ok && policy.SearchCoversRead() {
		searchCoversRead = true
	}
	name := strings.Join(strings.Fields(input.DisplayName), " ")
	var matched Patient
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := s.access.CanSearch(ctx, tx, actor); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT `+patientSelectColumns+`
			FROM patients p LEFT JOIN patient_identities i ON i.patient_id = p.id
			WHERE p.birth_date=$1::date AND `+contactClause+`
			AND lower(btrim(regexp_replace(p.display_name,'[[:space:]]+',' ','g')))=lower($3)
			ORDER BY p.id`, input.BirthDate, contact, name)
		if err != nil {
			return err
		}
		candidates := make([]Patient, 0, 2)
		for rows.Next() {
			patient, scanErr := scanPatientRow(rows)
			if scanErr != nil {
				rows.Close()
				return scanErr
			}
			candidates = append(candidates, patient)
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
		for _, candidate := range candidates {
			if !searchCoversRead {
				if err := s.access.CanRead(ctx, tx, actor, candidate.ID); err != nil {
					if errors.Is(err, ErrForbidden) || errors.Is(err, ErrNotFound) {
						continue
					}
					return err
				}
			}
			if matched.ID != "" {
				return ErrAmbiguousIdentity
			}
			matched = candidate
		}
		if matched.ID == "" {
			return ErrNotFound
		}
		return nil
	})
	return matched, err
}
