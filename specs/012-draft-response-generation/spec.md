# Feature Specification: Draft Response Generation

**Feature Branch**: `012-draft-response-generation`
**Created**: 2025-11-27
**Status**: Draft
**Input**: User description: "FR-2.1: Draft Response Generation - Generate Gmail draft replies using AI, pull thread context for intelligent responses, track draft usage and acceptance rate"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - AI Generates Context-Aware Draft Reply (Priority: P1)

As a user, I want the system to generate intelligent draft replies that understand the email thread context so I can quickly respond to emails without composing from scratch.

**Why this priority**: Core value proposition - the draft must be useful and context-aware to save time. Without intelligent drafts, the feature provides no value.

**Independent Test**: Send an email with a direct question, verify the system generates a draft reply that addresses the specific question and references relevant thread context.

**Acceptance Scenarios**:

1. **Given** an email arrives with DRAFT_REPLY action assigned, **When** the system processes it, **Then** a draft reply is generated that addresses the sender's request
2. **Given** an email is part of a multi-message thread, **When** generating a draft reply, **Then** the system retrieves up to 10 previous messages for context
3. **Given** the thread context contains relevant details (names, dates, commitments), **When** generating a draft, **Then** those details are incorporated accurately in the response
4. **Given** the original email contains a question, **When** generating a draft, **Then** the draft directly answers or acknowledges the question
5. **Given** the system cannot generate a meaningful draft, **When** confidence falls below threshold, **Then** a notification is sent instead of a low-quality draft

---

### User Story 2 - Draft Saved to Gmail Drafts Folder (Priority: P1)

As a user, I want generated drafts to appear in my Gmail Drafts folder so I can review, edit, and send them using my normal email workflow.

**Why this priority**: Gmail integration is essential for practical use - users should find drafts where they naturally look for them, not only in Telegram.

**Independent Test**: Trigger DRAFT_REPLY action, verify a draft appears in Gmail Drafts folder linked to the original email thread with correct subject line and recipient.

**Acceptance Scenarios**:

1. **Given** a draft reply is generated, **When** processing completes, **Then** the draft is created in the user's Gmail Drafts folder
2. **Given** a draft is created, **When** viewing in Gmail, **Then** the draft is linked to the original thread (appears as reply)
3. **Given** a draft is created, **When** viewing in Gmail, **Then** the To field is pre-populated with the original sender's address
4. **Given** a draft is created, **When** viewing in Gmail, **Then** the subject line follows "Re: [Original Subject]" format
5. **Given** the Gmail API call fails, **When** draft creation is attempted, **Then** the error is logged and user is notified via Telegram

---

### User Story 3 - Review Draft via Telegram (Priority: P1)

As a user, I want to receive drafts via Telegram with quick action buttons so I can approve, edit, or discard replies from my phone without opening email.

**Why this priority**: Mobile-first review workflow enables fast response times - the existing Telegram integration makes this the natural approval channel.

**Independent Test**: Verify Telegram message arrives with draft preview and three inline buttons (Send, Edit in Gmail, Discard), and each button triggers the correct action.

**Acceptance Scenarios**:

1. **Given** a draft is generated, **When** sent to Telegram, **Then** the message contains: original email summary, draft preview, and three action buttons
2. **Given** I click "Send" button, **When** the action is processed, **Then** the email is sent from my Gmail account and I receive confirmation
3. **Given** I click "Edit in Gmail" button, **When** the action is processed, **Then** I receive a direct link to the draft in Gmail
4. **Given** I click "Discard" button, **When** the action is processed, **Then** the draft is deleted from Gmail and marked as discarded in the database
5. **Given** I take no action within 24 hours, **When** the timeout expires, **Then** the draft remains in Gmail but is marked as "expired" (not auto-sent)

---

### User Story 4 - Track Draft Usage Analytics (Priority: P2)

As a user, I want to see how often I accept, modify, or reject generated drafts so I can understand the system's effectiveness and identify improvement areas.

**Why this priority**: Analytics enable continuous improvement - without tracking, there's no way to measure or improve draft quality over time.

**Independent Test**: Generate 10 drafts, take various actions on them, verify the dashboard displays accurate counts and rates for each outcome.

**Acceptance Scenarios**:

1. **Given** drafts have been processed, **When** I view the analytics section, **Then** I see total drafts generated, sent as-is, edited, and discarded counts
2. **Given** drafts have been processed, **When** I view analytics, **Then** I see acceptance rate (sent as-is / total), modification rate (edited / total), and rejection rate (discarded / total)
3. **Given** drafts have been generated over multiple weeks, **When** I view analytics, **Then** I can filter by time period (7 days, 30 days, all time)
4. **Given** the acceptance rate is below 50%, **When** viewing analytics, **Then** a recommendation is displayed to review draft quality settings
5. **Given** I click on a metric, **When** drilling down, **Then** I see the list of emails that contributed to that metric

---

### User Story 5 - Request Draft Rewrite via Telegram (Priority: P2)

As a user, I want to request a rewritten draft with specific instructions so I can get a better response without manually editing.

**Why this priority**: Re-write capability maximizes draft utility - users can iteratively refine responses while staying in Telegram.

**Independent Test**: Receive a draft in Telegram, click "Rewrite", provide instructions, verify new draft is generated following those instructions.

**Acceptance Scenarios**:

1. **Given** I am viewing a draft in Telegram, **When** I click "Rewrite", **Then** I am prompted to provide rewrite instructions
2. **Given** I provide rewrite instructions (e.g., "make it more formal"), **When** the system processes it, **Then** a new draft is generated following my instructions
3. **Given** a rewritten draft is generated, **When** sent to Telegram, **Then** the original draft is replaced with the new version
4. **Given** I request multiple rewrites, **When** viewing analytics, **Then** all rewrite attempts are counted as a single draft with rewrite_count tracked
5. **Given** I request more than 3 rewrites for the same email, **When** the limit is reached, **Then** I am advised to edit directly in Gmail

---

### Edge Cases

- What happens when the email thread has 50+ messages? System retrieves only the 10 most recent messages for context to stay within token limits
- How does the system handle emails in foreign languages? Drafts are generated in the same language as the original email
- What happens when Gmail Drafts API quota is exceeded? Draft is stored in database only, user is notified to check Gmail manually later
- How does the system handle emails with attachments? Attachments are referenced in context but not included in the draft reply
- What happens when the original email is deleted before draft is sent? User is notified that the thread no longer exists, draft is marked as failed
- How does the system handle replies to distribution lists or mailing lists? Reply-To address is used if present, otherwise defaults to From address

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST retrieve email thread context (up to 10 previous messages) before generating a draft reply
- **FR-002**: System MUST create Gmail drafts linked to the original email thread using the Gmail API
- **FR-003**: System MUST populate draft To field with the original sender's email address (or Reply-To if present)
- **FR-004**: System MUST format draft subject as "Re: [Original Subject]" (preserving any existing Re: prefix)
- **FR-005**: System MUST send draft preview to Telegram with inline action buttons: Send, Edit in Gmail, Discard
- **FR-006**: System MUST include a direct Gmail link in the "Edit in Gmail" action response
- **FR-007**: System MUST delete Gmail draft when user selects "Discard" action
- **FR-008**: System MUST send Gmail email when user selects "Send" action via Telegram
- **FR-009**: System MUST mark drafts as "expired" (not delete) after 24 hours with no user action
- **FR-010**: System MUST support draft rewrite requests with natural language instructions
- **FR-011**: System MUST limit rewrite attempts to 3 per draft, advising Gmail editing after limit
- **FR-012**: System MUST track draft outcomes: generated, sent_as_is, sent_after_edit, discarded, expired
- **FR-013**: System MUST calculate and display acceptance rate, modification rate, and rejection rate
- **FR-014**: System MUST log all draft generation and action events for analytics
- **FR-015**: System MUST generate drafts in the same language as the original email
- **FR-016**: System MUST store Gmail draft ID to enable deletion, sending, and link generation
- **FR-017**: System MUST NOT auto-send drafts under any circumstances - explicit user approval required
- **FR-018**: System MUST provide time-period filtering for analytics (7 days, 30 days, all time)
- **FR-019**: System MUST delete draft content and cached thread context immediately after final action (send/discard/expire), retaining only metadata for analytics

### Key Entities

- **Draft**: An AI-generated reply awaiting user approval, containing draft content, Gmail draft ID, status, Telegram message reference, and generation metadata
- **DraftAnalytics**: Aggregated metrics including total drafts, acceptance rate, modification rate, rejection rate, and average rewrites per draft
- **ThreadContext**: Collection of previous messages in an email thread used to inform draft generation, limited to 10 most recent messages

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Generated drafts address the original email's request or question in 80% or more of cases (measured by user acceptance without edit)
- **SC-002**: Draft acceptance rate (sent as-is without editing) exceeds 40% after 30 days of use
- **SC-003**: Average time from draft generation to user action is under 4 hours during business hours
- **SC-004**: 95% of draft Telegram notifications are delivered within 60 seconds of draft creation
- **SC-005**: Gmail draft creation succeeds for 99% of DRAFT_REPLY actions (1% failure tolerance for API issues)
- **SC-006**: Users report 30% reduction in time spent composing email replies within 30 days of adoption
- **SC-007**: Zero emails sent without explicit user approval via Telegram "Send" button
- **SC-008**: Rewrite feature used in less than 30% of drafts (indicating initial draft quality is sufficient)

## Clarifications

### Session 2025-11-27

- Q: How long should generated draft content and thread context be retained after final action? → A: Delete immediately after final action (send/discard/expire)

## Dependencies

- **011-email-actions-v2**: DRAFT_REPLY action type and base drafts table must be implemented
- **Gmail API**: OAuth2 access for drafts.create, drafts.delete, drafts.send, and messages.get operations
- **Telegram Bot**: Existing cox_concierge_bot with inline button callback support
- **OpenAI API**: GPT-4 for context-aware draft generation

## Assumptions

- 011-email-actions-v2 feature is complete and the `drafts` table exists in Supabase
- Gmail API credentials with drafts scope are already configured in n8n
- Telegram bot can handle inline button callbacks for user actions
- Thread context retrieval uses Gmail API messages.get with threadId parameter
- Draft quality improves over time as the system learns from acceptance/rejection patterns
- Users primarily interact via Telegram for mobile-first workflow
- Gmail draft links follow the format: https://mail.google.com/mail/u/0/#drafts/[draft_id]
