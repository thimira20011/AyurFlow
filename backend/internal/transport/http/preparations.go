package http

import (
	"context"
	"net/http"
	"strconv"

	"ayurflow/backend/internal/inventory"

	"github.com/gin-gonic/gin"
)

type PreparationService interface {
	CreateRecipe(context.Context, string, inventory.RecipeRequest) (inventory.Recipe, error)
	UpdateRecipe(context.Context, string, string, inventory.RecipeRequest) (inventory.Recipe, error)
	ListRecipes(context.Context, string) ([]inventory.Recipe, error)
	GetRecipe(context.Context, string, string) (inventory.Recipe, error)
	SavePreparation(context.Context, string, inventory.SavePreparationRequest) (inventory.Preparation, error)
	ListPreparations(context.Context, string, string) ([]inventory.Preparation, error)
	ListPreparationsFiltered(context.Context, string, inventory.ListPreparationsFilter) ([]inventory.Preparation, error)
	GetPreparation(context.Context, string, string) (inventory.Preparation, error)
	ConfirmConsumption(context.Context, string, string, inventory.ConfirmConsumptionRequest) (inventory.Preparation, bool, error)
	TraceBatch(context.Context, string, string) ([]inventory.TraceRow, error)
	TracePatient(context.Context, string, string) ([]inventory.TraceRow, error)
	TraceBatchPage(context.Context, string, string, int, string) (inventory.TracePage, error)
	TracePatientPage(context.Context, string, string, int, string) (inventory.TracePage, error)
	StockAvailabilityReport(context.Context, string, string) (inventory.StockAvailabilityReport, error)
}

func parseTraceLimit(raw string) (int, bool) {
	if raw == "" {
		return 0, true
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v < 1 || v > 100 {
		return 0, false
	}
	return v, true
}

func registerPreparations(group *gin.RouterGroup, service PreparationService) {
	group.POST("/recipes", func(c *gin.Context) {
		var req inventory.RecipeRequest
		if !inventoryJSON(c, &req) {
			c.JSON(http.StatusBadRequest, failure("bad_request", "Invalid recipe request."))
			return
		}
		item, err := service.CreateRecipe(c.Request.Context(), ActorID(c), req)
		if err != nil {
			inventoryError(c, err)
			return
		}
		c.JSON(http.StatusCreated, item)
	})
	group.GET("/recipes", func(c *gin.Context) {
		items, err := service.ListRecipes(c.Request.Context(), ActorID(c))
		if err != nil {
			inventoryError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"items": items})
	})
	group.GET("/recipes/:id", func(c *gin.Context) {
		item, err := service.GetRecipe(c.Request.Context(), ActorID(c), c.Param("id"))
		if err != nil {
			inventoryError(c, err)
			return
		}
		c.JSON(http.StatusOK, item)
	})
	group.PATCH("/recipes/:id", func(c *gin.Context) {
		var req inventory.RecipeRequest
		if !inventoryJSON(c, &req) {
			c.JSON(http.StatusBadRequest, failure("bad_request", "Invalid recipe update."))
			return
		}
		item, err := service.UpdateRecipe(c.Request.Context(), ActorID(c), c.Param("id"), req)
		if err != nil {
			inventoryError(c, err)
			return
		}
		c.JSON(http.StatusOK, item)
	})
	group.POST("/preparations", func(c *gin.Context) {
		var req inventory.SavePreparationRequest
		if !inventoryJSON(c, &req) {
			c.JSON(http.StatusBadRequest, failure("bad_request", "Invalid preparation request."))
			return
		}
		item, err := service.SavePreparation(c.Request.Context(), ActorID(c), req)
		if err != nil {
			inventoryError(c, err)
			return
		}
		c.JSON(http.StatusCreated, item)
	})
	group.GET("/preparations", func(c *gin.Context) {
		items, err := service.ListPreparationsFiltered(c.Request.Context(), ActorID(c), inventory.ListPreparationsFilter{
			PatientID: c.Query("patientId"),
			SessionID: c.Query("sessionId"),
			Status:    c.Query("status"),
		})
		if err != nil {
			inventoryError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"items": items})
	})
	group.GET("/preparations/:id", func(c *gin.Context) {
		item, err := service.GetPreparation(c.Request.Context(), ActorID(c), c.Param("id"))
		if err != nil {
			inventoryError(c, err)
			return
		}
		c.JSON(http.StatusOK, item)
	})
	group.POST("/preparations/:id/confirm-consumption", func(c *gin.Context) {
		var req inventory.ConfirmConsumptionRequest
		if !inventoryJSON(c, &req) {
			c.JSON(http.StatusBadRequest, failure("bad_request", "Invalid consumption request."))
			return
		}
		item, replay, err := service.ConfirmConsumption(c.Request.Context(), ActorID(c), c.Param("id"), req)
		if err != nil {
			inventoryError(c, err)
			return
		}
		if replay {
			c.Header("X-Idempotent-Replay", "true")
		}
		c.JSON(http.StatusOK, item)
	})
	group.GET("/reports/inventory/stock", func(c *gin.Context) {
		report, err := service.StockAvailabilityReport(c.Request.Context(), ActorID(c), c.Query("itemId"))
		if err != nil {
			inventoryError(c, err)
			return
		}
		c.JSON(http.StatusOK, report)
	})
	group.GET("/reports/inventory/traceability/batches/:id", func(c *gin.Context) {
		limit, ok := parseTraceLimit(c.Query("limit"))
		if !ok {
			c.JSON(http.StatusUnprocessableEntity, failure("validation_failed", "Limit must be an integer between 1 and 100."))
			return
		}
		page, err := service.TraceBatchPage(c.Request.Context(), ActorID(c), c.Param("id"), limit, c.Query("cursor"))
		if err != nil {
			inventoryError(c, err)
			return
		}
		c.JSON(http.StatusOK, page)
	})
	group.GET("/reports/inventory/traceability/patients/:id", func(c *gin.Context) {
		limit, ok := parseTraceLimit(c.Query("limit"))
		if !ok {
			c.JSON(http.StatusUnprocessableEntity, failure("validation_failed", "Limit must be an integer between 1 and 100."))
			return
		}
		page, err := service.TracePatientPage(c.Request.Context(), ActorID(c), c.Param("id"), limit, c.Query("cursor"))
		if err != nil {
			inventoryError(c, err)
			return
		}
		c.JSON(http.StatusOK, page)
	})
}
