# Research: Draft Response Generation

**Feature**: 012-draft-response-generation
**Date**: 2025-11-27
**Status**: Complete

## Overview

This document consolidates research findings for implementing AI-powered Gmail draft generation with thread context, Telegram inline button approval, and usage analytics.

---

## 1. Gmail Drafts API via n8n

### Decision
Use n8n's native Gmail node with `threadId` parameter to create drafts linked to existing email threads.

### Rationale
- Native Gmail node supports draft creation with thread association (added in [PR #8194](https://github.com/n8n-io/n8n/pull/8194), later split into PRs #8728 and #8729)
- Thread linking requires passing `threadId` in the draft creation request
- Subject line must match original thread subject for proper Gmail threading

### Implementation Pattern

```json
{
  "message": {
    "raw": "[base64_encoded_email]",
    "threadId": "[thread_id]"
  }
}
```

### Critical Requirements
1. **Thread ID**: Must be retrieved from the original email using Gmail Trigger or Get Message node
2. **Subject Line**: Must exactly match the original thread's subject (with "Re: " prefix if not present)
3. **In-Reply-To Header**: Optional but recommended for proper threading; requires Code node to construct raw message

### n8n Node Configuration
- **Node**: Gmail
- **Resource**: Draft
- **Operation**: Create
- **Parameters**:
  - `threadId`: Expression `{{ $('Gmail Trigger').first().json.threadId }}`
  - `subject`: Expression `Re: {{ $('Gmail Trigger').first().json.subject.replace(/^Re:\s*/i, '') }}`
  - `message`: AI-generated content

### Alternatives Considered
| Alternative | Why Rejected |
|-------------|--------------|
| HTTP Request to Gmail API | Native node provides credential management and error handling |
| Create draft without threadId | Breaks conversation threading, poor UX |
| Send email directly | Violates FR-017 (no auto-send) |

### Sources
- [Gmail Draft Operations - n8n Docs](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.gmail/draft-operations/)
- [Gmail Create Draft Thread Issue #15775](https://github.com/n8n-io/n8n/issues/15775)
- [Thread ID PR #8194](https://github.com/n8n-io/n8n/pull/8194)
- [Community Discussion](https://community.n8n.io/t/gmail-create-draft-node-doesnt-create-a-real-reply/216842)

---

## 2. Telegram Inline Buttons

### Decision
Use n8n Telegram node with inline keyboard reply markup for draft approval buttons. Handle callbacks via Telegram Trigger with callback_query update type.

### Rationale
- Native Telegram node supports inline keyboards via Reply Markup parameter
- Callback queries are received via Telegram Trigger node
- callback_data field enables action identification and draft ID tracking

### Implementation Pattern

**Sending message with inline buttons:**
```javascript
// Reply Markup structure for inline keyboard
{
  "inline_keyboard": [
    [
      { "text": "✅ Send", "callback_data": "draft_send_123" },
      { "text": "📝 Edit in Gmail", "callback_data": "draft_edit_123" }
    ],
    [
      { "text": "🔄 Rewrite", "callback_data": "draft_rewrite_123" },
      { "text": "❌ Discard", "callback_data": "draft_discard_123" }
    ]
  ]
}
```

**Callback data format:**
```
draft_[action]_[draft_id]

Examples:
- draft_send_456
- draft_edit_456
- draft_rewrite_456
- draft_discard_456
```

### Trigger Configuration
- **Node**: Telegram Trigger
- **Updates**: `callback_query` (handles button clicks)
- **Parse callback_data**: Extract action and draft_id from callback_data string

### Processing Flow
1. Telegram Trigger receives callback_query
2. Code node parses callback_data: `const [prefix, action, draftId] = callbackData.split('_')`
3. Switch node routes to appropriate action handler
4. Answer callback query to dismiss loading indicator

### Alternatives Considered
| Alternative | Why Rejected |
|-------------|--------------|
| HTTP Request to Telegram API | Native node handles bot token management |
| Reply keyboard (non-inline) | Inline keyboards stay with message, better UX |
| Separate workflow per action | Single workflow with switch is simpler |

### Sources
- [Telegram Message Operations - n8n Docs](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.telegram/message-operations/)
- [Telegram Callback Operations - n8n Docs](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.telegram/callback-operations/)
- [Dynamic Inline Keyboard Community Post](https://community.n8n.io/t/dynamic-inline-keyboard-for-telegram-bot/86568)

---

## 3. Thread Context Retrieval

### Decision
Use Gmail node Thread Operations to retrieve up to 10 most recent messages in a thread for AI context.

### Rationale
- Gmail API returns all messages in a thread via single call
- Thread Operations in n8n Gmail node provide structured message retrieval
- Limiting to 10 messages balances context quality with token limits

### Implementation Pattern

```javascript
// Gmail Thread Operation
// Resource: Thread
// Operation: Get
// Thread ID: {{ $json.threadId }}

// Code node to extract message content and limit to 10
const messages = $input.first().json.messages || [];
const recentMessages = messages.slice(-10); // Last 10 messages

const context = recentMessages.map(msg => ({
  from: msg.payload.headers.find(h => h.name === 'From')?.value,
  date: msg.payload.headers.find(h => h.name === 'Date')?.value,
  subject: msg.payload.headers.find(h => h.name === 'Subject')?.value,
  body: extractBody(msg.payload) // Extract text/plain or text/html
}));
```

### Token Budget Estimation
- Average email: ~500 tokens
- 10 emails: ~5,000 tokens
- AI prompt + instructions: ~500 tokens
- Response budget: ~1,000 tokens
- **Total**: ~6,500 tokens (well within GPT-4 context window)

### Alternatives Considered
| Alternative | Why Rejected |
|-------------|--------------|
| Retrieve full thread (all messages) | May exceed token limits on long threads |
| Retrieve only original email | Loses conversation context |
| Vector search past conversations | Adds complexity, native threading sufficient |

### Sources
- [Gmail Thread Operations - n8n Docs](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.gmail/thread-operations/)

---

## 4. AI Prompt Engineering

### Decision
Use n8n AI Agent with structured prompt that includes thread context, sender information, and language detection for generating contextually appropriate drafts.

### Rationale
- AI Agent node provides native LangChain integration
- Structured output parser ensures JSON response for confidence scoring
- Language detection can be implicit (LLM generates in same language as input)

### Prompt Template

```markdown
You are an email assistant for Roger. Generate a helpful draft reply to this email thread.

## Thread Context (most recent messages, newest last)
{{threadContext}}

## Latest Email to Reply To
From: {{senderName}} <{{senderEmail}}>
Subject: {{subject}}
Date: {{date}}

{{emailBody}}

## Instructions
1. Generate a contextually appropriate reply that addresses the sender's request or question
2. Use the same language as the original email
3. Be concise but thorough
4. Sign off as "Roger" unless context suggests otherwise
5. Do NOT include subject line in your response

## Response Format
{
  "draftContent": "Your generated reply here",
  "confidence": 0.85,
  "languageDetected": "en",
  "keyPointsAddressed": ["point1", "point2"]
}
```

### Confidence Threshold
- **≥ 0.75**: Generate draft
- **< 0.75**: Send notification instead, flag for manual response

### Alternatives Considered
| Alternative | Why Rejected |
|-------------|--------------|
| Simple prompt without context | Poor draft quality |
| Multiple LLM calls | Increased latency and cost |
| Fine-tuned model | Overkill for personal use case |

---

## 5. Analytics Aggregation

### Decision
Use PostgreSQL views and functions for efficient analytics calculations; store only metadata after content deletion per FR-019.

### Rationale
- PostgreSQL aggregate functions handle rate calculations efficiently
- Views provide real-time analytics without separate storage
- Metadata (timestamps, status, rewrite_count) sufficient for analytics after content deletion

### Database Views

```sql
-- Draft analytics view for dashboard
CREATE VIEW draft_analytics AS
SELECT
  date_trunc('day', generated_at) as date,
  COUNT(*) as total_drafts,
  COUNT(*) FILTER (WHERE final_status = 'sent_as_is') as sent_as_is,
  COUNT(*) FILTER (WHERE final_status = 'sent_after_edit') as sent_after_edit,
  COUNT(*) FILTER (WHERE final_status = 'discarded') as discarded,
  COUNT(*) FILTER (WHERE final_status = 'expired') as expired,
  AVG(rewrite_count) as avg_rewrites,
  AVG(EXTRACT(EPOCH FROM (user_responded_at - sent_to_telegram_at)) / 3600) as avg_response_hours
FROM drafts
WHERE generated_at IS NOT NULL
GROUP BY date_trunc('day', generated_at);

-- Rate calculations function
CREATE FUNCTION get_draft_rates(days_back INT DEFAULT 30)
RETURNS TABLE (
  acceptance_rate NUMERIC,
  modification_rate NUMERIC,
  rejection_rate NUMERIC,
  total_drafts BIGINT
) AS $$
SELECT
  ROUND(COUNT(*) FILTER (WHERE final_status = 'sent_as_is')::NUMERIC / NULLIF(COUNT(*), 0) * 100, 1),
  ROUND(COUNT(*) FILTER (WHERE final_status = 'sent_after_edit')::NUMERIC / NULLIF(COUNT(*), 0) * 100, 1),
  ROUND(COUNT(*) FILTER (WHERE final_status = 'discarded')::NUMERIC / NULLIF(COUNT(*), 0) * 100, 1),
  COUNT(*)
FROM drafts
WHERE generated_at >= NOW() - (days_back || ' days')::INTERVAL
$$ LANGUAGE SQL;
```

### Alternatives Considered
| Alternative | Why Rejected |
|-------------|--------------|
| Pre-aggregated analytics table | Adds sync complexity, real-time views simpler |
| Application-level calculations | Less efficient, duplicates logic |
| External analytics service | Overkill for single-user system |

### Sources
- [Supabase Query Optimization Guide](https://supabase.com/docs/guides/database/query-optimization)
- [PostgreSQL Aggregate Functions](https://www.postgresql.org/docs/current/functions-aggregate.html)

---

## Summary of Decisions

| Area | Decision | Confidence |
|------|----------|------------|
| Gmail Drafts | Native node with threadId parameter | High |
| Telegram Buttons | Inline keyboard with callback_data routing | High |
| Thread Context | Gmail Thread Get, limit to 10 messages | High |
| AI Generation | AI Agent with structured output parser | High |
| Analytics | PostgreSQL views with aggregate functions | High |

All research areas resolved. No NEEDS CLARIFICATION items remain.
