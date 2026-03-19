"use client"

import { useState, useEffect } from "react"
import { API_BASE_URL, getHeaders } from "@/lib/api"
import { getStatusColor } from "@/lib/colors"

interface DynamicStatCardProps {
  /** Label de la métrique */
  label: string
  /** Clé de la métrique pour l'API d'intelligence */
  metricKey: string
  /** Valeur affichée (peut être différente de la valeur analysée) */
  displayValue: any
  /** Unité optionnelle */
  unit?: string
  /** Afficher la tendance */
  showTrend?: boolean
  /** Afficher la recommandation au hover */
  showRecommendation?: boolean
  /** Taille compacte */
  compact?: boolean
}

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

export function DynamicStatCard({ 
  label, 
  metricKey, 
  displayValue, 
  unit, 
  showTrend = true,
  showRecommendation = true,
  compact = false
}: DynamicStatCardProps) {
  const [analysis, setAnalysis] = useState<MetricAnalysis | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showTooltip, setShowTooltip] = useState(false)

  useEffect(() => {
    // Délai aléatoire pour étaler les requêtes au chargement (0-2s)
    const delay = Math.random() * 2000
    const timeoutId = setTimeout(fetchMetricAnalysis, delay)
    
    // Rafraîchir toutes les 10 minutes
    const interval = setInterval(fetchMetricAnalysis, 10 * 60 * 1000)
    return () => {
      clearTimeout(timeoutId)
      clearInterval(interval)
    }
  }, [metricKey])

  const fetchMetricAnalysis = async () => {
    try {
      setLoading(true)
      setError(null)
      
      const response = await fetch(
        `${API_BASE_URL}/dashboard/intelligence/metric/${metricKey}`,
        { headers: getHeaders() }
      )
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      
      const data = await response.json()
      
      if (data.success && data.data?.analysis) {
        setAnalysis(data.data.analysis)
      } else {
        throw new Error("Invalid response format")
      }
    } catch (err: any) {
      console.error(`[DynamicStatCard] Error fetching analysis for ${metricKey}:`, err)
      setError(err.message)
      // Fallback vers un statut par défaut basé sur la valeur
      setAnalysis(createFallbackAnalysis())
    } finally {
      setLoading(false)
    }
  }

  const createFallbackAnalysis = (): MetricAnalysis => {
    // Fallback simple basé sur des règles de base
    let status: MetricAnalysis['status'] = 'stable'
    let trend: MetricAnalysis['trend'] = 'stable'
    
    // Règles de fallback basiques
    if (metricKey.includes('error') || metricKey.includes('Error')) {
      const numValue = typeof displayValue === 'string' 
        ? parseFloat(displayValue.replace(/[^0-9.]/g, '')) 
        : Number(displayValue)
      
      if (numValue > 10) status = 'critical'
      else if (numValue > 5) status = 'warning'
    }
    
    if (metricKey.includes('Usage') || metricKey.includes('usage')) {
      const numValue = typeof displayValue === 'string'
        ? parseFloat(displayValue.replace(/[^0-9.]/g, ''))
        : Number(displayValue)
      
      if (numValue > 90) status = 'critical'
      else if (numValue > 80) status = 'warning'
    }
    
    return {
      key: metricKey,
      current: 0,
      previous: 0,
      trend,
      rateOfChange: 0,
      status,
      confidence: 0.5,
      timestamp: Date.now(),
      period: '24h',
      recommendation: 'Using fallback analysis. Intelligence service may be unavailable.',
    }
  }

  const getTrendIcon = (trend: string) => {
    switch (trend) {
      case 'up': return '↗'
      case 'down': return '↘'
      case 'stable': return '→'
      default: return '·'
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'critical': return '🔴'
      case 'warning': return '🟡'
      case 'improving': return '🟢'
      case 'stable': return '🟢'
      case 'monitoring': return '🔵'
      default: return '⚪'
    }
  }

  const getStatusText = (status: string) => {
    switch (status) {
      case 'critical': return 'Critical'
      case 'warning': return 'Warning'
      case 'improving': return 'Improving'
      case 'stable': return 'Stable'
      case 'monitoring': return 'Monitoring'
      default: return 'Unknown'
    }
  }

  const formatRateOfChange = (rate: number) => {
    if (rate === 0) return ''
    const sign = rate > 0 ? '+' : ''
    return `${sign}${rate.toFixed(1)}%`
  }

  if (loading && !analysis) {
    return (
      <div className="bg-transparent rounded-lg p-4 border border-[#27272a] animate-pulse">
        <div className="h-3 bg-stone-800 rounded w-1/2 mb-3"></div>
        <div className="h-7 bg-stone-800 rounded w-3/4 mb-2"></div>
        <div className="h-3 bg-stone-800 rounded w-1/3"></div>
      </div>
    )
  }

  const currentAnalysis = analysis || createFallbackAnalysis()
  const statusColor = getStatusColor(getStatusText(currentAnalysis.status))
  const trendIcon = getTrendIcon(currentAnalysis.trend)
  const statusIcon = getStatusIcon(currentAnalysis.status)
  const rateText = formatRateOfChange(currentAnalysis.rateOfChange)

  return (
    <div 
      className={`
        bg-transparent rounded-lg p-4 border transition-colors duration-200
        ${currentAnalysis.status === 'critical' ? 'border-red-900/50 hover:border-red-700' :
          currentAnalysis.status === 'warning' ? 'border-amber-900/50 hover:border-amber-700' :
          'border-[#27272a] hover:border-zinc-600'}
        relative
        ${compact ? 'p-3' : 'p-4'}
      `}
      onMouseEnter={() => showRecommendation && setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      {/* Label */}
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#8a8a8a]">
          {label}
        </p>
        {showTrend && currentAnalysis.trend !== 'stable' && (
          <span className="text-xs text-[#6b7280]" title={`Trend: ${currentAnalysis.trend}`}>
            {trendIcon} {rateText}
          </span>
        )}
      </div>

      {/* Value */}
      <div className="flex items-baseline gap-1 mb-1">
        <h3 className={`font-bold ${compact ? 'text-xl' : 'text-2xl'} text-[#f4f4f5]`}>
          {displayValue}
        </h3>
        {unit && <span className="text-xs text-[#6b7280]">{unit}</span>}
      </div>

      {/* Status */}
      <div className="flex items-center gap-2">
        <span className="text-sm">{statusIcon}</span>
        <p className={`text-xs ${statusColor} font-medium`}>
          {getStatusText(currentAnalysis.status)}
          {currentAnalysis.confidence < 0.7 && (
            <span className="text-[#6b7280] ml-1" title={`Confidence: ${(currentAnalysis.confidence * 100).toFixed(0)}%`}>
              (~)
            </span>
          )}
        </p>
      </div>

      {/* Error indicator */}
      {error && (
        <div className="mt-2 text-xs text-amber-500">
          ⚠️ Using fallback analysis
        </div>
      )}

      {/* Tooltip with recommendation */}
      {showTooltip && currentAnalysis.recommendation && (
        <div className="absolute z-10 bottom-full left-1/2 transform -translate-x-1/2 mb-2 w-64 p-3 bg-stone-900 border border-stone-700 rounded-lg shadow-lg">
          <div className="text-xs text-stone-300 mb-1">
            <strong>Insight:</strong> {currentAnalysis.recommendation}
          </div>
          <div className="text-xs text-stone-500 mt-2 pt-2 border-t border-stone-800">
            <div>Trend: {currentAnalysis.trend}</div>
            <div>Confidence: {(currentAnalysis.confidence * 100).toFixed(0)}%</div>
            <div>Period: {currentAnalysis.period}</div>
          </div>
          <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-1/2 rotate-45 w-2 h-2 bg-stone-900 border-r border-b border-stone-700"></div>
        </div>
      )}

      {/* Debug info (dev only) */}
      {process.env.NODE_ENV === 'development' && (
        <div className="mt-2 text-xs text-stone-600">
          <div>Key: {metricKey}</div>
          <div>Source: {analysis ? 'intelligence' : 'fallback'}</div>
        </div>
      )}
    </div>
  )
}