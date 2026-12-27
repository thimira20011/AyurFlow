package http

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"

	"ayurflow/backend/internal/auth"

	"github.com/gin-gonic/gin"
)

const sessionCookie = "__Host-ayurflow_session"

type SessionService interface {
	SessionAuthenticator
	Login(context.Context, string, string, string) (auth.Session, string, error)
	Validate(context.Context, string) (auth.Session, error)
	Logout(context.Context, string, string) error
}

type AuthRoutes struct {
	Service        SessionService
	AllowedOrigin  string
	Patients       PatientService
	Consultations  ConsultationDraftService
	Signing        ConsultationSigningService
	Assignments    ClinicalAssignmentService
	Plans          PlanService
	Administration AdministrationService
	Billing        BillingService
	Scheduling     SchedulingService
	Inventory      InventoryService
	Preparations   PreparationService
}

func registerAuth(api *gin.RouterGroup, routes AuthRoutes) {
	// Enforce a tight per-IP budget on failed credentials (20 burst, 0.5/s) so
	// brute-force/stuffing stops before Argon2id, plus a higher total ceiling
	// (120 burst, 5/s) so shared clinic NATs never lock out valid staff logins.
	totalLimiter := newIPRateLimiter(120, 5.0)
	failLimiter := newIPRateLimiter(20, 0.5)
	group := api.Group("/auth")
	group.Use(func(c *gin.Context) { c.Header("Cache-Control", "no-store") })
	group.POST("/login", func(c *gin.Context) {
		if !sameOrigin(c, routes.AllowedOrigin) {
			c.JSON(http.StatusForbidden, failure("forbidden", "Request origin is not allowed."))
			return
		}
		clientIP := c.ClientIP()
		if !totalLimiter.allow(clientIP) || !failLimiter.hasToken(clientIP) {
			c.JSON(http.StatusTooManyRequests, failure("too_many_requests", "Too many login attempts. Please wait and retry."))
			return
		}
		var input struct {
			LoginIdentifier string `json:"loginIdentifier"`
			Password        string `json:"password"`
		}
		if !decodeStrictJSON(c, &input, 4096) || input.LoginIdentifier == "" || input.Password == "" {
			c.JSON(http.StatusBadRequest, failure("bad_request", "Invalid login request."))
			return
		}
		previousToken, _ := singleSessionCookie(c)
		session, token, err := routes.Service.Login(
			c.Request.Context(), input.LoginIdentifier, input.Password, previousToken,
		)
		if errors.Is(err, auth.ErrCredentials) {
			failLimiter.consume(clientIP)
			c.JSON(http.StatusUnauthorized, failure("invalid_credentials", "Invalid login identifier or password."))
			return
		}
		if err != nil {
			c.JSON(http.StatusServiceUnavailable, failure("unavailable", "Login is unavailable."))
			return
		}
		setSessionCookie(c, token)
		c.JSON(http.StatusOK, session)
	})
	group.GET("/session", func(c *gin.Context) {
		if isForeignFetchSite(c) {
			c.JSON(http.StatusForbidden, failure("forbidden", "Cross-site requests are not allowed."))
			return
		}
		token, ok := singleSessionCookie(c)
		if !ok {
			c.JSON(http.StatusUnauthorized, failure("unauthenticated", "Sign in is required."))
			return
		}
		session, err := routes.Service.Validate(c.Request.Context(), token)
		if errors.Is(err, auth.ErrSession) {
			clearSessionCookie(c)
			c.JSON(http.StatusUnauthorized, failure("unauthenticated", "Sign in is required."))
			return
		}
		if err != nil {
			c.JSON(http.StatusServiceUnavailable, failure("unavailable", "Session lookup is unavailable."))
			return
		}
		c.JSON(http.StatusOK, session)
	})
	group.POST("/logout", func(c *gin.Context) {
		if !sameOrigin(c, routes.AllowedOrigin) {
			c.JSON(http.StatusForbidden, failure("forbidden", "Request origin is not allowed."))
			return
		}
		token, ok := singleSessionCookie(c)
		if !ok {
			c.JSON(http.StatusUnauthorized, failure("unauthenticated", "Sign in is required."))
			return
		}
		csrf := c.GetHeader("X-CSRF-Token")
		if csrf == "" {
			c.JSON(http.StatusForbidden, failure("csrf_failed", "CSRF token is required."))
			return
		}
		err := routes.Service.Logout(c.Request.Context(), token, csrf)
		if errors.Is(err, auth.ErrCSRF) {
			c.JSON(http.StatusForbidden, failure("csrf_failed", "Refresh your session and retry."))
			return
		}
		if errors.Is(err, auth.ErrSession) {
			clearSessionCookie(c)
			c.JSON(http.StatusUnauthorized, failure("unauthenticated", "Sign in is required."))
			return
		}
		if err != nil {
			c.JSON(http.StatusServiceUnavailable, failure("unavailable", "Logout is unavailable."))
			return
		}
		clearSessionCookie(c)
		c.Status(http.StatusNoContent)
	})
}

func sameOrigin(c *gin.Context, allowed string) bool {
	origin := c.GetHeader("Origin")
	return origin != "" && origin == allowed && !strings.ContainsAny(origin, "\r\n")
}

func isForeignFetchSite(c *gin.Context) bool {
	site := strings.ToLower(strings.TrimSpace(c.GetHeader("Sec-Fetch-Site")))
	return site == "cross-site" || site == "same-site"
}

func singleSessionCookie(c *gin.Context) (string, bool) {
	var token string
	count := 0
	for _, cookie := range c.Request.Cookies() {
		if cookie.Name == sessionCookie {
			count++
			token = cookie.Value
		}
	}
	if count != 1 || token == "" {
		return "", false
	}
	return token, true
}

func decodeStrictJSON(c *gin.Context, target any, maxBytes int64) bool {
	mediaType, _, err := mime.ParseMediaType(c.GetHeader("Content-Type"))
	if err != nil || mediaType != "application/json" {
		return false
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBytes)
	decoder := json.NewDecoder(c.Request.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		return false
	}
	var trailing any
	return errors.Is(decoder.Decode(&trailing), io.EOF)
}

func setSessionCookie(c *gin.Context, token string) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name: sessionCookie, Value: token, Path: "/", Secure: true,
		HttpOnly: true, SameSite: http.SameSiteStrictMode,
	})
}

func clearSessionCookie(c *gin.Context) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name: sessionCookie, Path: "/", MaxAge: -1, Secure: true,
		HttpOnly: true, SameSite: http.SameSiteStrictMode,
	})
}
