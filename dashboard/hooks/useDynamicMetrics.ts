"use client"

import { useState, useEffect, useCallback } from "react"
import { API_BASE_URL, getHeaders } from "@/lib/api"
import { DashboardMetric, DASHBOARD_METRICS, getMainDashboardMetrics } from "@/lib/metric-mapping"

interface MetricAnalysis {
  key: string
  current: number
  previous: number
  trend: 'up' | 'down' | 'stable'
  rateOfChange: number
  status: 'critical' | 'warning' | 'stable' | 'improving' | 'monitoring'
  confidence: number
  timestamp: number
  period: string
  recommendation?: string
}

interface SystemInsight {
  type: 'critical' | 'warning' | 'improvement' | 'info'
  title: string
  message: string
  confidence: number
  metricKey?: string
  timestamp: number
}

interface DynamicMetricsState {
  /** Analyses par clé de métrique */
  analyses: Record<string, MetricAnalysis>
  /** Insights système */
  insights: SystemInsight[]
  /** Statut global du système */
  overallStatus: string
  /** Chargement en cours */
  loading: boolean
  /** Erreur éventuelle */
  error: string | null
  /** Dernière mise à jour */
  lastUpdated: number | null
}

export function useDynamicMetrics(options?: {
  /** Rafraîchir automatiquement */
  autoRefresh?: boolean
  /** Intervalle de rafraîchissement en ms */
  refreshInterval?: number
  /** Métriques à surveiller (par défaut: toutes) */
  metricKeys?: string[]
}) {
  const {
    autoRefresh = true,
    refreshInterval = 10 * 60 * 1000, // 10 minutes
    metricKeys = DASHBOARD_METRICS.map(m => m.metricKey)
  } = options || {}

  const [state, setState] = useState<DynamicMetricsState>({
    analyses: {},
    insights: [],
    overallStatus: 'monitoring',
    loading: true,
    error: null,
    lastUpdated: null,
  })

  const fetchAllMetrics = useCallback(async () => {
    try {
      setState(prev => ({ ...prev, loading: true, error: null }))

      // 1. Récupérer les statuts pour toutes les métriques
      const statusResponse = await fetch(
        `${API_BASE_URL}/dashboard/intelligence/status`,
        { headers: getHeaders() }
      )

      if (!statusResponse.ok) {
        throw new Error(`Status API returned ${statusResponse.status}`)
      }

      const statusData = await statusResponse.json()

      if (!statusData.success) {
        throw new Error(statusData.error || "Failed to fetch status")
      }

      // 2. Récupérer les insights
      const insightsResponse = await fetch(
        `${API_BASE_URL}/dashboard/intelligence/insights`,
        { headers: getHeaders() }
      )

      let insights: SystemInsight[] = []
      if (insightsResponse.ok) {
        const insightsData = await insightsResponse.json()
        if (insightsData.success) {
          insights = insightsData.data.insights || []
        }
      }

      // 3. Mettre à jour l'état
      setState({
        analyses: statusData.data.metrics || {},
        insights,
        overallStatus: statusData.data.summary?.overallStatus || 'monitoring',
        loading: false,
        error: null,
        lastUpdated: Date.now(),
      })

    } catch (err: any) {
      console.error("[useDynamicMetrics] Error fetching metrics:", err)
      setState(prev => ({
        ...prev,
        loading: false,
        error: err.message,
        lastUpdated: Date.now(),
      }))
    }
  }, [])

  const fetchMetric = useCallback(async (metricKey: string): Promise<MetricAnalysis | null> => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/dashboard/intelligence/metric/${metricKey}`,
        { headers: getHeaders() }
      )

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const data = await response.json()
      
      if (data.success && data.data?.analysis) {
        setState(prev => ({
          ...prev,
          analyses: {
            ...prev.analyses,
            [metricKey]: data.data.analysis,
          },
        }))
        
        return data.data.analysis
      }
      
      return null
    } catch (err: any) {
      console.error(`[useDynamicMetrics] Error fetching metric ${metricKey}:`, err)
      return null
    }
  }, [])

  const getAnalysis = useCallback((metricKey: string): MetricAnalysis | null => {
    return state.analyses[metricKey] || null
  }, [state.analyses])

  const getMetricStatus = useCallback((metricKey: string): string => {
    const analysis = state.analyses[metricKey]
    if (!analysis) return 'monitoring'
    return analysis.status
  }, [state.analyses])

  const getMetricTrend = useCallback((metricKey: string): string => {
    const analysis = state.analyses[metricKey]
    if (!analysis) return 'stable'
    return analysis.trend
  }, [state.analyses])

  const getMetricRecommendation = useCallback((metricKey: string): string | undefined => {
    const analysis = state.analyses[metricKey]
    return analysis?.recommendation
  }, [state.analyses])

  const getCriticalMetrics = useCallback((): MetricAnalysis[] => {
    return Object.values(state.analyses).filter(a => a.status === 'critical')
  }, [state.analyses])

  const getWarningMetrics = useCallback((): MetricAnalysis[] => {
    return Object.values(state.analyses).filter(a => a.status === 'warning')
  }, [state.analyses])

  const getImprovingMetrics = useCallback((): MetricAnalysis[] => {
    return Object.values(state.analyses).filter(a => a.status === 'improving')
  }, [state.analyses])

  const getStableMetrics = useCallback((): MetricAnalysis[] => {
    return Object.values(state.analyses).filter(a => a.status === 'stable')
  }, [state.analyses])

  // Effet pour le chargement initial
  useEffect(() => {
    // Délai aléatoire pour étaler les requêtes au chargement (0-2s)
    const delay = Math.random() * 2000
    const timeoutId = setTimeout(fetchAllMetrics, delay)
    return () => clearTimeout(timeoutId)
  }, [fetchAllMetrics])

  // Effet pour le rafraîchissement automatique
  useEffect(() => {
    if (!autoRefresh) return

    const interval = setInterval(fetchAllMetrics, refreshInterval)
    return () => clearInterval(interval)
  }, [autoRefresh, refreshInterval, fetchAllMetrics])

  // Effet pour surveiller les métriques spécifiques
  useEffect(() => {
    if (state.loading || !metricKeys.length) return

    // Vérifier quelles métriques manquent
    const missingMetrics = metricKeys.filter(key => !state.analyses[key])
    
    if (missingMetrics.length > 0) {
      // Charger les métriques manquantes
      missingMetrics.forEach(key => {
        fetchMetric(key)
      })
    }
  }, [state.loading, state.analyses, metricKeys, fetchMetric])

  return {
    // État
    ...state,
    
    // Données
    analyses: state.analyses,
    insights: state.insights,
    
    // Helpers
    getAnalysis,
    getMetricStatus,
    getMetricTrend,
    getMetricRecommendation,
    
    // Filtres
    criticalMetrics: getCriticalMetrics(),
    warningMetrics: getWarningMetrics(),
    improvingMetrics: getImprovingMetrics(),
    stableMetrics: getStableMetrics(),
    
    // Actions
    refresh: fetchAllMetrics,
    refreshMetric: fetchMetric,
    
    // Métadonnées
    hasCriticalIssues: getCriticalMetrics().length > 0,
    hasWarnings: getWarningMetrics().length > 0,
    isImproving: getImprovingMetrics().length > getCriticalMetrics().length + getWarningMetrics().length,
    isStable: getStableMetrics().length > Object.keys(state.analyses).length * 0.7,
    
    // Pourcentage de métriques par statut
    statusDistribution: {
      critical: (getCriticalMetrics().length / Object.keys(state.analyses).length) * 100,
      warning: (getWarningMetrics().length / Object.keys(state.analyses).length) * 100,
      improving: (getImprovingMetrics().length / Object.keys(state.analyses).length) * 100,
      stable: (getStableMetrics().length / Object.keys(state.analyses).length) * 100,
    },
  }
}

/**
 * Hook simplifié pour une métrique spécifique
 */
export function useDynamicMetric(metricKey: string, options?: {
  autoRefresh?: boolean
  refreshInterval?: number
}) {
  const { analyses, loading, error, refreshMetric } = useDynamicMetrics({
    autoRefresh: options?.autoRefresh,
    refreshInterval: options?.refreshInterval,
    metricKeys: [metricKey],
  })

  return {
    analysis: analyses[metricKey] || null,
    loading,
    error,
    refresh: () => refreshMetric(metricKey),
  }
}

/**
 * Hook pour les métriques principales du dashboard
 */
export function useMainDashboardMetrics() {
  const mainMetrics = getMainDashboardMetrics()
  const metricKeys = mainMetrics.map(m => m.metricKey)
  
  const { analyses, loading, error, refresh } = useDynamicMetrics({
    metricKeys,
    autoRefresh: true,
    refreshInterval: 5 * 60 * 1000,
  })

  // Formater les métriques pour l'affichage
  const formattedMetrics = mainMetrics.map(metric => ({
    ...metric,
    analysis: analyses[metric.metricKey] || null,
    displayValue: metric.label, // À combiner avec les vraies valeurs plus tard
  }))

  return {
    metrics: formattedMetrics,
    loading,
    error,
    refresh,
    hasData: Object.keys(analyses).length > 0,
  }
}