/**
 * Mapping entre les labels du dashboard et les clés de métriques
 * pour l'API d'intelligence
 */

export interface DashboardMetric {
  /** Label affiché dans le dashboard */
  label: string
  /** Clé pour l'API d'intelligence */
  metricKey: string
  /** Unité d'affichage (optionnelle) */
  unit?: string
  /** Priorité d'affichage (1 = haute) */
  priority: number
  /** Catégorie */
  category: 'performance' | 'memory' | 'system' | 'quality' | 'usage'
  /** Description */
  description: string
  /** Seuil warning (pour fallback) */
  warningThreshold?: number
  /** Seuil critical (pour fallback) */
  criticalThreshold?: number
}

export const DASHBOARD_METRICS: DashboardMetric[] = [
  {
    label: 'Total Memories',
    metricKey: 'totalMemories',
    unit: '',
    priority: 1,
    category: 'memory',
    description: 'Nombre total de souvenirs dans la base',
    warningThreshold: 500000,
    criticalThreshold: 1000000,
  },
  {
    label: 'Recent (24h)',
    metricKey: 'recentMemories',
    unit: '',
    priority: 2,
    category: 'memory',
    description: 'Nouveaux souvenirs ajoutés dans les dernières 24h',
    warningThreshold: 10, // <10 = warning
    criticalThreshold: 0, // 0 = critical
  },
  {
    label: 'Avg Salience',
    metricKey: 'avgSalience',
    unit: '',
    priority: 3,
    category: 'quality',
    description: 'Importance moyenne des souvenirs (0-1)',
    warningThreshold: 0.3, // <0.3 = warning
    criticalThreshold: 0.1, // <0.1 = critical
  },
  {
    label: 'API Requests',
    metricKey: 'totalRequests',
    unit: '',
    priority: 4,
    category: 'usage',
    description: 'Nombre total de requêtes API',
    warningThreshold: 100, // <100 = faible usage
    criticalThreshold: 0, // 0 = système down
  },
  {
    label: 'Request Errors',
    metricKey: 'errors',
    unit: '',
    priority: 5,
    category: 'quality',
    description: 'Nombre d\'erreurs dans les requêtes',
    warningThreshold: 20, // >20 = warning
    criticalThreshold: 50, // >50 = critical
  },
  {
    label: 'Memory Usage',
    metricKey: 'memoryUsage',
    unit: '%',
    priority: 6,
    category: 'system',
    description: 'Utilisation mémoire du processus',
    warningThreshold: 80, // >80% = warning
    criticalThreshold: 90, // >90% = critical
  },
  {
    label: 'Heap Used',
    metricKey: 'heapUsed',
    unit: 'MB',
    priority: 7,
    category: 'system',
    description: 'Mémoire heap utilisée',
    warningThreshold: 500, // >500MB = warning
    criticalThreshold: 800, // >800MB = critical
  },
  {
    label: 'Uptime',
    metricKey: 'uptimeDays',
    unit: 'd',
    priority: 8,
    category: 'system',
    description: 'Temps de fonctionnement continu',
    warningThreshold: 1, // <1 jour = warning (redémarrage récent)
    criticalThreshold: 0, // 0 = vient de redémarrer
  },
  {
    label: 'Peak QPS',
    metricKey: 'qpsPeak',
    unit: '',
    priority: 9,
    category: 'performance',
    description: 'Requêtes par seconde maximum',
    warningThreshold: 500, // >500 = haute charge
    criticalThreshold: 1000, // >1000 = très haute charge
  },
  {
    label: 'Avg QPS',
    metricKey: 'qpsAverage',
    unit: '',
    priority: 10,
    category: 'performance',
    description: 'Requêtes par seconde moyenne',
    warningThreshold: 1, // <1 = faible activité
    criticalThreshold: 0, // 0 = inactif
  },
  {
    label: 'Cache Hit Rate',
    metricKey: 'cacheHitRate',
    unit: '%',
    priority: 11,
    category: 'performance',
    description: 'Taux de succès du cache',
    warningThreshold: 70, // <70% = warning
    criticalThreshold: 50, // <50% = critical
  },
  {
    label: 'Error Rate',
    metricKey: 'errorRate',
    unit: '%',
    priority: 12,
    category: 'quality',
    description: 'Pourcentage d\'erreurs dans les requêtes',
    warningThreshold: 5, // >5% = warning
    criticalThreshold: 10, // >10% = critical
  },
]

/**
 * Trouve la métrique par son label
 */
export function findMetricByLabel(label: string): DashboardMetric | undefined {
  return DASHBOARD_METRICS.find(metric => 
    metric.label.toLowerCase() === label.toLowerCase() ||
    metric.label.replace(/[^a-zA-Z]/g, '').toLowerCase() === 
      label.replace(/[^a-zA-Z]/g, '').toLowerCase()
  )
}

/**
 * Trouve la métrique par sa clé
 */
export function findMetricByKey(key: string): DashboardMetric | undefined {
  return DASHBOARD_METRICS.find(metric => metric.metricKey === key)
}

/**
 * Group les métriques par catégorie
 */
export function getMetricsByCategory(): Record<string, DashboardMetric[]> {
  return DASHBOARD_METRICS.reduce((acc, metric) => {
    if (!acc[metric.category]) {
      acc[metric.category] = []
    }
    acc[metric.category].push(metric)
    return acc
  }, {} as Record<string, DashboardMetric[]>)
}

/**
 * Get metrics for the main dashboard stat cards (top 7 by priority)
 */
export function getMainDashboardMetrics(): DashboardMetric[] {
  return DASHBOARD_METRICS
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 7)
}

/**
 * Format a value for display based on metric type
 */
export function formatValueForDisplay(metric: DashboardMetric, value: any): string {
  if (value === undefined || value === null) return 'N/A'
  
  const numValue = typeof value === 'string' 
    ? parseFloat(value.replace(/[^0-9.]/g, '')) 
    : Number(value)
  
  if (isNaN(numValue)) return String(value)
  
  switch (metric.metricKey) {
    case 'totalMemories':
    case 'recentMemories':
    case 'totalRequests':
    case 'errors':
      return numValue.toLocaleString()
    
    case 'avgSalience':
    case 'errorRate':
      return numValue.toFixed(2)
    
    case 'memoryUsage':
    case 'cacheHitRate':
      return `${Math.round(numValue)}`
    
    case 'heapUsed':
      return `${Math.round(numValue)}`
    
    case 'uptimeDays':
      const days = Math.floor(numValue)
      const hours = Math.round((numValue - days) * 24)
      return `${days}d ${hours}h`
    
    case 'qpsPeak':
    case 'qpsAverage':
      return numValue.toFixed(1)
    
    default:
      return String(value)
  }
}

/**
 * Get appropriate unit for display
 */
export function getDisplayUnit(metric: DashboardMetric, value: any): string {
  if (metric.unit) return metric.unit
  
  switch (metric.metricKey) {
    case 'avgSalience':
    case 'errorRate':
      return '%'
    case 'memoryUsage':
    case 'cacheHitRate':
      return '%'
    default:
      return ''
  }
}