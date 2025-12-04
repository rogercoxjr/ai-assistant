/**
 * Draft Analytics Composable
 * Feature: 012-draft-response-generation
 * Task: T047-T050
 * Requirements: FR-013, FR-014, SC-002
 *
 * Provides reactive draft analytics data with period filtering.
 */

import { ref, computed, watch } from 'vue'
import { supabase } from '@/services/supabase'
import type { DraftRates, DraftAnalyticsDaily, Draft, FinalStatus } from '@/types/draft'

export type TimePeriod = 7 | 30 | 'all'

export interface UseDraftAnalyticsOptions {
  /** Initial time period filter (default: 30) */
  initialPeriod?: TimePeriod
  /** Auto-fetch on mount (default: true) */
  autoFetch?: boolean
}

export interface DraftAnalyticsState {
  rates: DraftRates | null
  dailyMetrics: DraftAnalyticsDaily[]
  recentDrafts: Draft[]
  isLoading: boolean
  error: string | null
}

export function useDraftAnalytics(options: UseDraftAnalyticsOptions = {}) {
  const { initialPeriod = 30, autoFetch = true } = options

  // State
  const period = ref<TimePeriod>(initialPeriod)
  const rates = ref<DraftRates | null>(null)
  const dailyMetrics = ref<DraftAnalyticsDaily[]>([])
  const recentDrafts = ref<Draft[]>([])
  const isLoading = ref(false)
  const error = ref<string | null>(null)

  // Computed
  const hasData = computed(() => rates.value !== null && rates.value.total_drafts > 0)

  const acceptanceRate = computed(() => rates.value?.acceptance_rate ?? 0)
  const modificationRate = computed(() => rates.value?.modification_rate ?? 0)
  const rejectionRate = computed(() => rates.value?.rejection_rate ?? 0)
  const expirationRate = computed(() => rates.value?.expiration_rate ?? 0)

  const isLowAcceptance = computed(() => acceptanceRate.value < 50)
  const avgResponseHours = computed(() => rates.value?.avg_response_hours ?? null)
  const totalDrafts = computed(() => rates.value?.total_drafts ?? 0)

  /**
   * Fetch draft rates using the get_draft_rates() PostgreSQL function.
   */
  async function fetchDraftRates(): Promise<void> {
    try {
      const daysBack = period.value === 'all' ? 365 * 10 : period.value

      const { data, error: rpcError } = await supabase.rpc('get_draft_rates', {
        days_back: daysBack,
      })

      if (rpcError) {
        throw new Error(rpcError.message)
      }

      // RPC returns an array with one row
      if (data && data.length > 0) {
        rates.value = data[0] as DraftRates
      } else {
        rates.value = {
          acceptance_rate: null,
          modification_rate: null,
          rejection_rate: null,
          expiration_rate: null,
          total_drafts: 0,
          avg_rewrites: null,
          avg_response_hours: null,
        }
      }
    } catch (err) {
      console.error('Error fetching draft rates:', err)
      error.value = err instanceof Error ? err.message : 'Failed to fetch draft rates'
      throw err
    }
  }

  /**
   * Fetch daily metrics from the draft_analytics_daily view.
   */
  async function fetchDailyMetrics(): Promise<void> {
    try {
      let query = supabase.from('draft_analytics_daily').select('*').order('date', { ascending: false })

      // Apply date filter if not 'all'
      if (period.value !== 'all') {
        const startDate = new Date()
        startDate.setDate(startDate.getDate() - period.value)
        query = query.gte('date', startDate.toISOString().split('T')[0])
      }

      const { data, error: queryError } = await query.limit(period.value === 'all' ? 365 : period.value)

      if (queryError) {
        throw new Error(queryError.message)
      }

      dailyMetrics.value = (data || []) as DraftAnalyticsDaily[]
    } catch (err) {
      console.error('Error fetching daily metrics:', err)
      error.value = err instanceof Error ? err.message : 'Failed to fetch daily metrics'
      throw err
    }
  }

  /**
   * Fetch recent drafts filtered by final status (for drill-down).
   */
  async function fetchDraftsByStatus(status: FinalStatus | 'all'): Promise<void> {
    try {
      let query = supabase
        .from('drafts')
        .select(
          `
          id, email_id, classification_id, draft_content, draft_subject,
          status, final_status, generated_at, user_responded_at,
          rewrite_count, generation_confidence, gmail_draft_link
        `
        )
        .order('generated_at', { ascending: false })

      // Apply status filter
      if (status !== 'all') {
        query = query.eq('final_status', status)
      } else {
        query = query.not('final_status', 'is', null)
      }

      // Apply date filter
      if (period.value !== 'all') {
        const startDate = new Date()
        startDate.setDate(startDate.getDate() - period.value)
        query = query.gte('generated_at', startDate.toISOString())
      }

      const { data, error: queryError } = await query.limit(50)

      if (queryError) {
        throw new Error(queryError.message)
      }

      recentDrafts.value = (data || []) as Draft[]
    } catch (err) {
      console.error('Error fetching drafts by status:', err)
      error.value = err instanceof Error ? err.message : 'Failed to fetch drafts'
      throw err
    }
  }

  /**
   * Fetch all analytics data (rates + daily metrics).
   */
  async function fetchAll(): Promise<void> {
    isLoading.value = true
    error.value = null

    try {
      await Promise.all([fetchDraftRates(), fetchDailyMetrics()])
    } finally {
      isLoading.value = false
    }
  }

  /**
   * Set the time period filter and refresh data.
   */
  function setPeriod(newPeriod: TimePeriod): void {
    period.value = newPeriod
  }

  /**
   * Refresh all data.
   */
  async function refresh(): Promise<void> {
    await fetchAll()
  }

  // Watch for period changes and auto-refresh
  watch(period, () => {
    fetchAll()
  })

  // Auto-fetch on mount if enabled
  if (autoFetch) {
    fetchAll()
  }

  return {
    // State
    period,
    rates,
    dailyMetrics,
    recentDrafts,
    isLoading,
    error,

    // Computed
    hasData,
    acceptanceRate,
    modificationRate,
    rejectionRate,
    expirationRate,
    isLowAcceptance,
    avgResponseHours,
    totalDrafts,

    // Methods
    fetchDraftRates,
    fetchDailyMetrics,
    fetchDraftsByStatus,
    fetchAll,
    setPeriod,
    refresh,
  }
}
