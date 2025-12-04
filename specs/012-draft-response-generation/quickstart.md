# Quickstart: Draft Response Generation

**Feature**: 012-draft-response-generation
**Date**: 2025-11-27

## Overview

This guide covers environment setup, database migrations, workflow configuration, and testing procedures for the Draft Response Generation feature.

---

## Prerequisites

Before starting, ensure you have:

- [ ] 011-email-actions-v2 implemented and working
- [ ] n8n access at https://n8n.coxserver.com
- [ ] Supabase project access (xmziovusqlmgygcrgyqt)
- [ ] Gmail API credentials with drafts scope
- [ ] Telegram bot (cox_concierge_bot) configured
- [ ] OpenAI API key configured in n8n

---

## 1. Database Setup

### 1.1 Run Migrations

Execute migrations in order via Supabase SQL Editor:

```bash
# Order matters - run in sequence:
1. 20251127_drafts_gmail_integration.sql
2. 20251127_draft_analytics_view.sql
3. 20251127_draft_rate_functions.sql
4. 20251127_draft_content_deletion.sql
5. 20251127_draft_expiration.sql
```

### 1.2 Verify Schema

```sql
-- Check new columns exist
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_name = 'drafts'
  AND column_name IN ('gmail_draft_id', 'gmail_draft_link', 'thread_context', 'final_status', 'content_deleted_at');

-- Check view exists
SELECT * FROM draft_analytics_daily LIMIT 1;

-- Check functions exist
SELECT proname FROM pg_proc WHERE proname LIKE '%draft%';
```

### 1.3 Test Functions

```sql
-- Test rate calculation (will return nulls if no data)
SELECT * FROM get_draft_rates(30);

-- Test expiration function (returns 0 if no expired drafts)
SELECT expire_pending_drafts();
```

---

## 2. n8n Workflow Setup

### 2.1 Draft-Generation-Workflow

**Create new workflow in n8n:**

1. **Webhook Trigger**
   - Method: POST
   - Path: `/draft-generation`
   - Response: "Respond using 'Respond to Webhook' node"

2. **Gmail Get Thread**
   - Resource: Thread
   - Operation: Get
   - Thread ID: `{{ $json.gmail_thread_id }}`

3. **Code Node: Extract Context**
   ```javascript
   const messages = $input.first().json.messages || [];
   const recentMessages = messages.slice(-10);

   const threadContext = recentMessages.map(msg => {
     const headers = msg.payload.headers;
     const getHeader = (name) => headers.find(h => h.name.toLowerCase() === name.toLowerCase())?.value || '';

     return {
       messageId: msg.id,
       from: getHeader('From'),
       fromName: getHeader('From').split('<')[0].trim(),
       date: getHeader('Date'),
       subject: getHeader('Subject'),
       snippet: msg.snippet,
       isFromMe: getHeader('From').includes('roger')  // Adjust for your email
     };
   });

   return { threadContext };
   ```

4. **AI Agent**
   - Model: OpenAI Chat Model (gpt-4-turbo-preview)
   - System Prompt: (see research.md for template)
   - Output Parser: Structured Output Parser

5. **Gmail Create Draft**
   - Resource: Draft
   - Operation: Create
   - Thread ID: `{{ $('Webhook').first().json.gmail_thread_id }}`
   - Subject: `Re: {{ $('Webhook').first().json.subject }}`
   - Message: `{{ $json.draftContent }}`

6. **Code Node: Generate Gmail Link**
   ```javascript
   const draftId = $input.first().json.id;
   const gmailLink = `https://mail.google.com/mail/u/0/#drafts/${draftId}`;
   return { gmail_draft_id: draftId, gmail_draft_link: gmailLink };
   ```

7. **Supabase Insert**
   - Operation: Insert
   - Table: drafts
   - (Map all fields from previous nodes)

8. **Code Node: Format Telegram Message**
   ```javascript
   const draftId = $input.first().json.id;
   const draft = $('AI Agent').first().json;
   const email = $('Webhook').first().json;

   const message = `📧 **Draft Reply Ready**

   **Original Email:**
   From: ${email.sender_name} <${email.sender_email}>
   Subject: ${email.subject}

   **Generated Draft:**

   ${draft.draftContent.substring(0, 1000)}

   ⏰ Expires in 24 hours
   🤖 Confidence: ${Math.round(draft.confidence * 100)}%`;

   const keyboard = {
     inline_keyboard: [
       [
         { text: "✅ Send", callback_data: `draft_send_${draftId}` },
         { text: "📝 Edit in Gmail", callback_data: `draft_edit_${draftId}` }
       ],
       [
         { text: "🔄 Rewrite", callback_data: `draft_rewrite_${draftId}` },
         { text: "❌ Discard", callback_data: `draft_discard_${draftId}` }
       ]
     ]
   };

   return { message, reply_markup: keyboard };
   ```

9. **Telegram Send Message**
   - Chat ID: Your Telegram chat ID
   - Text: `{{ $json.message }}`
   - Parse Mode: Markdown
   - Reply Markup: `{{ JSON.stringify($json.reply_markup) }}`

10. **Supabase Update**
    - Update draft with telegram_message_id

11. **Respond to Webhook**
    - Response Code: 200
    - Response Body: `{ "success": true, "draft_id": {{ $json.id }} }`

### 2.2 Draft-Action-Handler

**Create new workflow in n8n:**

1. **Telegram Trigger**
   - Updates: `callback_query`

2. **Code Node: Parse Callback**
   ```javascript
   const data = $json.callback_query.data;
   const [prefix, action, draftId] = data.split('_');

   if (prefix !== 'draft') {
     throw new Error('Invalid callback prefix');
   }

   return {
     action,
     draftId: parseInt(draftId, 10),
     callbackQueryId: $json.callback_query.id,
     chatId: $json.callback_query.message.chat.id,
     messageId: $json.callback_query.message.message_id
   };
   ```

3. **Supabase Get Draft**
   - Operation: Select
   - Table: drafts
   - Filter: id = draftId

4. **Switch Node: Route by Action**
   - Conditions: action equals 'send', 'edit', 'rewrite', 'discard'

5. **Send Branch:**
   - Gmail Node: Send Draft
   - Supabase Update: status='sent', final_status='sent_as_is'
   - Telegram Edit: Confirmation message

6. **Edit Branch:**
   - Telegram Send: Gmail link message

7. **Rewrite Branch:**
   - Check rewrite_count < 3
   - Telegram Send: Rewrite prompt
   - (Handle instruction response in separate message trigger)

8. **Discard Branch:**
   - Gmail Node: Delete Draft
   - Supabase Update: status='discarded', final_status='discarded'
   - Telegram Edit: Confirmation message

9. **Telegram Answer Callback Query**
   - Callback Query ID: `{{ $json.callbackQueryId }}`

### 2.3 Draft-Expiration-Checker

**Create new workflow in n8n:**

1. **Schedule Trigger**
   - Interval: Every 1 hour

2. **Supabase Select**
   - Table: drafts
   - Filter: status='pending' AND expires_at < NOW()

3. **Loop: For Each Expired Draft**
   - Supabase Update: status='expired', final_status='expired'
   - Execute: delete_draft_content function
   - Telegram Edit: Expiration notice

4. **Code Node: Log Results**
   ```javascript
   const count = $input.all().length;
   console.log(`Expired ${count} drafts`);
   return { expired_count: count };
   ```

---

## 3. Integration with Existing Workflows

### 3.1 Modify Organization-Workflow

Add a branch after action assignment:

```
[After action is 'DRAFT_REPLY']
    │
    ▼
HTTP Request Node
    - Method: POST
    - URL: [Draft-Generation-Workflow webhook URL]
    - Body: {
        email_id, classification_id, gmail_message_id,
        gmail_thread_id, sender_email, sender_name,
        subject, received_at, body_plain, category,
        urgency, confidence
      }
```

---

## 4. Testing Procedures

### 4.1 Unit Tests

**Test 1: Draft Generation**
```
1. Send test email to monitored inbox with question
2. Wait for classification (should get DRAFT_REPLY if confidence > 75%)
3. Verify: Draft appears in Gmail Drafts folder
4. Verify: Telegram notification received with inline buttons
5. Verify: Database record created with all fields
```

**Test 2: Send Action**
```
1. Click "Send" button on Telegram notification
2. Verify: Email sent to original sender
3. Verify: Draft deleted from Gmail Drafts
4. Verify: Database updated: status='sent', final_status='sent_as_is'
5. Verify: Content deleted from database
```

**Test 3: Edit Action**
```
1. Click "Edit in Gmail" button
2. Verify: Receive Gmail draft link
3. Open link, edit draft, send manually from Gmail
4. (Manual verification required)
```

**Test 4: Rewrite Action**
```
1. Click "Rewrite" button
2. Verify: Receive rewrite prompt
3. Send instruction: "Make it shorter"
4. Verify: New draft generated and displayed
5. Verify: rewrite_count incremented
6. Repeat 3 times, verify limit message on 4th attempt
```

**Test 5: Discard Action**
```
1. Click "Discard" button
2. Verify: Confirmation message received
3. Verify: Draft deleted from Gmail
4. Verify: Database updated: status='discarded', final_status='discarded'
5. Verify: Content deleted from database
```

**Test 6: Expiration**
```
1. Generate draft, note expires_at time
2. Wait 24 hours (or manually set expires_at in past)
3. Trigger Draft-Expiration-Checker workflow
4. Verify: Draft marked expired
5. Verify: Expiration notice sent via Telegram
```

### 4.2 Analytics Tests

```sql
-- After running several test actions, verify analytics:

-- Check daily view
SELECT * FROM draft_analytics_daily ORDER BY date DESC;

-- Check rate calculations
SELECT * FROM get_draft_rates(7);

-- Expected after tests:
-- - total_drafts should match number of generated drafts
-- - acceptance_rate should reflect sent_as_is / total
-- - avg_response_hours should be reasonable
```

---

## 5. Environment Variables

Add to n8n credentials/environment:

| Variable | Description | Example |
|----------|-------------|---------|
| `TELEGRAM_CHAT_ID` | Your Telegram chat ID | `123456789` |
| `GMAIL_USER_EMAIL` | Your Gmail address | `roger@example.com` |
| `DRAFT_EXPIRATION_HOURS` | Hours until draft expires | `24` |
| `MAX_REWRITES` | Maximum rewrite attempts | `3` |
| `THREAD_CONTEXT_LIMIT` | Max thread messages for context | `10` |

---

## 6. Troubleshooting

### Common Issues

| Issue | Cause | Solution |
|-------|-------|----------|
| Draft not linked to thread | Missing threadId | Verify threadId passed to Gmail node |
| Subject doesn't match | Re: prefix handling | Ensure subject matches original exactly |
| Telegram buttons not working | Callback data too long | Keep draft IDs numeric |
| Expiration not triggering | Schedule not active | Enable workflow and check execution history |
| Analytics empty | No final_status set | Ensure all action flows set final_status |

### Debug Queries

```sql
-- Check draft status
SELECT id, status, final_status, gmail_draft_id, expires_at
FROM drafts
ORDER BY created_at DESC
LIMIT 10;

-- Check for orphaned drafts (no Gmail ID)
SELECT id, status FROM drafts
WHERE gmail_draft_id IS NULL AND status = 'pending';

-- Check content deletion compliance
SELECT id, content_deleted_at,
       CASE WHEN draft_content = '[DELETED]' THEN 'OK' ELSE 'NOT DELETED' END as content_status
FROM drafts
WHERE final_status IS NOT NULL;
```

---

## 7. Go-Live Checklist

- [ ] All migrations applied successfully
- [ ] Draft-Generation-Workflow created and tested
- [ ] Draft-Action-Handler created and tested
- [ ] Draft-Expiration-Checker created and scheduled
- [ ] Organization-Workflow modified to call draft generation
- [ ] All 6 test scenarios passing
- [ ] Analytics view returning correct data
- [ ] Error handling tested (API failures, invalid callbacks)
- [ ] Monitoring/logging configured in n8n
- [ ] Documentation updated in CLAUDE.md

---

## Next Steps

After completing setup:

1. Run `/speckit.tasks` to generate implementation tasks
2. Implement analytics UI components in correction-ui
3. Monitor draft acceptance rates for quality tuning
4. Consider adding feedback loop for AI prompt improvement
