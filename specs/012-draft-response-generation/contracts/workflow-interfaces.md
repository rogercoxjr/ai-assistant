# Contract: Workflow Interfaces

**Feature**: 012-draft-response-generation
**Date**: 2025-11-27
**Version**: 1.0.0

## Overview

This document defines the data flow interfaces between n8n workflows for draft response generation.

---

## 1. Workflow Architecture

```
┌────────────────────────────────────────────────────────────────────────┐
│                     Email Processing Pipeline                          │
├────────────────────────────────────────────────────────────────────────┤
│                                                                        │
│  ┌──────────────────┐    ┌──────────────────┐    ┌──────────────────┐ │
│  │ Email-Processing │    │ Classification-  │    │  Organization-   │ │
│  │     -Main        │───►│    Workflow      │───►│    Workflow      │ │
│  │   (existing)     │    │   (existing)     │    │   (existing)     │ │
│  └──────────────────┘    └────────┬─────────┘    └──────────────────┘ │
│                                   │                                    │
│                                   │ [DRAFT_REPLY action]               │
│                                   ▼                                    │
│                          ┌──────────────────┐                          │
│                          │ Draft-Generation │ ◄─── NEW                 │
│                          │    -Workflow     │                          │
│                          └────────┬─────────┘                          │
│                                   │                                    │
│                                   │ [Telegram callback]                │
│                                   ▼                                    │
│                          ┌──────────────────┐                          │
│                          │  Draft-Action-   │ ◄─── NEW                 │
│                          │    Handler       │                          │
│                          └──────────────────┘                          │
│                                                                        │
│  ┌──────────────────┐                                                  │
│  │ Draft-Expiration │ ◄─── NEW (Scheduled)                             │
│  │    -Checker      │                                                  │
│  └──────────────────┘                                                  │
│                                                                        │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Draft-Generation-Workflow

### Trigger

**Type**: Webhook (called by Organization-Workflow when action_v2 = 'DRAFT_REPLY')

### Input Interface

```typescript
interface DraftGenerationInput {
  // From Classification-Workflow
  email_id: number;
  classification_id: number;

  // From Gmail message
  gmail_message_id: string;
  gmail_thread_id: string;

  // Email metadata
  sender_email: string;
  sender_name: string;
  subject: string;
  received_at: string;

  // Email content
  body_plain: string;
  body_html?: string;

  // Classification context
  category: string;
  urgency: string;
  confidence: number;
}
```

### Processing Steps

```
1. Retrieve Thread Context
   └─► Gmail Node: Get Thread (threadId)
   └─► Code Node: Extract last 10 messages

2. Generate Draft
   └─► AI Agent Node: Generate reply with context
   └─► Structured Output Parser: Extract draft + confidence

3. Create Gmail Draft
   └─► Gmail Node: Create Draft (threadId, subject, body)
   └─► Code Node: Extract gmail_draft_id, generate link

4. Store in Database
   └─► Supabase Node: Insert draft record

5. Send Telegram Notification
   └─► Code Node: Format message with inline keyboard
   └─► Telegram Node: Send message

6. Update Draft with Telegram IDs
   └─► Supabase Node: Update telegram_message_id
```

### Output Interface

```typescript
interface DraftGenerationOutput {
  success: boolean;
  draft_id: number;
  gmail_draft_id: string;
  gmail_draft_link: string;
  telegram_message_id: string;
  generation_confidence: number;
  error?: string;
}
```

### Webhook Response

```json
{
  "success": true,
  "draft_id": 456,
  "message": "Draft created and notification sent"
}
```

---

## 3. Draft-Action-Handler

### Trigger

**Type**: Telegram Trigger (Updates: callback_query)

### Input Interface

```typescript
interface TelegramCallbackInput {
  callback_query: {
    id: string;
    from: {
      id: number;
      username: string;
    };
    message: {
      message_id: number;
      chat: {
        id: number;
      };
    };
    data: string;  // Format: "draft_[action]_[draftId]"
  };
}
```

### Processing Steps

```
1. Parse Callback Data
   └─► Code Node: Extract action + draftId

2. Load Draft Record
   └─► Supabase Node: Get draft by ID

3. Route by Action (Switch Node)
   ├─► send:    Execute Send Flow
   ├─► edit:    Execute Edit Flow
   ├─► rewrite: Execute Rewrite Flow
   └─► discard: Execute Discard Flow

4. Answer Callback Query
   └─► Telegram Node: Answer callback query

5. Update/Delete Telegram Message
   └─► Telegram Node: Edit or delete original message
```

### Action Flow Interfaces

#### 3.1 Send Flow

```typescript
interface SendFlowInput {
  draft_id: number;
  gmail_draft_id: string;
}

interface SendFlowOutput {
  success: boolean;
  sent_message_id?: string;
  sent_at?: string;
  error?: string;
}
```

**Steps:**
1. Gmail Node: Send Draft (draftId)
2. Supabase Node: Update draft status = 'sent', final_status = 'sent_as_is'
3. Call delete_draft_content function
4. Telegram Node: Edit message to confirmation

#### 3.2 Edit Flow

```typescript
interface EditFlowInput {
  draft_id: number;
  gmail_draft_link: string;
}

interface EditFlowOutput {
  success: boolean;
  link_sent: boolean;
}
```

**Steps:**
1. Telegram Node: Send message with Gmail link
2. Draft remains in 'pending' status
3. (User edits in Gmail - out of workflow scope)

#### 3.3 Rewrite Flow

```typescript
interface RewriteFlowInput {
  draft_id: number;
  rewrite_count: number;
  max_rewrites: number;  // 3
}

interface RewriteFlowOutput {
  success: boolean;
  awaiting_instructions: boolean;
  limit_reached: boolean;
}
```

**Steps (Initial):**
1. Check rewrite_count < 3
2. If limit reached: Send limit message, exit
3. Supabase Node: Update status = 'rewriting'
4. Telegram Node: Send rewrite prompt
5. Set conversation state to await instructions

**Steps (After Instructions):**
1. Receive text message with instructions
2. AI Agent Node: Generate new draft with instructions
3. Gmail Node: Delete old draft, create new draft
4. Supabase Node: Increment rewrite_count, update draft content
5. Telegram Node: Send new draft preview with keyboard

#### 3.4 Discard Flow

```typescript
interface DiscardFlowInput {
  draft_id: number;
  gmail_draft_id: string;
}

interface DiscardFlowOutput {
  success: boolean;
  draft_deleted: boolean;
}
```

**Steps:**
1. Gmail Node: Delete Draft
2. Supabase Node: Update status = 'discarded', final_status = 'discarded'
3. Call delete_draft_content function
4. Telegram Node: Edit message to confirmation

---

## 4. Draft-Expiration-Checker

### Trigger

**Type**: Schedule Trigger (every 1 hour)

### Input Interface

None (reads from database)

### Processing Steps

```
1. Find Expired Drafts
   └─► Supabase Node: Query pending drafts where expires_at < NOW()

2. For Each Expired Draft
   └─► Loop Node:
       ├─► Update status = 'expired', final_status = 'expired'
       ├─► Call delete_draft_content function
       └─► Telegram Node: Edit original message to expiration notice

3. Log Results
   └─► Code Node: Log count of expired drafts
```

### Output Interface

```typescript
interface ExpirationCheckOutput {
  checked_at: string;
  expired_count: number;
  draft_ids: number[];
}
```

---

## 5. Database Operations

### Insert Draft (Draft-Generation-Workflow)

```sql
INSERT INTO drafts (
  email_id,
  classification_id,
  draft_content,
  draft_subject,
  status,
  gmail_draft_id,
  gmail_draft_link,
  thread_context,
  generated_at,
  expires_at,
  generation_model,
  generation_confidence
) VALUES (
  $1, $2, $3, $4,
  'pending',
  $5, $6, $7,
  NOW(),
  NOW() + INTERVAL '24 hours',
  $8, $9
) RETURNING id;
```

### Update After Telegram Send

```sql
UPDATE drafts
SET
  telegram_message_id = $1,
  telegram_chat_id = $2,
  sent_to_telegram_at = NOW()
WHERE id = $3;
```

### Update Status on Action

```sql
UPDATE drafts
SET
  status = $1,
  final_status = $2,
  user_responded_at = NOW(),
  email_sent_at = CASE WHEN $1 = 'sent' THEN NOW() ELSE email_sent_at END
WHERE id = $3;
```

---

## 6. Error Handling

### Retry Strategy

| Error Type | Retry | Max Attempts | Backoff |
|------------|-------|--------------|---------|
| Gmail API 5xx | Yes | 3 | Exponential |
| Gmail API 4xx | No | - | - |
| Telegram API | Yes | 2 | 1 second |
| Supabase | Yes | 3 | 500ms |
| AI Generation | Yes | 2 | 1 second |

### Fallback Behavior

| Failure Point | Fallback Action |
|---------------|-----------------|
| Thread retrieval | Generate draft without context |
| Gmail draft creation | Store in DB only, notify user |
| Telegram send | Log error, retry on next trigger |
| AI generation | Send notification instead of draft |
| Draft send | Notify user to send from Gmail |

### Error Response Format

```typescript
interface WorkflowError {
  error_code: string;
  error_message: string;
  workflow_name: string;
  step_name: string;
  draft_id?: number;
  recoverable: boolean;
  timestamp: string;
}
```

---

## 7. Monitoring & Observability

### Logged Events

| Event | Log Level | Fields |
|-------|-----------|--------|
| Draft generated | INFO | draft_id, confidence, generation_time_ms |
| Gmail draft created | INFO | draft_id, gmail_draft_id |
| Telegram sent | INFO | draft_id, message_id |
| User action | INFO | draft_id, action, response_time_sec |
| Draft expired | INFO | draft_id, age_hours |
| Error | ERROR | error_code, message, stack |

### Metrics (n8n Execution Data)

- `draft_generation_duration_ms`: Time to generate draft
- `telegram_delivery_latency_ms`: Time from generation to Telegram delivery
- `user_response_time_hours`: Time from Telegram send to user action
- `gmail_api_success_rate`: Percentage of successful Gmail operations

---

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0.0 | 2025-11-27 | Initial contract definition |
