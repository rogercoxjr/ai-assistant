<!--
  Draft Metric Card Component
  Feature: 012-draft-response-generation
  Task: T052, T053
  Requirements: FR-013 (display analytics)

  Displays a single draft metric with value, percentage, icon, and trend indicator
-->

<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  /** Metric title */
  label: string
  /** Percentage value (0-100) */
  value: number | null
  /** Icon emoji or character */
  icon?: string
  /** Color theme: success, info, warning, muted, primary */
  color?: 'success' | 'info' | 'warning' | 'muted' | 'primary'
  /** Description text shown on hover/below */
  description?: string
  /** Whether this card is clickable */
  clickable?: boolean
  /** Count of drafts for this metric */
  count?: number
}

const props = withDefaults(defineProps<Props>(), {
  icon: '',
  color: 'primary',
  description: '',
  clickable: false,
  count: undefined,
})

const emit = defineEmits<{
  click: []
}>()

const displayValue = computed(() => {
  if (props.value === null) return '—'
  return `${props.value.toFixed(1)}%`
})

const colorClass = computed(() => `metric-${props.color}`)

function handleClick() {
  if (props.clickable) {
    emit('click')
  }
}
</script>

<template>
  <div
    class="metric-card"
    :class="[colorClass, { clickable: clickable }]"
    :title="description"
    @click="handleClick"
    @keydown.enter="handleClick"
    :tabindex="clickable ? 0 : undefined"
    :role="clickable ? 'button' : undefined"
  >
    <div class="metric-header">
      <span v-if="icon" class="metric-icon">{{ icon }}</span>
      <span class="metric-label">{{ label }}</span>
    </div>

    <div class="metric-value">{{ displayValue }}</div>

    <div v-if="count !== undefined" class="metric-count">
      {{ count }} draft{{ count === 1 ? '' : 's' }}
    </div>

    <div v-if="description" class="metric-description">
      {{ description }}
    </div>

    <div v-if="clickable" class="metric-action">
      <span class="action-hint">Click to view details →</span>
    </div>
  </div>
</template>

<style scoped>
.metric-card {
  background-color: var(--md-sys-color-surface-container-low);
  padding: 1.5rem;
  border-radius: var(--md-sys-shape-corner-medium);
  border: 1px solid var(--md-sys-color-outline-variant);
  text-align: center;
  transition: var(--md-sys-theme-transition);
  position: relative;
}

.metric-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--md-sys-elevation-2);
}

.metric-card.clickable {
  cursor: pointer;
}

.metric-card.clickable:focus {
  outline: 2px solid var(--md-sys-color-primary);
  outline-offset: 2px;
}

.metric-header {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.metric-icon {
  font-size: 1.25rem;
}

.metric-label {
  font-size: var(--md-sys-typescale-label-medium-size);
  color: var(--md-sys-color-on-surface-variant);
  font-weight: var(--md-sys-typescale-label-medium-weight);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.metric-value {
  font-size: 2.5rem;
  font-weight: 700;
  margin-bottom: 0.5rem;
}

/* Color variants */
.metric-success .metric-value {
  color: var(--md-sys-color-primary);
}

.metric-info .metric-value {
  color: var(--md-sys-color-tertiary);
}

.metric-warning .metric-value {
  color: var(--md-sys-color-error);
}

.metric-muted .metric-value {
  color: var(--md-sys-color-on-surface-variant);
}

.metric-primary .metric-value {
  color: var(--md-sys-color-primary);
}

.metric-count {
  font-size: var(--md-sys-typescale-body-small-size);
  color: var(--md-sys-color-on-surface-variant);
  margin-bottom: 0.5rem;
}

.metric-description {
  font-size: var(--md-sys-typescale-body-small-size);
  color: var(--md-sys-color-on-surface-variant);
  line-height: 1.4;
}

.metric-action {
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--md-sys-color-outline-variant);
}

.action-hint {
  font-size: var(--md-sys-typescale-label-small-size);
  color: var(--md-sys-color-primary);
}
</style>
