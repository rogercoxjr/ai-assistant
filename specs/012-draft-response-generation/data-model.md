# Data Model: Draft Response Generation

**Feature**: 012-draft-response-generation
**Date**: 2025-11-27
**Database**: Supabase PostgreSQL (project: xmziovusqlmgygcrgyqt)

## Overview

This document defines database schema modifications to extend the existing `drafts` table from 011-email-actions-v2 with Gmail draft integration, thread context caching, and analytics support.

**Key Changes:**
1. Add Gmail draft ID and link fields to `drafts` table
2. Add thread context caching (temporary, deleted after final action)
3. Add final_status for analytics (persists after content deletion)
4. Add draft_analytics view for dashboard
5. Add helper functions for rate calculations

---

## Entity Relationship Diagram

```
┌─────────────────┐       ┌─────────────────────┐
│     emails      │───────│   classifications   │
│  (existing)     │  1:1  │    (existing)       │
└─────────────────┘       └─────────────────────┘
        │                          │
        │ 1:N                      │ 1:1
        ▼                          ▼
┌─────────────────────────────────────────────┐
│                   drafts                     │
│              (modified from 011)             │
│                                             │
│  + gmail_draft_id        (NEW)              │
│  + gmail_draft_link      (NEW)              │
│  + thread_context        (NEW - temporary)  │
│  + final_status          (NEW - persists)   │
│  + content_deleted_at    (NEW)              │
└─────────────────────────────────────────────┘
                    │
                    │ used by
                    ▼
┌─────────────────────────────────────────────┐
│           draft_analytics (VIEW)             │
│                  (NEW)                       │
└─────────────────────────────────────────────┘
```

---

## Table Modifications

### 1. Drafts Table (MODIFIED)

**Purpose**: Extend existing drafts table with Gmail integration and analytics fields.

```sql
-- Migration: 20251127_drafts_gmail_integration.sql

-- Add Gmail draft ID for API operations (create, send, delete)
ALTER TABLE drafts
ADD COLUMN gmail_draft_id TEXT;

-- Add direct link to draft in Gmail web interface
ALTER TABLE drafts
ADD COLUMN gmail_draft_link TEXT;

-- Add cached thread context (JSON array of message summaries)
-- This is TEMPORARY data, deleted after final action per FR-019
ALTER TABLE drafts
ADD COLUMN thread_context JSONB;

-- Add final status for analytics (persists after content deletion)
-- Maps directly to analytics categories: sent_as_is, sent_after_edit, discarded, expired
ALTER TABLE drafts
ADD COLUMN final_status TEXT CHECK (final_status IN (
  'sent_as_is',      -- User clicked Send without editing
  'sent_after_edit', -- User edited in Gmail then sent manually
  'discarded',       -- User clicked Discard
  'expired',         -- No action within 24 hours
  'rewriting'        -- Currently in rewrite cycle (not final)
));

-- Add timestamp for when content was deleted (privacy compliance)
ALTER TABLE drafts
ADD COLUMN content_deleted_at TIMESTAMPTZ;

-- Add index for Gmail draft operations
CREATE INDEX idx_drafts_gmail_draft_id ON drafts(gmail_draft_id)
WHERE gmail_draft_id IS NOT NULL;

-- Add index for analytics queries by final_status
CREATE INDEX idx_drafts_final_status ON drafts(final_status)
WHERE final_status IS NOT NULL;

-- Add index for expiration checking (pending drafts older than 24 hours)
CREATE INDEX idx_drafts_expiration_check ON drafts(generated_at)
WHERE status = 'pending' AND final_status IS NULL;

-- Comments
COMMENT ON COLUMN drafts.gmail_draft_id IS 'Gmail API draft ID for send/delete operations';
COMMENT ON COLUMN drafts.gmail_draft_link IS 'Direct URL to draft in Gmail web interface';
COMMENT ON COLUMN drafts.thread_context IS 'Cached thread messages for AI context (deleted after final action)';
COMMENT ON COLUMN drafts.final_status IS 'Final outcome for analytics (persists after content deletion)';
COMMENT ON COLUMN drafts.content_deleted_at IS 'When draft_content and thread_context were deleted';
```

**Updated Column Summary**:
| Column | Type | Nullable | Default | Description | New? |
|--------|------|----------|---------|-------------|------|
| id | BIGSERIAL | PK | auto | Primary key | No |
| email_id | BIGINT | NOT NULL | - | FK to emails table | No |
| classification_id | BIGINT | NOT NULL | - | FK to classifications | No |
| draft_content | TEXT | NOT NULL | - | Generated reply text | No |
| draft_subject | TEXT | YES | - | Reply subject line | No |
| status | TEXT | NOT NULL | pending | Current workflow status | No |
| telegram_message_id | TEXT | YES | - | Telegram message for callbacks | No |
| telegram_chat_id | TEXT | YES | - | Telegram chat ID | No |
| rewrite_count | INT | YES | 0 | Number of rewrites | No |
| rewrite_instructions | TEXT | YES | - | User's rewrite instructions | No |
| previous_draft_id | BIGINT | YES | - | FK to previous version | No |
| generated_at | TIMESTAMPTZ | YES | NOW() | When generated | No |
| sent_to_telegram_at | TIMESTAMPTZ | YES | - | When sent to Telegram | No |
| user_responded_at | TIMESTAMPTZ | YES | - | When user acted | No |
| email_sent_at | TIMESTAMPTZ | YES | - | When email sent | No |
| expires_at | TIMESTAMPTZ | YES | - | Auto-expiration time | No |
| generation_model | TEXT | YES | - | AI model used | No |
| generation_confidence | DECIMAL(3,2) | YES | - | AI confidence | No |
| **gmail_draft_id** | TEXT | YES | - | Gmail API draft ID | **Yes** |
| **gmail_draft_link** | TEXT | YES | - | Gmail web link | **Yes** |
| **thread_context** | JSONB | YES | - | Cached thread messages | **Yes** |
| **final_status** | TEXT | YES | - | Analytics outcome | **Yes** |
| **content_deleted_at** | TIMESTAMPTZ | YES | - | Content deletion time | **Yes** |

---

## Views

### 2. Draft Analytics View (NEW)

**Purpose**: Provide aggregated daily metrics for the analytics dashboard.

```sql
-- Migration: 20251127_draft_analytics_view.sql

CREATE VIEW draft_analytics_daily AS
SELECT
  date_trunc('day', generated_at)::date as date,
  COUNT(*) as total_drafts,
  COUNT(*) FILTER (WHERE final_status = 'sent_as_is') as sent_as_is,
  COUNT(*) FILTER (WHERE final_status = 'sent_after_edit') as sent_after_edit,
  COUNT(*) FILTER (WHERE final_status = 'discarded') as discarded,
  COUNT(*) FILTER (WHERE final_status = 'expired') as expired,
  ROUND(AVG(rewrite_count)::numeric, 2) as avg_rewrites,
  ROUND(AVG(
    EXTRACT(EPOCH FROM (user_responded_at - sent_to_telegram_at)) / 3600
  )::numeric, 2) as avg_response_hours
FROM drafts
WHERE generated_at IS NOT NULL
  AND final_status IS NOT NULL
GROUP BY date_trunc('day', generated_at)
ORDER BY date DESC;

COMMENT ON VIEW draft_analytics_daily IS 'Daily aggregated draft metrics for analytics dashboard';
```

---

## Functions

### 3. Get Draft Rates Function (NEW)

**Purpose**: Calculate acceptance, modification, and rejection rates for a time period.

```sql
-- Migration: 20251127_draft_rate_functions.sql

CREATE OR REPLACE FUNCTION get_draft_rates(days_back INT DEFAULT 30)
RETURNS TABLE (
  acceptance_rate NUMERIC,
  modification_rate NUMERIC,
  rejection_rate NUMERIC,
  expiration_rate NUMERIC,
  total_drafts BIGINT,
  avg_rewrites NUMERIC,
  avg_response_hours NUMERIC
) AS $$
SELECT
  ROUND(
    COUNT(*) FILTER (WHERE final_status = 'sent_as_is')::NUMERIC /
    NULLIF(COUNT(*) FILTER (WHERE final_status IS NOT NULL), 0) * 100,
    1
  ) as acceptance_rate,
  ROUND(
    COUNT(*) FILTER (WHERE final_status = 'sent_after_edit')::NUMERIC /
    NULLIF(COUNT(*) FILTER (WHERE final_status IS NOT NULL), 0) * 100,
    1
  ) as modification_rate,
  ROUND(
    COUNT(*) FILTER (WHERE final_status = 'discarded')::NUMERIC /
    NULLIF(COUNT(*) FILTER (WHERE final_status IS NOT NULL), 0) * 100,
    1
  ) as rejection_rate,
  ROUND(
    COUNT(*) FILTER (WHERE final_status = 'expired')::NUMERIC /
    NULLIF(COUNT(*) FILTER (WHERE final_status IS NOT NULL), 0) * 100,
    1
  ) as expiration_rate,
  COUNT(*) FILTER (WHERE final_status IS NOT NULL) as total_drafts,
  ROUND(AVG(rewrite_count)::NUMERIC, 2) as avg_rewrites,
  ROUND(AVG(
    EXTRACT(EPOCH FROM (user_responded_at - sent_to_telegram_at)) / 3600
  )::NUMERIC, 2) as avg_response_hours
FROM drafts
WHERE generated_at >= NOW() - (days_back || ' days')::INTERVAL
$$ LANGUAGE SQL STABLE;

COMMENT ON FUNCTION get_draft_rates IS 'Calculate draft acceptance/modification/rejection rates for dashboard';
```

### 4. Content Deletion Function (NEW)

**Purpose**: Delete draft content and thread context after final action (FR-019 compliance).

```sql
-- Migration: 20251127_draft_content_deletion.sql

CREATE OR REPLACE FUNCTION delete_draft_content(p_draft_id BIGINT)
RETURNS VOID AS $$
BEGIN
  UPDATE drafts
  SET
    draft_content = '[DELETED]',
    draft_subject = NULL,
    thread_context = NULL,
    rewrite_instructions = NULL,
    content_deleted_at = NOW()
  WHERE id = p_draft_id
    AND content_deleted_at IS NULL;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION delete_draft_content IS 'Delete sensitive content after final action per FR-019';
```

### 5. Expire Pending Drafts Function (NEW)

**Purpose**: Mark drafts as expired after 24-hour timeout.

```sql
-- Migration: 20251127_draft_expiration.sql

CREATE OR REPLACE FUNCTION expire_pending_drafts()
RETURNS INT AS $$
DECLARE
  expired_count INT;
BEGIN
  WITH expired AS (
    UPDATE drafts
    SET
      status = 'expired',
      final_status = 'expired'
    WHERE status = 'pending'
      AND expires_at < NOW()
      AND final_status IS NULL
    RETURNING id
  )
  SELECT COUNT(*) INTO expired_count FROM expired;

  -- Delete content for expired drafts
  PERFORM delete_draft_content(id)
  FROM drafts
  WHERE final_status = 'expired' AND content_deleted_at IS NULL;

  RETURN expired_count;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION expire_pending_drafts IS 'Mark pending drafts as expired after 24h timeout';
```

---

## Thread Context JSON Schema

**Purpose**: Define the structure for cached thread context in `thread_context` JSONB column.

```typescript
interface ThreadMessage {
  messageId: string;      // Gmail message ID
  from: string;           // Sender email
  fromName: string;       // Sender display name
  date: string;           // ISO timestamp
  subject: string;        // Message subject
  snippet: string;        // First ~100 chars of body
  bodyPlain?: string;     // Plain text body (if available)
  isFromMe: boolean;      // true if sent by user
}

// thread_context column contains:
type ThreadContext = ThreadMessage[];  // Array ordered oldest to newest, max 10
```

**Example:**
```json
[
  {
    "messageId": "18abc123",
    "from": "parent@school.edu",
    "fromName": "Jane Smith",
    "date": "2025-11-26T14:30:00Z",
    "subject": "Swim Practice Schedule Change",
    "snippet": "Hi Roger, I wanted to let you know that practice has been moved to...",
    "bodyPlain": "Hi Roger, I wanted to let you know that practice has been moved to 4pm on Tuesday.",
    "isFromMe": false
  },
  {
    "messageId": "18abc456",
    "from": "roger@email.com",
    "fromName": "Roger",
    "date": "2025-11-26T15:00:00Z",
    "subject": "Re: Swim Practice Schedule Change",
    "snippet": "Thanks for letting me know. Will the kids need to bring...",
    "bodyPlain": "Thanks for letting me know. Will the kids need to bring anything different?",
    "isFromMe": true
  }
]
```

---

## Migration Execution Order

Execute migrations in this order:

1. `20251127_drafts_gmail_integration.sql` - Add new columns to drafts table
2. `20251127_draft_analytics_view.sql` - Create analytics view
3. `20251127_draft_rate_functions.sql` - Create rate calculation function
4. `20251127_draft_content_deletion.sql` - Create content deletion function
5. `20251127_draft_expiration.sql` - Create expiration function

---

## TypeScript Type Definitions

```typescript
// types/draft.ts

export interface Draft {
  id: number;
  email_id: number;
  classification_id: number;
  draft_content: string;
  draft_subject: string | null;
  status: 'pending' | 'sent' | 'discarded' | 'rewriting' | 'expired';
  telegram_message_id: string | null;
  telegram_chat_id: string | null;
  rewrite_count: number;
  rewrite_instructions: string | null;
  previous_draft_id: number | null;
  generated_at: string;
  sent_to_telegram_at: string | null;
  user_responded_at: string | null;
  email_sent_at: string | null;
  expires_at: string | null;
  generation_model: string | null;
  generation_confidence: number | null;
  // New fields
  gmail_draft_id: string | null;
  gmail_draft_link: string | null;
  thread_context: ThreadMessage[] | null;
  final_status: FinalStatus | null;
  content_deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export type FinalStatus = 'sent_as_is' | 'sent_after_edit' | 'discarded' | 'expired' | 'rewriting';

export interface ThreadMessage {
  messageId: string;
  from: string;
  fromName: string;
  date: string;
  subject: string;
  snippet: string;
  bodyPlain?: string;
  isFromMe: boolean;
}

export interface DraftAnalyticsDaily {
  date: string;
  total_drafts: number;
  sent_as_is: number;
  sent_after_edit: number;
  discarded: number;
  expired: number;
  avg_rewrites: number | null;
  avg_response_hours: number | null;
}

export interface DraftRates {
  acceptance_rate: number | null;
  modification_rate: number | null;
  rejection_rate: number | null;
  expiration_rate: number | null;
  total_drafts: number;
  avg_rewrites: number | null;
  avg_response_hours: number | null;
}
```

---

## Summary

| Object | Type | Purpose | New/Modified |
|--------|------|---------|--------------|
| drafts | Table | Add Gmail ID, thread context, final_status | Modified |
| draft_analytics_daily | View | Daily aggregated metrics | New |
| get_draft_rates | Function | Calculate period rates | New |
| delete_draft_content | Function | FR-019 content deletion | New |
| expire_pending_drafts | Function | 24-hour timeout handler | New |

**Total New Columns on drafts**: 5
**Total New Views**: 1
**Total New Functions**: 3
