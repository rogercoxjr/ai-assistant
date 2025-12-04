# Contract: Telegram Messages

**Feature**: 012-draft-response-generation
**Date**: 2025-11-27
**Version**: 1.0.0

## Overview

This document defines the Telegram message formats and inline keyboard contracts for draft approval workflow.

---

## 1. Draft Preview Message

**Purpose**: Notify user of new generated draft and provide action buttons.

### Message Format

```markdown
📧 **Draft Reply Ready**

**Original Email:**
From: {{senderName}} <{{senderEmail}}>
Subject: {{subject}}
Received: {{receivedDate}}

**Summary:**
{{emailSummary}}

---

**Generated Draft:**

{{draftPreview}}

---

⏰ Expires: {{expiresAt}}
🤖 Confidence: {{confidence}}%
```

### Template Variables

| Variable | Type | Description | Example |
|----------|------|-------------|---------|
| `senderName` | string | Original sender display name | "Jane Smith" |
| `senderEmail` | string | Original sender email | "jane@school.edu" |
| `subject` | string | Email subject (no Re: prefix) | "Swim Practice Schedule" |
| `receivedDate` | string | Formatted date | "Nov 26, 2025 2:30 PM" |
| `emailSummary` | string | AI-generated summary (max 200 chars) | "Jane is asking about..." |
| `draftPreview` | string | Full draft content (max 1000 chars) | "Hi Jane, Thanks for..." |
| `expiresAt` | string | Expiration time | "Nov 27, 2025 2:30 PM" |
| `confidence` | number | AI confidence percentage | 85 |

### Inline Keyboard Layout

```
┌─────────────────────────────────────────┐
│  ✅ Send  │  📝 Edit in Gmail          │
├─────────────────────────────────────────┤
│  🔄 Rewrite  │  ❌ Discard              │
└─────────────────────────────────────────┘
```

### Inline Keyboard JSON

```json
{
  "inline_keyboard": [
    [
      { "text": "✅ Send", "callback_data": "draft_send_{{draftId}}" },
      { "text": "📝 Edit in Gmail", "callback_data": "draft_edit_{{draftId}}" }
    ],
    [
      { "text": "🔄 Rewrite", "callback_data": "draft_rewrite_{{draftId}}" },
      { "text": "❌ Discard", "callback_data": "draft_discard_{{draftId}}" }
    ]
  ]
}
```

---

## 2. Callback Data Format

### Structure

```
draft_[action]_[draftId]
```

### Actions

| Action | Callback Data Pattern | Description |
|--------|----------------------|-------------|
| Send | `draft_send_123` | Send email immediately |
| Edit | `draft_edit_123` | Get Gmail link to edit |
| Rewrite | `draft_rewrite_123` | Request AI rewrite |
| Discard | `draft_discard_123` | Delete draft |

### Parsing Logic (Code Node)

```javascript
const callbackData = $json.callback_query.data;
const parts = callbackData.split('_');

// Validate format
if (parts.length !== 3 || parts[0] !== 'draft') {
  throw new Error('Invalid callback data format');
}

const action = parts[1];  // 'send', 'edit', 'rewrite', 'discard'
const draftId = parseInt(parts[2], 10);

if (isNaN(draftId)) {
  throw new Error('Invalid draft ID');
}

return { action, draftId };
```

---

## 3. Response Messages

### 3.1 Send Confirmation

```markdown
✅ **Email Sent Successfully**

Your reply to "{{subject}}" has been sent to {{recipientEmail}}.

📤 Sent at: {{sentAt}}
```

### 3.2 Edit in Gmail Link

```markdown
📝 **Edit Your Draft**

[Open Draft in Gmail]({{gmailDraftLink}})

Your draft is ready to edit. Once you're done:
1. Make your changes
2. Click Send in Gmail
3. (Optional) Let me know when sent so I can update analytics

⏰ Draft expires: {{expiresAt}}
```

### 3.3 Rewrite Prompt

```markdown
🔄 **Rewrite Request**

How would you like me to revise this draft?

**Instructions** (examples):
• "Make it more formal"
• "Shorten to 2-3 sentences"
• "Add more details about timing"
• "Make it friendlier"

Reply with your instructions and I'll generate a new version.

📊 Rewrites remaining: {{rewritesRemaining}}/3
```

### 3.4 Rewrite Complete

```markdown
🔄 **Draft Rewritten**

**Updated Draft:**

{{newDraftPreview}}

---

📊 Rewrite {{rewriteCount}}/3
```

*(Includes same inline keyboard as original preview)*

### 3.5 Rewrite Limit Reached

```markdown
⚠️ **Rewrite Limit Reached**

You've used all 3 rewrites for this draft.

[Edit in Gmail]({{gmailDraftLink}}) to make further changes manually.
```

### 3.6 Discard Confirmation

```markdown
❌ **Draft Discarded**

The draft reply to "{{subject}}" has been deleted.

Original email remains in your inbox.
```

### 3.7 Expiration Notice

```markdown
⏰ **Draft Expired**

Your draft reply to "{{subject}}" expired without action.

The draft is still available in your Gmail Drafts folder if you want to send it manually.

[View in Gmail]({{gmailDraftLink}})
```

### 3.8 Error Messages

```markdown
❌ **Error: {{errorType}}**

{{errorMessage}}

{{#if retryable}}
Please try again or contact support if the issue persists.
{{/if}}
```

| Error Type | Message |
|------------|---------|
| `DRAFT_NOT_FOUND` | "The draft could not be found. It may have been deleted or expired." |
| `GMAIL_API_ERROR` | "Failed to communicate with Gmail. Please try again." |
| `SEND_FAILED` | "Failed to send the email. Please try sending from Gmail directly." |
| `THREAD_DELETED` | "The original email thread no longer exists." |

---

## 4. Telegram API Configuration

### Send Message Parameters

```json
{
  "chat_id": "{{chatId}}",
  "text": "{{formattedMessage}}",
  "parse_mode": "Markdown",
  "reply_markup": {
    "inline_keyboard": [...]
  }
}
```

### Answer Callback Query Parameters

```json
{
  "callback_query_id": "{{callbackQueryId}}",
  "text": "{{shortNotification}}",
  "show_alert": false
}
```

| Parameter | Value | Description |
|-----------|-------|-------------|
| `callback_query_id` | From trigger | Required to dismiss loading |
| `text` | Short status | Optional notification (max 200 chars) |
| `show_alert` | `false` | `true` for modal popup, `false` for toast |

### Short Notifications (Answer Callback)

| Action | Notification Text |
|--------|------------------|
| Send | "Email sent!" |
| Edit | "Opening Gmail..." |
| Rewrite | "Enter rewrite instructions" |
| Discard | "Draft discarded" |
| Error | "Error occurred" |

---

## 5. Message Character Limits

| Field | Limit | Handling |
|-------|-------|----------|
| Full message | 4096 chars | Truncate draft preview |
| Callback data | 64 bytes | Use numeric draft ID |
| Button text | 64 chars | Use emoji + short text |
| Callback answer | 200 chars | Short status only |

### Truncation Logic

```javascript
function truncateForTelegram(text, maxLength = 1000) {
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength - 3) + '...';
}
```

---

## 6. State Machine

```
┌─────────────────────────────────────────────────────────────┐
│                                                             │
│  [Message Sent] ──────────────────────────────────────────┐ │
│       │                                                   │ │
│       ▼                                                   │ │
│  ┌─────────┐                                              │ │
│  │ PENDING │◄─────────────────────────────────────────────┤ │
│  └────┬────┘                                              │ │
│       │                                                   │ │
│       ├──── [Send clicked] ──────► SENT ──────────────────┤ │
│       │                              │                    │ │
│       │                              ▼                    │ │
│       │                         [final_status:            │ │
│       │                          sent_as_is]              │ │
│       │                                                   │ │
│       ├──── [Edit clicked] ──────► (remains PENDING)      │ │
│       │                              │                    │ │
│       │                              ▼                    │ │
│       │                         [User edits in Gmail]     │ │
│       │                              │                    │ │
│       │                              ▼                    │ │
│       │                         [final_status:            │ │
│       │                          sent_after_edit]         │ │
│       │                                                   │ │
│       ├──── [Rewrite clicked] ───► REWRITING ─────────────┤ │
│       │                              │                    │ │
│       │                              ▼                    │ │
│       │                         [AI generates new draft]  │ │
│       │                              │                    │ │
│       │                              ▼                    │ │
│       │                         [New message sent,        │ │
│       │                          returns to PENDING]      │ │
│       │                                                   │ │
│       ├──── [Discard clicked] ───► DISCARDED              │ │
│       │                              │                    │ │
│       │                              ▼                    │ │
│       │                         [final_status:            │ │
│       │                          discarded]               │ │
│       │                                                   │ │
│       └──── [24h timeout] ───────► EXPIRED                │ │
│                                      │                    │ │
│                                      ▼                    │ │
│                                 [final_status:            │ │
│                                  expired]                 │ │
│                                                           │ │
└───────────────────────────────────────────────────────────┘
```

---

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0.0 | 2025-11-27 | Initial contract definition |
