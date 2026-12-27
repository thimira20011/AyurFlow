package http

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
)

type DatabaseChecker interface {
	Ping(context.Context) error
}

type ErrorResponse struct {
	Error APIError `json:"error"`
}

type APIError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func NewRouter(db DatabaseChecker, authRoutes ...AuthRoutes) *gin.Engine {
	router := gin.New()
	router.Use(securityHeaders())
	router.Use(safeMetadataLogger())
	// Recovery must not print request headers, cookies or clinical payloads.
	router.Use(gin.CustomRecoveryWithWriter(io.Discard, func(c *gin.Context, _ any) {
		slog.Error("http request panic recovered",
			"method", c.Request.Method,
			"route", c.FullPath(),
		)
		c.AbortWithStatusJSON(http.StatusInternalServerError, failure("internal_error", "The request could not be completed."))
	}))
	router.Use(requestDeadline(requestTimeout))
	router.NoRoute(func(c *gin.Context) {
		c.JSON(http.StatusNotFound, failure("not_found", "The requested resource was not found."))
	})
	api := router.Group("/api/v1")
	api.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})
	api.GET("/ready", func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
		defer cancel()
		if db == nil || db.Ping(ctx) != nil {
			c.JSON(http.StatusServiceUnavailable, failure("not_ready", "The database is unavailable."))
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ready"})
	})
	if len(authRoutes) > 0 && authRoutes[0].Service != nil {
		registerAuth(api, authRoutes[0])
		protected := api.Group("")
		protected.Use(RequireSession(authRoutes[0].Service, authRoutes[0].AllowedOrigin))
		if authRoutes[0].Patients != nil {
			registerPatients(protected, authRoutes[0].Patients)
		}
		if authRoutes[0].Consultations != nil {
			registerConsultationDrafts(protected, authRoutes[0].Consultations)
		}
		if authRoutes[0].Signing != nil {
			registerConsultationSigning(protected, authRoutes[0].Signing)
		}
		if authRoutes[0].Assignments != nil {
			registerClinicalAssignments(protected, authRoutes[0].Assignments)
		}
		if authRoutes[0].Plans != nil {
			registerPlans(protected, authRoutes[0].Plans)
		}
		if authRoutes[0].Administration != nil {
			registerAdministration(protected, authRoutes[0].Administration)
		}
		if authRoutes[0].Billing != nil {
			registerBilling(protected, authRoutes[0].Billing)
		}
		if authRoutes[0].Scheduling != nil {
			registerScheduling(protected, authRoutes[0].Scheduling)
		}
		if authRoutes[0].Inventory != nil {
			registerInventory(protected, authRoutes[0].Inventory)
		}
		if authRoutes[0].Preparations != nil {
			registerPreparations(protected, authRoutes[0].Preparations)
		}
	}
	// Register business routes only after authentication, CSRF and record access exist.
	return router
}

func failure(code, message string) ErrorResponse {
	return ErrorResponse{Error: APIError{Code: code, Message: message}}
}

func securityHeaders() gin.HandlerFunc {
	return func(c *gin.Context) {
		h := c.Writer.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		h.Set("Cache-Control", "no-store")
		c.Next()
	}
}

// safeMetadataLogger logs only route pattern, HTTP status and latency for server
// errors; it never inspects headers, cookies, query strings or request bodies.
func safeMetadataLogger() gin.HandlerFunc {
	return func(c *gin.Context) {
		started := time.Now()
		c.Next()
		status := c.Writer.Status()
		if status >= http.StatusInternalServerError {
			slog.Warn("http server error",
				"method", c.Request.Method,
				"route", c.FullPath(),
				"status", status,
				"latency_ms", time.Since(started).Milliseconds(),
			)
		}
	}
}
