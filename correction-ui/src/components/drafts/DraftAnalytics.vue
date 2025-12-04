<!--
  Draft Analytics Component
  Feature: 012-draft-response-generation
  Task: T054-T058
  Requirements: FR-013, FR-014, SC-002

  Displays draft usage analytics with 4 metric cards, time period filter,
  low acceptance rate warning, and drill-down capability
-->

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useDraftStore, type TimePeriod } from '@/stores/draftStore'
import DraftMetricCard from './DraftMetricCard.vue'
import type { FinalStatus } from '@/types/draft'
import { FINAL_STATUS_LABELS, FINAL_STATUS_ICONS } from '@/types/draft'

// Store
const draftStore = useDraftStore()

// Local state
const showDrillDown = ref(false)
const drillDownStatus = ref<FinalStatus | 'all'>('all')

// Computed
const periodOptions: { value: TimePeriod; label: string }[] = [
  { value: 7, label: '7 Days' },
  { value: 30, label: '30 Days' },
  { value: 'all', label: 'All Time' },
]

const metrics = computed(() => [
  {
    id: 'sent_as_is' as FinalStatus,
    label: 'Acceptance Rate',
    value: draftStore.acceptanceRate,
    icon: '✅',
    color: 'success' as const,
    description: 'Drafts sent without editing',
  },
  {
    id: 'sent_after_edit' as FinalStatus,
    label: 'Modification Rate',
    value: draftStore.modificationRate,
    icon: '📝',
    color: 'info' as const,
    description: 'Drafts edited before sending',
  },
  {
    id: 'discarded' as FinalStatus,
    label: 'Rejection Rate',
    value: draftStore.rejectionRate,
    icon: '❌',
    color: 'warning' as const,
    description: 'Drafts discarded by user',
  },
  {
    id: 'expired' as FinalStatus,
    label: 'Expiration Rate',
    value: draftStore.expirationRate,
    icon: '⏰',
    color: 'muted' as const,
    description: 'Drafts expired without action',
  },
])

// Methods
async function handlePeriodChange(event: Event) {
  const select = event.target as HTMLSelectElement
  const value = select.value === 'all' ? 'all' : parseInt(select.value, 10)
  await draftStore.setPeriod(value as TimePeriod)
}

async function handleMetricClick(status: FinalStatus) {
  drillDownStatus.value = status
  showDrillDown.value = true
  await draftStore.fetchDrafts(status)
}

function closeDrillDown() {
  showDrillDown.value = false
  drillDownStatus.value = 'all'
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatResponseTime(hours: number | null): string {
  if (hours === null) return '—'
  if (hours < 1) return `${Math.round(hours * 60)}m`
  return `${hours.toFixed(1)}h`
}

// Lifecycle
onMounted(() => {
  if (!draftStore.hasData) {
    draftStore.fetchAll()
  }
})
</script>

<template>
  <div class="draft-analytics">
    <!-- Header -->
    <div class="analytics-header">
      <h3 class="section-title">Draft Analytics</h3>

      <div class="header-controls">
        <select class="period-select" :value="draftStore.period" @change="handlePeriodChange">
          <option v-for="option in periodOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>

        <button class="refresh-btn" @click="draftStore.refresh" :disabled="draftStore.isLoading" title="Refresh data">
          🔄
        </button>
      </div>
    </div>

    <!-- Loading State -->
    <div v-if="draftStore.isLoading" class="loading-state">Loading analytics...</div>

    <!-- Error State -->
    <div v-else-if="draftStore.error" class="error-state">
      <span class="error-icon">⚠️</span>
      <span>{{ draftStore.error }}</span>
      <button @click="draftStore.refresh">Retry</button>
    </div>

    <!-- No Data State -->
    <div v-else-if="!draftStore.hasData" class="empty-state">
      <span class="empty-icon">📧</span>
      <p>No draft data yet</p>
      <p class="empty-hint">Draft analytics will appear here once drafts are generated and actioned.</p>
    </div>

    <!-- Main Content -->
    <template v-else>
      <!-- Summary Row -->
      <div class="summary-row">
        <span class="summary-item">
          <strong>{{ draftStore.totalDrafts }}</strong> total drafts
        </span>
        <span v-if="draftStore.avgResponseHours !== null" class="summary-item">
          <strong>{{ formatResponseTime(draftStore.avgResponseHours) }}</strong> avg response time
        </span>
        <span v-if="draftStore.avgRewrites !== null" class="summary-item">
          <strong>{{ draftStore.avgRewrites?.toFixed(1) }}</strong> avg rewrites
        </span>
      </div>

      <!-- Low Acceptance Warning -->
      <div v-if="draftStore.isLowAcceptance" class="warning-banner">
        <span class="warning-icon">⚠️</span>
        <div class="warning-content">
          <strong>Low Acceptance Rate</strong>
          <p>
            Only {{ draftStore.acceptanceRate?.toFixed(1) }}% of drafts are being sent as-is. Consider improving prompt
            engineering or reviewing common rejection reasons.
          </p>
        </div>
      </div>

      <!-- Metric Cards Grid -->
      <div class="metrics-grid">
        <DraftMetricCard
          v-for="metric in metrics"
          :key="metric.id"
          :label="metric.label"
          :value="metric.value"
          :icon="metric.icon"
          :color="metric.color"
          :description="metric.description"
          :clickable="true"
          @click="handleMetricClick(metric.id)"
        />
      </div>
    </template>

    <!-- Drill-Down Modal -->
    <Teleport to="body">
      <div v-if="showDrillDown" class="drill-down-overlay" @click.self="closeDrillDown">
        <div class="drill-down-modal">
          <div class="modal-header">
            <h4>
              {{ FINAL_STATUS_ICONS[drillDownStatus as FinalStatus] || '📊' }}
              {{ FINAL_STATUS_LABELS[drillDownStatus as FinalStatus] || 'All Drafts' }}
            </h4>
            <button class="close-btn" @click="closeDrillDown">×</button>
          </div>

          <div class="modal-content">
            <div v-if="draftStore.recentDrafts.length === 0" class="empty-list">No drafts found for this filter.</div>

            <table v-else class="drafts-table">
              <thead>
                <tr>
                  <th>Generated</th>
                  <th>Subject</th>
                  <th>Confidence</th>
                  <th>Rewrites</th>
                  <th>Response Time</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="draft in draftStore.recentDrafts" :key="draft.id">
                  <td>{{ formatDate(draft.generated_at) }}</td>
                  <td class="subject-cell">
                    {{ draft.draft_subject || '(No subject)' }}
                  </td>
                  <td>
                    {{
                      draft.generation_confidence !== null ? `${(draft.generation_confidence * 100).toFixed(0)}%` : '—'
                    }}
                  </td>
                  <td>{{ draft.rewrite_count }}</td>
                  <td>
                    {{
                      draft.user_responded_at && draft.generated_at
                        ? formatResponseTime(
                            (new Date(draft.user_responded_at).getTime() - new Date(draft.generated_at).getTime()) /
                              (1000 * 60 * 60)
                          )
                        : '—'
                    }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.draft-analytics {
  background-color: var(--md-sys-color-surface);
  padding: 1.5rem;
  border-radius: var(--md-sys-shape-corner-medium);
  box-shadow: var(--md-sys-elevation-1);
  border: 1px solid var(--md-sys-color-outline-variant);
  transition: var(--md-sys-theme-transition);
}

.analytics-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
}

.section-title {
  margin: 0;
  color: var(--md-sys-color-on-surface);
  font-size: var(--md-sys-typescale-title-medium-size);
  font-weight: var(--md-sys-typescale-title-medium-weight);
}

.header-controls {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.period-select {
  padding: 0.5rem 1rem;
  border: 1px solid var(--md-sys-color-outline);
  border-radius: var(--md-sys-shape-corner-small);
  background-color: var(--md-sys-color-surface);
  color: var(--md-sys-color-on-surface);
  font-size: var(--md-sys-typescale-body-medium-size);
  cursor: pointer;
}

.refresh-btn {
  padding: 0.5rem;
  border: 1px solid var(--md-sys-color-outline);
  border-radius: var(--md-sys-shape-corner-small);
  background-color: var(--md-sys-color-surface);
  cursor: pointer;
  font-size: 1rem;
}

.refresh-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.summary-row {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem;
  margin-bottom: 1rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--md-sys-color-outline-variant);
}

.summary-item {
  font-size: var(--md-sys-typescale-body-medium-size);
  color: var(--md-sys-color-on-surface-variant);
}

.summary-item strong {
  color: var(--md-sys-color-on-surface);
}

.warning-banner {
  display: flex;
  gap: 0.75rem;
  padding: 1rem;
  background-color: rgba(255, 193, 7, 0.1);
  border: 1px solid var(--md-sys-color-error);
  border-radius: var(--md-sys-shape-corner-small);
  margin-bottom: 1.5rem;
}

.warning-icon {
  font-size: 1.5rem;
  flex-shrink: 0;
}

.warning-content strong {
  display: block;
  color: var(--md-sys-color-error);
  margin-bottom: 0.25rem;
}

.warning-content p {
  margin: 0;
  font-size: var(--md-sys-typescale-body-small-size);
  color: var(--md-sys-color-on-surface-variant);
}

.metrics-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 1rem;
}

/* States */
.loading-state,
.error-state,
.empty-state {
  padding: 3rem;
  text-align: center;
  color: var(--md-sys-color-on-surface-variant);
}

.error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
}

.error-icon,
.empty-icon {
  font-size: 2rem;
  display: block;
  margin-bottom: 0.5rem;
}

.empty-hint {
  font-size: var(--md-sys-typescale-body-small-size);
  margin-top: 0.5rem;
}

/* Drill-Down Modal */
.drill-down-overlay {
  position: fixed;
  inset: 0;
  background-color: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 1rem;
}

.drill-down-modal {
  background-color: var(--md-sys-color-surface);
  border-radius: var(--md-sys-shape-corner-large);
  box-shadow: var(--md-sys-elevation-3);
  max-width: 900px;
  width: 100%;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1.5rem;
  border-bottom: 1px solid var(--md-sys-color-outline-variant);
}

.modal-header h4 {
  margin: 0;
  color: var(--md-sys-color-on-surface);
  font-size: var(--md-sys-typescale-title-medium-size);
}

.close-btn {
  background: none;
  border: none;
  font-size: 1.5rem;
  cursor: pointer;
  color: var(--md-sys-color-on-surface-variant);
  padding: 0.25rem 0.5rem;
  border-radius: var(--md-sys-shape-corner-small);
}

.close-btn:hover {
  background-color: var(--md-sys-color-surface-container);
}

.modal-content {
  padding: 1rem;
  overflow-y: auto;
}

.empty-list {
  padding: 2rem;
  text-align: center;
  color: var(--md-sys-color-on-surface-variant);
}

.drafts-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--md-sys-typescale-body-small-size);
}

.drafts-table th,
.drafts-table td {
  padding: 0.75rem;
  text-align: left;
  border-bottom: 1px solid var(--md-sys-color-outline-variant);
}

.drafts-table th {
  background-color: var(--md-sys-color-surface-container);
  font-weight: var(--md-sys-typescale-label-medium-weight);
  color: var(--md-sys-color-on-surface-variant);
}

.drafts-table tr:hover {
  background-color: var(--md-sys-color-surface-container-low);
}

.subject-cell {
  max-width: 250px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
