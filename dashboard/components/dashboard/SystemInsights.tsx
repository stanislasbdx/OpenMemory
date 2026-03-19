"use client"

import { useState, useEffect } from "react"
import { API_BASE_URL, getHeaders } from "@/lib/api"

interface SystemInsight {
  type: 'critical' | 'warning' | 'improvement' | 'info'
  title: string
  message: string
  confidence: number
  metricKey?: string
  timestamp: number
}

export function SystemInsights() {
  const [insights, setInsights] = useState<SystemInsight[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    // Délai aléatoire pour étaler les requêtes au chargement (0-3s)
    const delay = Math.random() * 3000
    const timeoutId = setTimeout(fetchInsights, delay)
    
    // Rafraîchir toutes les 15 minutes
    const interval = setInterval(fetchInsights, 15 * 60 * 1000)
    return () => {
      clearTimeout(timeoutId)
      clearInterval(interval)
    }
  }, [])

  const fetchInsights = async () => {
    try {
      setLoading(true)
      setError(null)
      
      const response = await fetch(
        `${API_BASE_URL}/dashboard/intelligence/insights`,
        { headers: getHeaders() }
      )
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      
      const data = await response.json()
      
      if (data.success && data.data?.insights) {
        setInsights(data.data.insights)
      } else {
        throw new Error("Invalid response format")
      }
    } catch (err: any) {
      console.error("[SystemInsights] Error fetching insights:", err)
      setError(err.message)
      // Fallback insights
      setInsights(getFallbackInsights())
    } finally {
      setLoading(false)
    }
  }

  const getFallbackInsights = (): SystemInsight[] => {
    return [
      {
        type: 'info',
        title: 'Intelligence Service Unavailable',
        message: 'Using fallback insights. The intelligence service may be starting up or experiencing issues.',
        confidence: 0.5,
        timestamp: Date.now(),
      },
      {
        type: 'info',
        title: 'Static Dashboard Mode',
        message: 'Dashboard is displaying static status indicators. Enable intelligence service for dynamic analysis.',
        confidence: 0.7,
        timestamp: Date.now(),
      },
    ]
  }

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'critical': return '🔴'
      case 'warning': return '🟡'
      case 'improvement': return '🟢'
      case 'info': return '🔵'
      default: return '⚪'
    }
  }

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'critical': return 'text-red-400'
      case 'warning': return 'text-amber-400'
      case 'improvement': return 'text-emerald-400'
      case 'info': return 'text-blue-400'
      default: return 'text-stone-400'
    }
  }

  const getTypeBgColor = (type: string) => {
    switch (type) {
      case 'critical': return 'bg-red-900/20'
      case 'warning': return 'bg-amber-900/20'
      case 'improvement': return 'bg-emerald-900/20'
      case 'info': return 'bg-blue-900/20'
      default: return 'bg-stone-900/20'
    }
  }

  const getTypeBorderColor = (type: string) => {
    switch (type) {
      case 'critical': return 'border-red-800/50'
      case 'warning': return 'border-amber-800/50'
      case 'improvement': return 'border-emerald-800/50'
      case 'info': return 'border-blue-800/50'
      default: return 'border-stone-800/50'
    }
  }

  const formatTime = (timestamp: number) => {
    const now = Date.now()
    const diff = now - timestamp
    
    if (diff < 60000) return 'Just now'
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`
    return `${Math.floor(diff / 86400000)}d ago`
  }

  if (loading && insights.length === 0) {
    return (
      <div className="bg-transparent rounded-xl p-6 border border-[#27272a]">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold text-[#f4f4f5]">System Insights</h2>
          <div className="h-6 w-20 bg-stone-800 rounded animate-pulse"></div>
        </div>
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-16 bg-stone-800 rounded animate-pulse"></div>
          ))}
        </div>
      </div>
    )
  }

  const criticalInsights = insights.filter(i => i.type === 'critical')
  const warningInsights = insights.filter(i => i.type === 'warning')
  const improvementInsights = insights.filter(i => i.type === 'improvement')
  const infoInsights = insights.filter(i => i.type === 'info')

  const displayInsights = expanded 
    ? insights 
    : [...criticalInsights, ...warningInsights, ...improvementInsights].slice(0, 3)

  return (
    <div className="bg-transparent rounded-xl p-6 border border-[#27272a] hover:border-zinc-600 transition-colors duration-200">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold text-[#f4f4f5]">System Insights</h2>
          {error && (
            <span className="text-xs px-2 py-1 bg-amber-900/30 text-amber-400 rounded">
              Fallback
            </span>
          )}
        </div>
        
        <div className="flex items-center gap-3">
          {/* Badges de statut */}
          {criticalInsights.length > 0 && (
            <span className="text-xs px-2 py-1 bg-red-900/30 text-red-400 rounded flex items-center gap-1">
              🔴 {criticalInsights.length}
            </span>
          )}
          {warningInsights.length > 0 && (
            <span className="text-xs px-2 py-1 bg-amber-900/30 text-amber-400 rounded flex items-center gap-1">
              🟡 {warningInsights.length}
            </span>
          )}
          {improvementInsights.length > 0 && (
            <span className="text-xs px-2 py-1 bg-emerald-900/30 text-emerald-400 rounded flex items-center gap-1">
              🟢 {improvementInsights.length}
            </span>
          )}
          
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-xs text-[#8a8a8a] hover:text-[#e6e6e6] transition-colors"
          >
            {expanded ? 'Show less' : `Show all (${insights.length})`}
          </button>
        </div>
      </div>

      {error && !loading && (
        <div className="mb-4 p-3 bg-amber-900/20 border border-amber-800/50 rounded-lg">
          <p className="text-sm text-amber-400">
            ⚠️ {error}. Displaying fallback insights.
          </p>
        </div>
      )}

      {displayInsights.length === 0 ? (
        <div className="text-center py-8">
          <div className="text-4xl mb-3">📊</div>
          <p className="text-stone-500">No insights generated yet.</p>
          <p className="text-sm text-stone-600 mt-1">
            The system needs more data to generate meaningful insights.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayInsights.map((insight, index) => (
            <div
              key={index}
              className={`
                p-4 rounded-lg border transition-all duration-200
                ${getTypeBgColor(insight.type)}
                ${getTypeBorderColor(insight.type)}
                hover:opacity-90
              `}
            >
              <div className="flex items-start gap-3">
                <div className="text-xl mt-0.5">{getTypeIcon(insight.type)}</div>
                
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className={`font-medium ${getTypeColor(insight.type)}`}>
                      {insight.title}
                    </h3>
                    <div className="flex items-center gap-2">
                      {insight.confidence < 0.8 && (
                        <span className="text-xs text-stone-500" title={`Confidence: ${(insight.confidence * 100).toFixed(0)}%`}>
                          ({Math.round(insight.confidence * 100)}%)
                        </span>
                      )}
                      <span className="text-xs text-stone-500">
                        {formatTime(insight.timestamp)}
                      </span>
                    </div>
                  </div>
                  
                  <p className="text-sm text-stone-300">
                    {insight.message}
                  </p>
                  
                  {insight.metricKey && (
                    <div className="mt-2">
                      <span className="text-xs px-2 py-1 bg-stone-800/50 text-stone-400 rounded">
                        Metric: {insight.metricKey}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Refresh button */}
      <div className="mt-4 pt-4 border-t border-[#27272a] flex justify-between items-center">
        <button
          onClick={fetchInsights}
          disabled={loading}
          className="text-xs text-[#8a8a8a] hover:text-[#e6e6e6] transition-colors disabled:opacity-50"
        >
          {loading ? 'Refreshing...' : 'Refresh insights'}
        </button>
        
        <div className="text-xs text-stone-600">
          {insights.length > 0 && (
            <>
              {criticalInsights.length > 0 && (
                <span className="inline-flex items-center gap-1 mr-3">
                  <span className="w-2 h-2 rounded-full bg-red-500"></span>
                  {criticalInsights.length} critical
                </span>
              )}
              {warningInsights.length > 0 && (
                <span className="inline-flex items-center gap-1 mr-3">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  {warningInsights.length} warnings
                </span>
              )}
              {improvementInsights.length > 0 && (
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  {improvementInsights.length} improvements
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}