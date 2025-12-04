/**
 * Draft Store
 * Feature: 012-draft-response-generation
 * Task: T051
 * Requirements: FR-013, FR-014
 *
 * Global state management for draft analytics using Pinia
 */

import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { supabase } from '@/services/supabase'
import type { DraftRates, DraftAnalyticsDaily, Draft, FinalStatus } from '@/types/draft'

export type TimePeriod = 7 | 30 | 'all'

export const useDraftStore = defineStore('drafts', () => {
  // State
  const rates = ref<DraftRates | null>(null)
  const dailyMetrics = ref<DraftAnalyticsDaily[]>([])
  const recentDrafts = ref<Draft[]>([])
  const selectedStatus = ref<FinalStatus | 'all'>('all')
  const period = ref<TimePeriod>(30)
  const isLoading = ref(false)
  const error = ref<string | null>(null)
  const lastFetchedAt = ref<Date | null>(null)

  // Computed
  const hasData = computed(() => rates.value !== null && rates.value.total_drafts > 0)
  const totalDrafts = computed(() => rates.value?.total_drafts ?? 0)

  const acceptanceRate = computed(() => rates.value?.acceptance_rate ?? 0)
  const modificationRate = computed(() => rates.value?.modification_rate ?? 0)
  const rejectionRate = computed(() => rates.value?.rejection_rate ?? 0)
  const expirationRate = computed(() => rates.value?.expiration_rate ?? 0)

  const isLowAcceptance = computed(() => {
    const rate = acceptanceRate.value
    return rate !== null && rate < 50
  })

  const avgResponseHours = computed(() => rates.value?.avg_response_hours ?? null)
  const avgRewrites = computed(() => rates.value?.avg_rewrites ?? null)

  // Summary metrics for quick display
  const summaryMetrics = computed(() => [
    {
      id: 'acceptance',
      label: 'Acceptance Rate',
      value: acceptanceRate.value,
      icon: '✅',
      color: 'success',
      description: 'Drafts sent without editing',
    },
    {
      id: 'modification',
      label: 'Modification Rate',
      value: modificationRate.value,
      icon: '📝',
      color: 'info',
      description: 'Drafts edited before sending',
    },
    {
      id: 'rejection',
      label: 'Rejection Rate',
      value: rejectionRate.value,
      icon: '❌',
      color: 'warning',
      description: 'Drafts discarded',
    },
    {
      id: 'expiration',
      label: 'Expiration Rate',
      value: expirationRate.value,
      icon: '⏰',
      color: 'muted',
      description: 'Drafts that expired',
    },
  ])

  // Actions

  /**
   * Fetch draft rates from PostgreSQL function
   */
  async function fetchRates(): Promise<void> {
    const daysBack = period.value === 'all' ? 3650 : period.value

    const { data, error: rpcError } = await supabase.rpc('get_draft_rates', {
      days_back: daysBack,
    })

    if (rpcError) {
      throw new Error(rpcError.message)
    }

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
  }

  /**
   * Fetch daily metrics from view
   */
  async function fetchDailyMetrics(): Promise<void> {
    let query = supabase.from('draft_analytics_daily').select('*').order('date', { ascending: false })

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
  }

  /**
   * Fetch recent drafts with optional status filter
   */
  async function fetchDrafts(status: FinalStatus | 'all' = 'all'): Promise<void> {
    selectedStatus.value = status

    let query = supabase
      .from('drafts')
      .select(
        `
        id, email_id, classification_id, draft_content, draft_subject,
        status, final_status, generated_at, user_responded_at, email_sent_at,
        rewrite_count, generation_confidence, gmail_draft_link, content_deleted_at
      `
      )
      .order('generated_at', { ascending: false })

    if (status !== 'all') {
      query = query.eq('final_status', status)
    } else {
      query = query.not('final_status', 'is', null)
    }

    if (period.value !== 'all') {
      const startDate = new Date()
      startDate.setDate(startDate.getDate() - period.value)
      query = query.gte('generated_at', startDate.toISOString())
    }

    const { data, error: queryError } = await query.limit(100)

    if (queryError) {
      throw new Error(queryError.message)
    }

    recentDrafts.value = (data || []) as Draft[]
  }

  /**
   * Fetch all analytics data
   */
  async function fetchAll(): Promise<void> {
    isLoading.value = true
    error.value = null

    try {
      await Promise.all([fetchRates(), fetchDailyMetrics()])
      lastFetchedAt.value = new Date()
    } catch (err) {
      console.error('Error fetching draft analytics:', err)
      error.value = err instanceof Error ? err.message : 'Failed to fetch analytics'
    } finally {
      isLoading.value = false
    }
  }

  /**
   * Set time period and refresh
   */
  async function setPeriod(newPeriod: TimePeriod): Promise<void> {
    period.value = newPeriod
    await fetchAll()
  }

  /**
   * Refresh all data
   */
  async function refresh(): Promise<void> {
    await fetchAll()
  }

  /**
   * Clear all state
   */
  function reset(): void {
    rates.value = null
    dailyMetrics.value = []
    recentDrafts.value = []
    selectedStatus.value = 'all'
    error.value = null
    lastFetchedAt.value = null
  }

  return {
    // State
    rates,
    dailyMetrics,
    recentDrafts,
    selectedStatus,
    period,
    isLoading,
    error,
    lastFetchedAt,

    // Computed
    hasData,
    totalDrafts,
    acceptanceRate,
    modificationRate,
    rejectionRate,
    expirationRate,
    isLowAcceptance,
    avgResponseHours,
    avgRewrites,
    summaryMetrics,

    // Actions
    fetchRates,
    fetchDailyMetrics,
    fetchDrafts,
    fetchAll,
    setPeriod,
    refresh,
    reset,
  }
})
