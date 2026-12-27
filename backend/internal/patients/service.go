package patients

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	"ayurflow/backend/internal/audit"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrForbidden         = errors.New("patients: access denied")
	ErrNotFound          = errors.New("patients: not found")
	ErrStaleVersion      = errors.New("patients: stale version")
	ErrDuplicateIdentity = errors.New("patients: supplied identity already exists")
)

// AccessPolicy is supplied by AUTH-03. Every decision receives the same
// transaction as its protected database operation. A nil policy denies access.
type AccessPolicy interface {
	CanRegister(context.Context, pgx.Tx, string) error
	CanSearch(context.Context, pgx.Tx, string) error
	CanRead(context.Context, pgx.Tx, string, string) error
	CanEdit(context.Context, pgx.Tx, string, string, []string) error
}

type Patient struct {
	ID          string         `json:"id"`
	PatientCode string         `json:"patientCode"`
	DisplayName string         `json:"displayName"`
	BirthDate   *string        `json:"birthDate"`
	Gender      *string        `json:"gender"`
	Phone       *string        `json:"phone"`
	Address     *string        `json:"address"`
	PostalCode  *string        `json:"postalCode"`
	Identity    *IdentityInput `json:"identity"`
	Version     int64          `json:"version"`
	CreatedAt   time.Time      `json:"createdAt"`
	UpdatedAt   time.Time      `json:"updatedAt"`
}

// Optional values distinguish an omitted field from an explicit null (clear).
type OptionalString struct {
	Set   bool
	Value *string
}

type OptionalIdentity struct {
	Set   bool
	Value *IdentityInput
}

type UpdateInput struct {
	Version     int64
	DisplayName *string
	BirthDate   OptionalString
	Gender      OptionalString
	Phone       OptionalString
	Address     OptionalString
	PostalCode  OptionalString
	Identity    OptionalIdentity
}

type Service struct {
	pool   *pgxpool.Pool
	access AccessPolicy
}

func NewService(pool *pgxpool.Pool, access AccessPolicy) *Service {
	return &Service{pool: pool, access: access}
}

func (s *Service) Create(ctx context.Context, actor string, input RegistrationInput) (Patient, error) {
	if !validUUID(actor) || ValidateRegistration(input) != nil {
		return Patient{}, ErrInvalidPatient
	}
	if s == nil || s.pool == nil || s.access == nil {
		return Patient{}, ErrForbidden
	}
	var phone *string
	if input.Phone != nil {
		normalized, _ := NormalizePhone(*input.Phone)
		phone = &normalized
	}
	var postalCode *string
	if input.PostalCode != nil {
		normalized, _ := NormalizePostalCode(*input.PostalCode)
		postalCode = &normalized
	}
	var created Patient
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := s.access.CanRegister(ctx, tx, actor); err != nil {
			return err
		}
		var id string
		err := tx.QueryRow(ctx, `INSERT INTO patients(display_name, birth_date, gender, phone, address, postal_code, created_by, updated_by)
			VALUES ($1, $2::date, $3, $4, $5, $6, $7, $7) RETURNING id::text`,
			input.DisplayName, input.BirthDate, input.Gender, phone, input.Address, postalCode, actor).Scan(&id)
		if err != nil {
			return err
		}
		if input.Identity != nil {
			_, err = tx.Exec(ctx, `INSERT INTO patient_identities(patient_id, identity_type, original_value)
				VALUES ($1, $2, $3)`, id, input.Identity.Type, input.Identity.Value)
			if err != nil {
				return identityError(err)
			}
		}
		if err = audit.Write(ctx, tx, audit.Event{
			ActorID: actor, Action: "patient.created", Object: audit.Object{Type: "patient", ID: id},
		}); err != nil {
			return err
		}
		created, err = readPatient(ctx, tx, id)
		return err
	})
	return created, err
}

func (s *Service) Get(ctx context.Context, actor, id string) (Patient, error) {
	if !validUUID(actor) || !validUUID(id) {
		return Patient{}, ErrNotFound
	}
	if s == nil || s.pool == nil || s.access == nil {
		return Patient{}, ErrForbidden
	}
	var patient Patient
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := s.access.CanRead(ctx, tx, actor, id); err != nil {
			return err
		}
		var err error
		patient, err = readPatient(ctx, tx, id)
		return err
	})
	return patient, err
}

type searchCoversReadPolicy interface {
	SearchCoversRead() bool
}

func escapeLikePattern(value string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return r.Replace(value)
}

// Search returns at most 25 visible summaries. It fetches candidate patient and
// identity rows in a single statement per batch, avoiding N+1 read queries.
func (s *Service) Search(ctx context.Context, actor, query string) ([]Patient, error) {
	query = strings.TrimSpace(query)
	if !validUUID(actor) || query == "" || len(query) > 128 {
		return nil, ErrInvalidPatient
	}
	if s == nil || s.pool == nil || s.access == nil {
		return nil, ErrForbidden
	}
	canonical, _ := CanonicalIdentity(query)
	var registryNumber int64
	if strings.HasPrefix(strings.ToUpper(query), "AYUR-PT-") {
		registryNumber, _ = strconv.ParseInt(query[len("AYUR-PT-"):], 10, 64)
	}
	searchCoversRead := false
	if policy, ok := s.access.(searchCoversReadPolicy); ok && policy.SearchCoversRead() {
		searchCoversRead = true
	}
	likeContains := "%" + escapeLikePattern(strings.ToLower(query)) + "%"
	exactUUID := validUUID(query)
	items := make([]Patient, 0, 25)
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := s.access.CanSearch(ctx, tx, actor); err != nil {
			return err
		}
		lastID := "00000000-0000-0000-0000-000000000000"
		batchLimit := 100
		if searchCoversRead {
			batchLimit = 25
		}
		for len(items) < 25 {
			var rows pgx.Rows
			var err error
			switch {
			case exactUUID:
				rows, err = tx.Query(ctx, `SELECT `+patientSelectColumns+`
					FROM patients p LEFT JOIN patient_identities i ON i.patient_id = p.id
					WHERE p.id = $1::uuid AND p.id > $2::uuid
					ORDER BY p.id LIMIT $3`, query, lastID, batchLimit)
			case registryNumber > 0:
				rows, err = tx.Query(ctx, `SELECT `+patientSelectColumns+`
					FROM patients p LEFT JOIN patient_identities i ON i.patient_id = p.id
					WHERE p.registry_number = $1 AND p.id > $2::uuid
					ORDER BY p.id LIMIT $3`, registryNumber, lastID, batchLimit)
			default:
				rows, err = tx.Query(ctx, `SELECT `+patientSelectColumns+`
					FROM patients p LEFT JOIN patient_identities i ON i.patient_id = p.id
					WHERE p.id > $3::uuid AND (
						lower(p.display_name) LIKE $1 ESCAPE '\'
						OR lower(coalesce(p.phone, '')) LIKE $1 ESCAPE '\'
						OR ($2 <> '' AND i.canonical_value = $2)
					)
					ORDER BY p.id LIMIT $4`, likeContains, canonical, lastID, batchLimit)
			}
			if err != nil {
				return err
			}
			candidates := make([]Patient, 0, batchLimit)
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
			for _, patient := range candidates {
				lastID = patient.ID
				if !searchCoversRead {
					if err := s.access.CanRead(ctx, tx, actor, patient.ID); err != nil {
						if errors.Is(err, ErrForbidden) || errors.Is(err, ErrNotFound) {
							continue
						}
						return err
					}
				}
				items = append(items, patient)
				if len(items) == 25 {
					break
				}
			}
			if len(candidates) < batchLimit {
				break
			}
		}
		return nil
	})
	return items, err
}

func validUUID(value string) bool {
	var id pgtype.UUID
	return id.Scan(value) == nil && id.Valid && id.Bytes != [16]byte{}
}
