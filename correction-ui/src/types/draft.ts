/**
 * Draft Response Generation - Type Definitions
 * Feature: 012-draft-response-generation
 * Task: T007-T012
 *
 * This module defines the TypeScript interfaces for draft response generation,
 * including extended Draft interface, ThreadMessage, and analytics types.
 */

// =============================================================================
// DRAFT STATUS TYPES
// =============================================================================

/**
 * Current workflow status for a draft.
 */
export type DraftStatus = 'pending' | 'sent' | 'discarded' | 'rewriting' | 'expired'

/**
 * Final status for analytics tracking.
 * Persists after content deletion for metrics calculation.
 */
export type FinalStatus = 'sent_as_is' | 'sent_after_edit' | 'discarded' | 'expired' | 'rewriting'

// =============================================================================
// THREAD CONTEXT
// =============================================================================

/**
 * A single message from an email thread, used for AI context.
 * Limited to 10 most recent messages per FR-002.
 */
export interface ThreadMessage {
  /** Gmail message ID */
  messageId: string
  /** Sender email address */
  from: string
  /** Sender display name */
  fromName: string
  /** ISO timestamp of the message */
  date: string
  /** Message subject line */
  subject: string
  /** First ~100 chars of body (snippet) */
  snippet: string
  /** Full plain text body (if available) */
  bodyPlain?: string
  /** True if sent by the user (Roger) */
  isFromMe: boolean
}

/**
 * Thread context is an array of messages, ordered oldest to newest.
 * Maximum 10 messages for token budget management.
 */
export type ThreadContext = ThreadMessage[]

// =============================================================================
// DRAFT ENTITY (Extended from 011)
// =============================================================================

/**
 * Extended Draft entity with Gmail integration and analytics fields.
 * Extends the base Draft interface from 011-email-actions-v2.
 */
export interface Draft {
  id: number
  email_id: number
  classification_id: number

  // Draft content
  draft_content: string
  draft_subject: string | null

  // Approval workflow
  status: DraftStatus

  // Telegram message tracking
  telegram_message_id: string | null
  telegram_chat_id: string | null

  // Rewrite tracking
  rewrite_count: number
  rewrite_instructions: string | null
  previous_draft_id: number | null

  // Timing
  generated_at: string
  sent_to_telegram_at: string | null
  user_responded_at: string | null
  email_sent_at: string | null
  expires_at: string | null

  // Generation metadata
  generation_model: string | null
  generation_confidence: number | null

  // Gmail integration (012 extensions)
  gmail_draft_id: string | null
  gmail_draft_link: string | null

  // Thread context (012 extension - temporary, deleted after final action)
  thread_context: ThreadContext | null

  // Analytics (012 extension - persists after content deletion)
  final_status: FinalStatus | null

  // Privacy compliance (012 extension)
  content_deleted_at: string | null

  // Timestamps
  created_at: string
  updated_at: string
}

// =============================================================================
// ANALYTICS TYPES
// =============================================================================

/**
 * Daily aggregated draft metrics from draft_analytics_daily view.
 */
export interface DraftAnalyticsDaily {
  /** Date in YYYY-MM-DD format */
  date: string
  /** Total drafts generated on this day */
  total_drafts: number
  /** Drafts sent without editing */
  sent_as_is: number
  /** Drafts edited in Gmail before sending */
  sent_after_edit: number
  /** Drafts discarded by user */
  discarded: number
  /** Drafts that expired without action */
  expired: number
  /** Average rewrite count per draft */
  avg_rewrites: number | null
  /** Average hours from Telegram send to user response */
  avg_response_hours: number | null
}

/**
 * Rate calculations from get_draft_rates() function.
 */
export interface DraftRates {
  /** Percentage of drafts sent as-is (acceptance rate) */
  acceptance_rate: number | null
  /** Percentage of drafts edited before sending */
  modification_rate: number | null
  /** Percentage of drafts discarded */
  rejection_rate: number | null
  /** Percentage of drafts expired */
  expiration_rate: number | null
  /** Total number of drafts in the period */
  total_drafts: number
  /** Average rewrite count */
  avg_rewrites: number | null
  /** Average response time in hours */
  avg_response_hours: number | null
}

// =============================================================================
// DRAFT ACTION TYPES (for Telegram callbacks)
// =============================================================================

/**
 * Actions that can be taken on a draft via Telegram inline buttons.
 */
export type DraftAction = 'send' | 'edit' | 'rewrite' | 'discard'

/**
 * Parsed callback data from Telegram inline button.
 */
export interface DraftCallbackData {
  action: DraftAction
  draftId: number
}

/**
 * Parse Telegram callback data string into structured object.
 * Format: draft_[action]_[draftId]
 */
export function parseDraftCallback(callbackData: string): DraftCallbackData | null {
  const parts = callbackData.split('_')

  if (parts.length !== 3 || parts[0] !== 'draft') {
    return null
  }

  const action = parts[1] as DraftAction
  const draftId = parseInt(parts[2], 10)

  if (!['send', 'edit', 'rewrite', 'discard'].includes(action) || isNaN(draftId)) {
    return null
  }

  return { action, draftId }
}

/**
 * Generate Telegram callback data string.
 */
export function formatDraftCallback(action: DraftAction, draftId: number): string {
  return `draft_${action}_${draftId}`
}

// =============================================================================
// DRAFT DISPLAY HELPERS
// =============================================================================

/**
 * Display labels for final status values.
 */
export const FINAL_STATUS_LABELS: Record<FinalStatus, string> = {
  sent_as_is: 'Sent As-Is',
  sent_after_edit: 'Sent After Edit',
  discarded: 'Discarded',
  expired: 'Expired',
  rewriting: 'Rewriting',
}

/**
 * Icons for final status values.
 */
export const FINAL_STATUS_ICONS: Record<FinalStatus, string> = {
  sent_as_is: '✅',
  sent_after_edit: '📝',
  discarded: '❌',
  expired: '⏰',
  rewriting: '🔄',
}

/**
 * Colors for final status values (CSS class suffixes).
 */
export const FINAL_STATUS_COLORS: Record<FinalStatus, string> = {
  sent_as_is: 'success',
  sent_after_edit: 'info',
  discarded: 'warning',
  expired: 'muted',
  rewriting: 'primary',
}

/**
 * Get human-readable time remaining until expiration.
 */
export function getExpirationTimeRemaining(expiresAt: string | null): string {
  if (!expiresAt) return 'No expiration'

  const now = new Date()
  const expiry = new Date(expiresAt)
  const diffMs = expiry.getTime() - now.getTime()

  if (diffMs <= 0) return 'Expired'

  const hours = Math.floor(diffMs / (1000 * 60 * 60))
  const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))

  if (hours > 0) {
    return `${hours}h ${minutes}m remaining`
  }
  return `${minutes}m remaining`
}

/**
 * Check if draft content has been deleted (for privacy compliance).
 */
export function isDraftContentDeleted(draft: Draft): boolean {
  return draft.content_deleted_at !== null || draft.draft_content === '[DELETED]'
}

/**
 * Check if draft can be edited (not in terminal state).
 */
export function canEditDraft(draft: Draft): boolean {
  return draft.status === 'pending' || draft.status === 'rewriting'
}

/**
 * Check if draft can be rewritten (under limit).
 */
export function canRewriteDraft(draft: Draft, maxRewrites: number = 3): boolean {
  return draft.status === 'pending' && draft.rewrite_count < maxRewrites
}
