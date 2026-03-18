/**
 * Dashboard Intelligence Routes
 * 
 * Endpoints pour les statuts dynamiques et l'analyse intelligente
 */

import { StatusIntelligenceService } from "../../services/StatusIntelligenceService";

export function dashIntelligence(app: any) {
  const service = new StatusIntelligenceService();
  
  /**
   * GET /dashboard/intelligence/status
   * Retourne les statuts dynamiques pour toutes les métriques
   */
  app.get("/dashboard/intelligence/status", async (_req: any, res: any) => {
    try {
      const analyses = await service.analyzeAllMetrics();
      const formatted = service.formatForDashboard(analyses);
      
      res.json({
        success: true,
        data: formatted,
        timestamp: Date.now(),
      });
    } catch (error: any) {
      console.error("[dash-intelligence] Error getting status:", error);
      res.status(500).json({
        success: false,
        error: "internal_error",
        message: error.message,
      });
    }
  });
  
  /**
   * GET /dashboard/intelligence/insights
   * Retourne les insights généraux du système
   */
  app.get("/dashboard/intelligence/insights", async (_req: any, res: any) => {
    try {
      const insights = await service.getSystemInsights();
      
      res.json({
        success: true,
        data: {
          insights,
          count: insights.length,
          timestamp: Date.now(),
        },
      });
    } catch (error: any) {
      console.error("[dash-intelligence] Error getting insights:", error);
      res.status(500).json({
        success: false,
        error: "internal_error",
        message: error.message,
      });
    }
  });
  
  /**
   * GET /dashboard/intelligence/metric/:key
   * Retourne l'analyse détaillée pour une métrique spécifique
   */
  app.get("/dashboard/intelligence/metric/:key", async (req: any, res: any) => {
    try {
      const { key } = req.params;
      const { period = "24h" } = req.query;
      
      // Récupérer la valeur actuelle (simulée pour l'instant)
      // TODO: Intégrer avec les vraies données du dashboard
      const mockValues: Record<string, number> = {
        totalMemories: 1234567,
        recentMemories: 342,
        avgSalience: 0.67,
        totalRequests: 89234,
        errors: 23,
        errorRate: 0.0258,
        memoryUsage: 72,
        heapUsed: 345,
        uptimeDays: 14,
        qpsPeak: 245,
        qpsAverage: 128,
        cacheHitRate: 82,
      };
      
      const currentValue = mockValues[key] || 0;
      const analysis = await service.analyzeMetric(key, currentValue);
      
      res.json({
        success: true,
        data: {
          analysis,
          history: analysis.history,
          recommendations: analysis.recommendation ? [analysis.recommendation] : [],
        },
      });
    } catch (error: any) {
      console.error("[dash-intelligence] Error getting metric analysis:", error);
      res.status(500).json({
        success: false,
        error: "internal_error",
        message: error.message,
      });
    }
  });
  
  /**
   * GET /dashboard/intelligence/thresholds
   * Retourne la configuration actuelle des seuils
   */
  app.get("/dashboard/intelligence/thresholds", async (_req: any, res: any) => {
    try {
      // Importer les seuils par défaut
      const { DEFAULT_THRESHOLDS } = await import("../../services/StatusIntelligenceService");
      
      res.json({
        success: true,
        data: {
          thresholds: DEFAULT_THRESHOLDS,
          timestamp: Date.now(),
          note: "Ces seuils sont configurables via variables d'environnement",
        },
      });
    } catch (error: any) {
      console.error("[dash-intelligence] Error getting thresholds:", error);
      res.status(500).json({
        success: false,
        error: "internal_error",
        message: error.message,
      });
    }
  });
  
  /**
   * POST /dashboard/intelligence/thresholds
   * Met à jour les seuils pour une métrique (admin seulement)
   */
  app.post("/dashboard/intelligence/thresholds", async (req: any, res: any) => {
    try {
      const { metricKey, thresholds } = req.body;
      
      if (!metricKey || !thresholds) {
        return res.status(400).json({
          success: false,
          error: "bad_request",
          message: "metricKey and thresholds are required",
        });
      }
      
      // TODO: Implémenter la persistance des seuils
      // Pour l'instant, retourne un succès simulé
      
      res.json({
        success: true,
        data: {
          metricKey,
          thresholds,
          updated: true,
          timestamp: Date.now(),
          message: "Thresholds updated (simulated - persistence not implemented)",
        },
      });
    } catch (error: any) {
      console.error("[dash-intelligence] Error updating thresholds:", error);
      res.status(500).json({
        success: false,
        error: "internal_error",
        message: error.message,
      });
    }
  });
  
  /**
   * GET /dashboard/intelligence/health
   * Vérifie l'état du service d'intelligence
   */
  app.get("/dashboard/intelligence/health", async (_req: any, res: any) => {
    try {
      // Tester le service avec une métrique simple
      const testAnalysis = await service.analyzeMetric("uptimeDays", 14, 13);
      
      res.json({
        success: true,
        data: {
          status: "healthy",
          service: "StatusIntelligence",
          version: "1.0.0",
          testMetric: {
            key: "uptimeDays",
            analysis: testAnalysis,
          },
          timestamp: Date.now(),
        },
      });
    } catch (error: any) {
      console.error("[dash-intelligence] Health check failed:", error);
      res.status(500).json({
        success: false,
        status: "unhealthy",
        error: error.message,
      });
    }
  });
  
  /**
   * GET /dashboard/intelligence/summary
   * Retourne un résumé exécutif
   */
  app.get("/dashboard/intelligence/summary", async (_req: any, res: any) => {
    try {
      const analyses = await service.analyzeAllMetrics();
      const insights = await service.getSystemInsights();
      const formatted = service.formatForDashboard(analyses);
      
      // Calculer des KPI synthétiques
      const criticalCount = formatted.summary.critical;
      const warningCount = formatted.summary.warning;
      const improvingCount = formatted.summary.improving;
      const stableCount = formatted.summary.stable;
      
      const totalMetrics = formatted.summary.totalMetrics;
      const healthScore = Math.round(
        ((stableCount * 1.0 + improvingCount * 0.8 - warningCount * 0.5 - criticalCount * 1.0) / totalMetrics) * 100
      );
      
      // Déterminer le message principal
      let mainMessage = "Système en bon état de fonctionnement.";
      let mainEmoji = "✅";
      
      if (criticalCount > 0) {
        mainMessage = "Action requise : problèmes critiques détectés.";
        mainEmoji = "🔴";
      } else if (warningCount > 0) {
        mainMessage = "Surveillance accrue recommandée.";
        mainEmoji = "⚠️";
      } else if (improvingCount > stableCount * 0.5) {
        mainMessage = "Performances en amélioration constante.";
        mainEmoji = "📈";
      }
      
      res.json({
        success: true,
        data: {
          executiveSummary: {
            mainMessage,
            mainEmoji,
            healthScore: Math.max(0, healthScore),
            overallStatus: formatted.summary.overallStatus,
            timestamp: Date.now(),
          },
          metricsOverview: {
            total: totalMetrics,
            byStatus: {
              critical: criticalCount,
              warning: warningCount,
              improving: improvingCount,
              stable: stableCount,
            },
            distribution: {
              critical: `${Math.round((criticalCount / totalMetrics) * 100)}%`,
              warning: `${Math.round((warningCount / totalMetrics) * 100)}%`,
              improving: `${Math.round((improvingCount / totalMetrics) * 100)}%`,
              stable: `${Math.round((stableCount / totalMetrics) * 100)}%`,
            },
          },
          topInsights: insights.slice(0, 3),
          recommendations: Object.values(analyses)
            .filter(a => a.recommendation && (a.status === 'critical' || a.status === 'warning'))
            .map(a => ({
              metric: a.key,
              recommendation: a.recommendation,
              priority: a.status === 'critical' ? 'high' : 'medium',
            })),
          nextCheck: Date.now() + 5 * 60 * 1000, // 5 minutes
        },
      });
    } catch (error: any) {
      console.error("[dash-intelligence] Error generating summary:", error);
      res.status(500).json({
        success: false,
        error: "internal_error",
        message: error.message,
      });
    }
  });
}