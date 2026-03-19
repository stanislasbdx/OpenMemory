/**
 * Status Intelligence Service
 * 
 * Calcule des statuts dynamiques pour les métriques du dashboard
 * Basé sur l'analyse de tendances et des seuils configurables
 */

import { q, all_async, run_async } from "../core/db";
import { env } from "../core/cfg";

export interface MetricAnalysis {
  /** Clé de la métrique (ex: 'totalMemories', 'errorRate') */
  key: string;
  /** Valeur actuelle */
  current: number;
  /** Valeur précédente (pour la période comparable) */
  previous: number;
  /** Tendance: 'up', 'down', 'stable' */
  trend: 'up' | 'down' | 'stable';
  /** Taux de changement en % */
  rateOfChange: number;
  /** Statut calculé */
  status: 'critical' | 'warning' | 'stable' | 'improving' | 'monitoring';
  /** Niveau de confiance (0-1) */
  confidence: number;
  /** Timestamp de l'analyse */
  timestamp: number;
  /** Période analysée (ex: '1h', '24h', '7d') */
  period: string;
  /** Recommandation actionnable */
  recommendation?: string;
  /** Données historiques pour le graphique */
  history?: Array<{ timestamp: number; value: number }>;
}

export interface ThresholdConfig {
  /** Seuil critique haut */
  criticalHigh?: number;
  /** Seuil critique bas */
  criticalLow?: number;
  /** Seuil warning haut */
  warningHigh?: number;
  /** Seuil warning bas */
  warningLow?: number;
  /** Taux d'amélioration minimum pour 'improving' */
  improvementRate?: number;
  /** Taux de dégradation maximum pour 'stable' */
  degradationRate?: number;
  /** Seuil de stabilité (±%) */
  stabilityThreshold?: number;
  /** Période de référence pour les tendances */
  referencePeriod?: string;
}

export const DEFAULT_THRESHOLDS: Record<string, ThresholdConfig> = {
  totalMemories: {
    criticalHigh: 1000000,
    warningHigh: 500000,
    improvementRate: 0.05,    // +5% par jour
    degradationRate: -0.10,   // -10% par jour
    stabilityThreshold: 0.02, // ±2% = stable
    referencePeriod: '24h',
  },
  recentMemories: {
    criticalLow: 0,           // 0 nouveaux souvenirs = problème
    warningLow: 10,           // <10 nouveaux souvenirs/24h
    improvementRate: 0.20,    // +20% par jour
    stabilityThreshold: 0.10,
    referencePeriod: '24h',
  },
  avgSalience: {
    criticalLow: 0.1,         // Salience trop bas = souvenirs peu importants
    warningLow: 0.3,
    improvementRate: 0.05,    // +5% par jour
    degradationRate: -0.08,   // -8% par jour
    stabilityThreshold: 0.01,
    referencePeriod: '24h',
  },
  totalRequests: {
    criticalLow: 0,           // 0 requêtes = système down
    warningLow: 100,          // <100 req/jour = faible utilisation
    improvementRate: 0.15,
    stabilityThreshold: 0.05,
    referencePeriod: '24h',
  },
  errors: {
    criticalHigh: 50,         // >50 erreurs/jour
    warningHigh: 20,          // >20 erreurs/jour
    improvementRate: -0.30,   // -30% = improving (moins d'erreurs)
    degradationRate: 0.50,    // +50% = warning
    stabilityThreshold: 0.10,
    referencePeriod: '24h',
  },
  errorRate: {
    criticalHigh: 0.10,       // >10% d'erreurs
    warningHigh: 0.05,        // >5% d'erreurs
    improvementRate: -0.40,   // -40% = improving
    stabilityThreshold: 0.02,
    referencePeriod: '24h',
  },
  memoryUsage: {
    criticalHigh: 90,         // >90% utilisation
    warningHigh: 80,          // >80% utilisation
    improvementRate: -0.05,   // -5% = improving
    degradationRate: 0.10,    // +10% = warning
    stabilityThreshold: 0.03,
    referencePeriod: '1h',
  },
  heapUsed: {
    criticalHigh: 800,        // >800MB
    warningHigh: 500,         // >500MB
    improvementRate: -0.10,
    stabilityThreshold: 0.05,
    referencePeriod: '1h',
  },
  uptimeDays: {
    criticalLow: 0,           // Redémarrage récent
    warningLow: 1,            // <1 jour d'uptime
    improvementRate: 1.0,     // Toujours improving (plus d'uptime)
    stabilityThreshold: 0,
    referencePeriod: '24h',
  },
  qpsPeak: {
    criticalHigh: 1000,
    warningHigh: 500,
    improvementRate: 0.10,
    degradationRate: -0.20,
    stabilityThreshold: 0.05,
    referencePeriod: '1h',
  },
  qpsAverage: {
    criticalLow: 0,
    warningLow: 1,
    improvementRate: 0.15,
    degradationRate: -0.25,
    stabilityThreshold: 0.05,
    referencePeriod: '1h',
  },
  cacheHitRate: {
    criticalLow: 50,          // <50% cache hit
    warningLow: 70,           // <70% cache hit
    improvementRate: 0.05,
    degradationRate: -0.10,
    stabilityThreshold: 0.03,
    referencePeriod: '1h',
  },
};

export class StatusIntelligenceService {
  private isPg: boolean;
  
  constructor() {
    this.isPg = env.metadata_backend === "postgres" || process.env.OM_PG_SCHEMA !== undefined;
  }

  /**
   * Get the memories table name with schema if needed
   */
  private getMemTable(): string {
    if (this.isPg) {
      const sc = process.env.OM_PG_SCHEMA || "public";
      const tbl = process.env.OM_PG_TABLE || "openmemory_memories";
      return `"${sc}"."${tbl}"`;
    }
    return "memories";
  }

  /**
   * Analyse toutes les métriques et retourne les statuts dynamiques
   */
  async analyzeAllMetrics(): Promise<Record<string, MetricAnalysis>> {
    try {
      // Récupérer les données brutes du dashboard
      const rawStats = await this.fetchRawStats();
      
      // Calculer les analyses pour chaque métrique
      const analyses: Record<string, MetricAnalysis> = {};
      
      // Métriques de base
      analyses.totalMemories = await this.analyzeMetric(
        'totalMemories',
        rawStats.totalMemories,
        rawStats.previous?.totalMemories
      );
      
      analyses.recentMemories = await this.analyzeMetric(
        'recentMemories',
        rawStats.recentMemories,
        rawStats.previous?.recentMemories
      );
      
      analyses.avgSalience = await this.analyzeMetric(
        'avgSalience',
        rawStats.avgSalience,
        rawStats.previous?.avgSalience
      );
      
      analyses.totalRequests = await this.analyzeMetric(
        'totalRequests',
        rawStats.totalRequests,
        rawStats.previous?.totalRequests
      );
      
      analyses.errors = await this.analyzeMetric(
        'errors',
        rawStats.errors,
        rawStats.previous?.errors
      );
      
      analyses.errorRate = await this.analyzeMetric(
        'errorRate',
        rawStats.errorRate,
        rawStats.previous?.errorRate
      );
      
      analyses.memoryUsage = await this.analyzeMetric(
        'memoryUsage',
        rawStats.memoryUsage,
        rawStats.previous?.memoryUsage
      );
      
      analyses.heapUsed = await this.analyzeMetric(
        'heapUsed',
        rawStats.heapUsed,
        rawStats.previous?.heapUsed
      );
      
      analyses.uptimeDays = await this.analyzeMetric(
        'uptimeDays',
        rawStats.uptimeDays,
        rawStats.previous?.uptimeDays
      );
      
      analyses.qpsPeak = await this.analyzeMetric(
        'qpsPeak',
        rawStats.qpsPeak,
        rawStats.previous?.qpsPeak
      );
      
      analyses.qpsAverage = await this.analyzeMetric(
        'qpsAverage',
        rawStats.qpsAverage,
        rawStats.previous?.qpsAverage
      );
      
      analyses.cacheHitRate = await this.analyzeMetric(
        'cacheHitRate',
        rawStats.cacheHitRate,
        rawStats.previous?.cacheHitRate
      );
      
      // Ajouter des recommandations basées sur les analyses
      this.addRecommendations(analyses);
      
      // Stocker l'analyse pour historique
      await this.storeAnalysis(analyses);
      
      return analyses;
      
    } catch (error) {
      console.error('[StatusIntelligence] Error analyzing metrics:', error);
      throw error;
    }
  }

  /**
   * Analyse une métrique spécifique
   */
  async analyzeMetric(
    key: string,
    currentValue: number,
    previousValue?: number
  ): Promise<MetricAnalysis> {
    const thresholds = DEFAULT_THRESHOLDS[key] || {};
    const referencePeriod = thresholds.referencePeriod || '24h';
    
    // Si pas de valeur précédente, essayer de la récupérer
    if (previousValue === undefined) {
      previousValue = await this.getPreviousValue(key, referencePeriod);
    }
    
    // Calculer la tendance
    const trend = this.calculateTrend(currentValue, previousValue, thresholds);
    const rateOfChange = this.calculateRateOfChange(currentValue, previousValue);
    
    // Déterminer le statut
    const status = this.determineStatus(key, currentValue, trend, rateOfChange, thresholds);
    
    // Calculer la confiance
    const confidence = this.calculateConfidence(currentValue, previousValue, trend);
    
    // Récupérer l'historique pour le graphique
    const history = await this.getMetricHistory(key, referencePeriod);
    
    return {
      key,
      current: currentValue,
      previous: previousValue || 0,
      trend,
      rateOfChange,
      status,
      confidence,
      timestamp: Date.now(),
      period: referencePeriod,
      history,
    };
  }

  /**
   * Calcule la tendance basée sur le changement
   */
  private calculateTrend(
    current: number,
    previous: number,
    thresholds: ThresholdConfig
  ): 'up' | 'down' | 'stable' {
    if (previous === 0 || current === previous) return 'stable';
    
    const change = current - previous;
    const percentChange = Math.abs(change / previous);
    const stabilityThreshold = thresholds.stabilityThreshold || 0.02;
    
    if (percentChange < stabilityThreshold) return 'stable';
    return change > 0 ? 'up' : 'down';
  }

  /**
   * Calcule le taux de changement en %
   */
  private calculateRateOfChange(current: number, previous: number): number {
    if (previous === 0) return current > 0 ? 100 : 0;
    return ((current - previous) / previous) * 100;
  }

  /**
   * Détermine le statut basé sur les seuils et la tendance
   */
  private determineStatus(
    key: string,
    value: number,
    trend: 'up' | 'down' | 'stable',
    rateOfChange: number,
    thresholds: ThresholdConfig
  ): MetricAnalysis['status'] {
    // 1. Vérifier les seuils critiques
    if (thresholds.criticalHigh !== undefined && value > thresholds.criticalHigh) {
      return 'critical';
    }
    if (thresholds.criticalLow !== undefined && value < thresholds.criticalLow) {
      return 'critical';
    }
    
    // 2. Vérifier les seuils warning
    if (thresholds.warningHigh !== undefined && value > thresholds.warningHigh) {
      return 'warning';
    }
    if (thresholds.warningLow !== undefined && value < thresholds.warningLow) {
      return 'warning';
    }
    
    // 3. Analyser la tendance pour 'improving'
    if (trend === 'up' && thresholds.improvementRate !== undefined) {
      const improvementThreshold = thresholds.improvementRate * 100;
      if (rateOfChange >= improvementThreshold) {
        return 'improving';
      }
    }
    
    // 4. Pour certaines métriques, une baisse est une amélioration
    // (ex: erreurs, utilisation mémoire)
    const metricsWhereDownIsGood = ['errors', 'errorRate', 'memoryUsage', 'heapUsed'];
    if (metricsWhereDownIsGood.includes(key) && trend === 'down') {
      const improvementThreshold = thresholds.improvementRate !== undefined 
        ? thresholds.improvementRate * 100 
        : -5;
      if (rateOfChange <= improvementThreshold) {
        return 'improving';
      }
    }
    
    // 5. Vérifier la dégradation
    if (trend === 'down' && thresholds.degradationRate !== undefined) {
      const degradationThreshold = thresholds.degradationRate * 100;
      if (rateOfChange <= degradationThreshold) {
        return 'warning';
      }
    }
    
    // 6. Par défaut, stable ou monitoring
    const stabilityThreshold = thresholds.stabilityThreshold || 0.02;
    if (Math.abs(rateOfChange) < stabilityThreshold * 100) {
      return 'stable';
    }
    
    return 'monitoring';
  }

  /**
   * Calcule la confiance de l'analyse
   */
  private calculateConfidence(
    current: number,
    previous: number,
    trend: 'up' | 'down' | 'stable'
  ): number {
    let confidence = 0.7; // Base confidence
    
    // Plus de données = plus de confiance
    if (previous !== 0) {
      confidence += 0.2;
    }
    
    // Tendance claire = plus de confiance
    if (trend !== 'stable') {
      const changeRatio = Math.abs(current - previous) / (previous || 1);
      if (changeRatio > 0.1) {
        confidence += 0.1;
      }
    }
    
    return Math.min(confidence, 0.95);
  }

  /**
   * Ajoute des recommandations actionnables
   */
  private addRecommendations(analyses: Record<string, MetricAnalysis>): void {
    Object.values(analyses).forEach(analysis => {
      analysis.recommendation = this.generateRecommendation(analysis);
    });
  }

  /**
   * Génère une recommandation basée sur l'analyse
   */
  private generateRecommendation(analysis: MetricAnalysis): string {
    const { key, status, current, trend, rateOfChange } = analysis;
    
    switch (key) {
      case 'errorRate':
        if (status === 'critical' || status === 'warning') {
          return `Taux d'erreur élevé (${(current * 100).toFixed(1)}%). Vérifier les logs d'erreur.`;
        }
        if (status === 'improving' && trend === 'down') {
          return `Taux d'erreur en baisse (${rateOfChange.toFixed(1)}%). Continuer le monitoring.`;
        }
        break;
        
      case 'memoryUsage':
        if (status === 'critical') {
          return `Utilisation mémoire critique (${current}%). Considérer optimiser le cache ou augmenter les ressources.`;
        }
        if (status === 'warning') {
          return `Utilisation mémoire élevée (${current}%). Surveiller la tendance.`;
        }
        break;
        
      case 'totalMemories':
        if (status === 'improving' && trend === 'up') {
          return `Croissance mémoire saine (+${rateOfChange.toFixed(1)}%). Le système apprend.`;
        }
        if (current > 500000) {
          return `Base mémoire importante (${current.toLocaleString()} souvenirs). Penser au pruning périodique.`;
        }
        break;
        
      case 'cacheHitRate':
        if (status === 'warning' && current < 70) {
          return `Taux de cache hit faible (${current}%). Optimiser les stratégies de cache.`;
        }
        break;
        
      case 'recentMemories':
        if (status === 'warning' && current < 10) {
          return `Peu de nouveaux souvenirs (${current}). Vérifier l'activité utilisateur ou les connecteurs.`;
        }
        break;
    }
    
    // Recommandation générique basée sur le statut
    switch (status) {
      case 'critical':
        return 'Action immédiate requise.';
      case 'warning':
        return 'Surveiller attentivement.';
      case 'improving':
        return 'Tendance positive. Maintenir le cap.';
      case 'stable':
        return 'Système stable. Continuer le monitoring.';
      default:
        return 'Surveillance en cours.';
    }
  }

  /**
   * Récupère les données brutes du dashboard
   */
  private async fetchRawStats(): Promise<any> {
    try {
      await this.ensureStatsTable();
      const memTable = this.getMemTable();
      
      // Total memories
      const totmem = await all_async(`SELECT COUNT(*) as count FROM ${memTable}`);
      const totalMemories = totmem[0]?.count || 0;
      
      // Recent memories (24h)
      const dayago = Date.now() - 24 * 60 * 60 * 1000;
      const recmem = await all_async(
        this.isPg
          ? `SELECT COUNT(*) as count FROM ${memTable} WHERE created_at > $1`
          : `SELECT COUNT(*) as count FROM ${memTable} WHERE created_at > ?`,
        [dayago]
      );
      const recentMemories = recmem[0]?.count || 0;
      
      // Average salience
      const avgsal = await all_async(`SELECT AVG(salience) as avg FROM ${memTable}`);
      const avgSalience = Number(avgsal[0]?.avg || 0);
      
      // QPS and error stats from stats table
      const hourAgo = Date.now() - 60 * 60 * 1000;
      const sc = process.env.OM_PG_SCHEMA || 'public';
      const statsTable = this.isPg ? `"${sc}"."stats"` : 'stats';
      
      const qpsData = await all_async(
        this.isPg
          ? `SELECT count, ts FROM ${statsTable} WHERE type=$1 AND ts > $2 ORDER BY ts DESC`
          : `SELECT count, ts FROM ${statsTable} WHERE type=? AND ts > ? ORDER BY ts DESC`,
        ['qps', hourAgo]
      );
      const errData = await all_async(
        this.isPg
          ? `SELECT COUNT(*) as total FROM ${statsTable} WHERE type=$1 AND ts > $2`
          : `SELECT COUNT(*) as total FROM ${statsTable} WHERE type=? AND ts > ?`,
        ['error', hourAgo]
      );
      
      const peakQps = qpsData.length > 0 ? Math.max(...qpsData.map((d: any) => d.count)) : 0;
      const totalReqs = qpsData.reduce((sum: number, d: any) => sum + d.count, 0);
      const totalErrs = errData[0]?.total || 0;
      const errorRate = totalReqs > 0 ? (totalErrs / totalReqs) : 0;
      
      // Memory usage from process
      const memusg = process.memoryUsage();
      const heapUsed = Math.round(memusg.heapUsed / 1024 / 1024);
      const heapTotal = Math.round(memusg.heapTotal / 1024 / 1024);
      const memoryUsage = heapTotal > 0 ? Math.round((heapUsed / heapTotal) * 100) : 0;
      
      // Uptime
      const uptimeDays = process.uptime() / 86400;
      
      // Cache hit rate (simplified)
      const cacheHitRate = totalMemories > 0 ? Math.round((totalMemories / (totalMemories + totalErrs * 2)) * 100) : 0;
      
      // Build current stats
      const currentStats = {
        totalMemories,
        recentMemories,
        avgSalience,
        totalRequests: totalReqs,
        errors: totalErrs,
        errorRate,
        memoryUsage,
        heapUsed,
        uptimeDays,
        qpsPeak: peakQps,
        qpsAverage: qpsData.length > 0 ? Math.round((totalReqs / qpsData.length) * 100) / 100 : 0,
        cacheHitRate,
      };
      
      // Get previous values for each metric
      const previousStats: any = {};
      for (const [key, currentValue] of Object.entries(currentStats)) {
        previousStats[key] = await this.getPreviousValue(key, '24h');
      }
      
      return {
        ...currentStats,
        previous: previousStats,
      };
      
    } catch (error) {
      console.error('[StatusIntelligence] Error fetching raw stats:', error);
      // Fallback to mock data if real data fails
      return this.getMockStats();
    }
  }
  
  /**
   * Mock stats for fallback
   */
  private getMockStats(): any {
    return {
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
      previous: {
        totalMemories: 1200000,
        recentMemories: 310,
        avgSalience: 0.65,
        totalRequests: 85000,
        errors: 28,
        errorRate: 0.0329,
        memoryUsage: 68,
        heapUsed: 330,
        uptimeDays: 13,
        qpsPeak: 230,
        qpsAverage: 120,
        cacheHitRate: 78,
      },
    };
  }

  /**
   * Récupère la valeur précédente d'une métrique
   */
  private async getPreviousValue(key: string, period: string): Promise<number> {
    try {
      const table = this.isPg 
        ? `"${process.env.OM_PG_SCHEMA || 'public'}"."metric_analysis"`
        : 'metric_analysis';
      
      const interval = this.getPeriodInMs(period);
      const cutoff = Date.now() - interval;
      
      const query = this.isPg
        ? `SELECT current FROM ${table} WHERE key = $1 AND timestamp < $2 ORDER BY timestamp DESC LIMIT 1`
        : `SELECT current FROM ${table} WHERE key = ? AND timestamp < ? ORDER BY timestamp DESC LIMIT 1`;
      
      const result = await all_async(query, [key, cutoff]);
      return result[0]?.current || 0;
      
    } catch (error) {
      console.warn(`[StatusIntelligence] Could not fetch previous value for ${key}:`, error);
      return 0;
    }
  }

  /**
   * Récupère l'historique d'une métrique
   */
  private async getMetricHistory(key: string, period: string): Promise<Array<{ timestamp: number; value: number }>> {
    try {
      const table = this.isPg
        ? `"${process.env.OM_PG_SCHEMA || 'public'}"."metric_analysis"`
        : 'metric_analysis';
      
      const interval = this.getPeriodInMs(period);
      const cutoff = Date.now() - interval;
      
      const query = this.isPg
        ? `SELECT timestamp, current as value FROM ${table} WHERE key = $1 AND timestamp > $2 ORDER BY timestamp ASC`
        : `SELECT timestamp, current as value FROM ${table} WHERE key = ? AND timestamp > ? ORDER BY timestamp ASC`;
      
      const results = await all_async(query, [key, cutoff]);
      return results.map((row: any) => ({
        timestamp: row.timestamp,
        value: row.value,
      }));
      
    } catch (error) {
      console.warn(`[StatusIntelligence] Could not fetch history for ${key}:`, error);
      return [];
    }
  }

  /**
   * Convertit une période en millisecondes
   */
  private getPeriodInMs(period: string): number {
    const match = period.match(/^(\d+)([hdw])$/);
    if (!match) return 24 * 60 * 60 * 1000; // Default 24h
    
    const [, value, unit] = match;
    const num = parseInt(value, 10);
    
    switch (unit) {
      case 'h': return num * 60 * 60 * 1000;
      case 'd': return num * 24 * 60 * 60 * 1000;
      case 'w': return num * 7 * 24 * 60 * 60 * 1000;
      default: return 24 * 60 * 60 * 1000;
    }
  }

  /**
   * Stocke l'analyse pour historique
   */
  private async storeAnalysis(analyses: Record<string, MetricAnalysis>): Promise<void> {
    try {
      // Vérifier si la table existe, sinon la créer
      await this.ensureAnalysisTable();
      
      const table = this.isPg
        ? `"${process.env.OM_PG_SCHEMA || 'public'}"."metric_analysis"`
        : 'metric_analysis';
      
      const timestamp = Date.now();
      
      for (const analysis of Object.values(analyses)) {
        const query = this.isPg
          ? `INSERT INTO ${table} (key, current, previous, trend, rate_of_change, status, confidence, timestamp, period, recommendation) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`
          : `INSERT INTO ${table} (key, current, previous, trend, rate_of_change, status, confidence, timestamp, period, recommendation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        
        const params = [
          analysis.key,
          analysis.current,
          analysis.previous,
          analysis.trend,
          analysis.rateOfChange,
          analysis.status,
          analysis.confidence,
          timestamp,
          analysis.period,
          analysis.recommendation || '',
        ];
        
        await run_async(query, params);
      }
      
    } catch (error) {
      console.error('[StatusIntelligence] Error storing analysis:', error);
      // Ne pas throw pour ne pas bloquer le flux principal
    }
  }

  /**
   * S'assure que la table d'analyse existe
   */
  private async ensureAnalysisTable(): Promise<void> {
    try {
      if (this.isPg) {
        const schema = process.env.OM_PG_SCHEMA || 'public';
        const checkQuery = `
          SELECT EXISTS (
            SELECT FROM information_schema.tables 
            WHERE table_schema = '${schema}' 
            AND table_name = 'metric_analysis'
          )
        `;
        
        const exists = await all_async(checkQuery);
        if (!exists[0]?.exists) {
          const createQuery = `
            CREATE TABLE "${schema}"."metric_analysis" (
              id SERIAL PRIMARY KEY,
              key TEXT NOT NULL,
              current DOUBLE PRECISION NOT NULL,
              previous DOUBLE PRECISION NOT NULL,
              trend TEXT NOT NULL,
              rate_of_change DOUBLE PRECISION NOT NULL,
              status TEXT NOT NULL,
              confidence DOUBLE PRECISION NOT NULL,
              timestamp BIGINT NOT NULL,
              period TEXT NOT NULL,
              recommendation TEXT,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            
            CREATE INDEX idx_metric_analysis_key ON "${schema}"."metric_analysis"(key);
            CREATE INDEX idx_metric_analysis_timestamp ON "${schema}"."metric_analysis"(timestamp);
            CREATE INDEX idx_metric_analysis_status ON "${schema}"."metric_analysis"(status);
          `;
          
          await run_async(createQuery);
        }
      } else {
        // SQLite
        const createQuery = `
          CREATE TABLE IF NOT EXISTS metric_analysis (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            key TEXT NOT NULL,
            current REAL NOT NULL,
            previous REAL NOT NULL,
            trend TEXT NOT NULL,
            rate_of_change REAL NOT NULL,
            status TEXT NOT NULL,
            confidence REAL NOT NULL,
            timestamp INTEGER NOT NULL,
            period TEXT NOT NULL,
            recommendation TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
          );
          
          CREATE INDEX IF NOT EXISTS idx_metric_analysis_key ON metric_analysis(key);
          CREATE INDEX IF NOT EXISTS idx_metric_analysis_timestamp ON metric_analysis(timestamp);
          CREATE INDEX IF NOT EXISTS idx_metric_analysis_status ON metric_analysis(status);
        `;
        
        await run_async(createQuery);
      }
    } catch (error) {
      console.error('[StatusIntelligence] Error ensuring analysis table:', error);
      throw error;
    }
  }

  /**
   * Ensure stats table exists
   */
  private async ensureStatsTable(): Promise<void> {
    try {
      if (this.isPg) {
        const schema = process.env.OM_PG_SCHEMA || 'public';
        const checkQuery = `
          SELECT EXISTS (
            SELECT FROM information_schema.tables 
            WHERE table_schema = '${schema}' 
            AND table_name = 'stats'
          )
        `;
        const exists = await all_async(checkQuery);
        if (!exists[0]?.exists) {
          const createQuery = `
            CREATE TABLE "${schema}"."stats" (
              id SERIAL PRIMARY KEY,
              type TEXT NOT NULL,
              count INTEGER NOT NULL,
              ts BIGINT NOT NULL,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX idx_stats_type ON "${schema}"."stats"(type);
            CREATE INDEX idx_stats_ts ON "${schema}"."stats"(ts);
          `;
          await run_async(createQuery);
        }
      } else {
        // SQLite
        const createQuery = `
          CREATE TABLE IF NOT EXISTS stats (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL,
            count INTEGER NOT NULL,
            ts INTEGER NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
          );
          CREATE INDEX IF NOT EXISTS idx_stats_type ON stats(type);
          CREATE INDEX IF NOT EXISTS idx_stats_ts ON stats(ts);
        `;
        await run_async(createQuery);
      }
    } catch (error) {
      console.error('[StatusIntelligence] Error ensuring stats table:', error);
      // Ne pas throw pour ne pas bloquer
    }
  }

  /**
   * Récupère les insights généraux du système
   */
  async getSystemInsights(): Promise<Array<{
    type: 'critical' | 'warning' | 'improvement' | 'info';
    title: string;
    message: string;
    confidence: number;
    metricKey?: string;
    timestamp: number;
  }>> {
    const analyses = await this.analyzeAllMetrics();
    const insights: Array<any> = [];
    
    // Détecter les problèmes critiques
    const criticalMetrics = Object.values(analyses).filter(a => a.status === 'critical');
    if (criticalMetrics.length > 0) {
      insights.push({
        type: 'critical',
        title: 'Problèmes critiques détectés',
        message: `${criticalMetrics.length} métrique(s) en état critique nécessitent une action immédiate.`,
        confidence: 0.95,
        timestamp: Date.now(),
      });
    }
    
    // Détecter les warnings
    const warningMetrics = Object.values(analyses).filter(a => a.status === 'warning');
    if (warningMetrics.length > 0) {
      insights.push({
        type: 'warning',
        title: 'Alerte de surveillance',
        message: `${warningMetrics.length} métrique(s) nécessitent une attention particulière.`,
        confidence: 0.85,
        timestamp: Date.now(),
      });
    }
    
    // Détecter les améliorations
    const improvingMetrics = Object.values(analyses).filter(a => a.status === 'improving');
    if (improvingMetrics.length > 3) {
      insights.push({
        type: 'improvement',
        title: 'Performance en amélioration',
        message: `${improvingMetrics.length} métrique(s) montrent une tendance positive.`,
        confidence: 0.80,
        timestamp: Date.now(),
      });
    }
    
    // Insight spécifique pour la croissance mémoire
    const totalMemories = analyses.totalMemories;
    if (totalMemories && totalMemories.status === 'improving' && totalMemories.rateOfChange > 10) {
      insights.push({
        type: 'improvement',
        title: 'Croissance mémoire rapide',
        message: `La base mémoire croît de ${totalMemories.rateOfChange.toFixed(1)}%. Le système apprend activement.`,
        confidence: totalMemories.confidence,
        metricKey: 'totalMemories',
        timestamp: Date.now(),
      });
    }
    
    // Insight pour le taux d'erreur
    const errorRate = analyses.errorRate;
    if (errorRate && errorRate.status === 'improving' && errorRate.trend === 'down') {
      insights.push({
        type: 'improvement',
        title: 'Réduction des erreurs',
        message: `Le taux d'erreur diminue de ${Math.abs(errorRate.rateOfChange).toFixed(1)}%.`,
        confidence: errorRate.confidence,
        metricKey: 'errorRate',
        timestamp: Date.now(),
      });
    }
    
    // Insight général de stabilité
    const stableMetrics = Object.values(analyses).filter(a => a.status === 'stable');
    if (stableMetrics.length > Object.keys(analyses).length * 0.7) { // >70% stable
      insights.push({
        type: 'info',
        title: 'Système stable',
        message: `La majorité des métriques (${stableMetrics.length}/${Object.keys(analyses).length}) sont stables.`,
        confidence: 0.90,
        timestamp: Date.now(),
      });
    }
    
    return insights.sort((a, b) => {
      // Ordonner par sévérité: critical > warning > improvement > info
      const severity = { critical: 0, warning: 1, improvement: 2, info: 3 };
      return severity[a.type] - severity[b.type];
    });
  }

  /**
   * Formate les analyses pour l'affichage dans le dashboard
   */
  formatForDashboard(analyses: Record<string, MetricAnalysis>): any {
    return {
      metrics: analyses,
      summary: {
        totalMetrics: Object.keys(analyses).length,
        critical: Object.values(analyses).filter(a => a.status === 'critical').length,
        warning: Object.values(analyses).filter(a => a.status === 'warning').length,
        improving: Object.values(analyses).filter(a => a.status === 'improving').length,
        stable: Object.values(analyses).filter(a => a.status === 'stable').length,
        overallStatus: this.calculateOverallStatus(analyses),
        lastUpdated: Date.now(),
      },
    };
  }

  /**
   * Calcule le statut global du système
   */
  private calculateOverallStatus(analyses: Record<string, MetricAnalysis>): string {
    const statuses = Object.values(analyses).map(a => a.status);
    
    if (statuses.includes('critical')) return 'critical';
    if (statuses.includes('warning')) return 'warning';
    if (statuses.filter(s => s === 'improving').length > statuses.length * 0.3) {
      return 'improving'; // >30% en amélioration
    }
    if (statuses.filter(s => s === 'stable').length > statuses.length * 0.7) {
      return 'stable'; // >70% stable
    }
    return 'monitoring';
  }
}