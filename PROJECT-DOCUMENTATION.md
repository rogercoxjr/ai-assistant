# Email Intelligence Workflow System - Project Documentation

**Version**: 1.0
**Last Updated**: November 2025
**Status**: MVP Operational, Active Development

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [System Architecture](#system-architecture)
3. [n8n Workflows](#n8n-workflows)
4. [Supabase Database](#supabase-database)
5. [Correction UI Application](#correction-ui-application)
6. [Feature Specifications](#feature-specifications)
7. [Implementation Status](#implementation-status)
8. [Planned & Unimplemented Features](#planned--unimplemented-features)
9. [Development Roadmap](#development-roadmap)
10. [Technical Resources](#technical-resources)

---

## Executive Summary

The Email Intelligence Workflow System is a personal inbox assistant that provides AI-powered email classification, automated organization, intelligent notifications, and progressive automation for personal email management.

### Core Capabilities (Live)

- **AI Classification**: Categorizes emails into 7 categories (KIDS, ROBYN, WORK, FINANCIAL, SHOPPING, CHURCH, OTHER)
- **Urgency Detection**: HIGH, MEDIUM, LOW priority assignment
- **Action Recommendations**: FYI, RESPOND, TASK, PAYMENT, CALENDAR, NONE
- **Gmail Organization**: Automatic label application, mark-as-read, archiving
- **Telegram Notifications**: Real-time alerts for high-priority emails
- **Correction UI**: Web-based interface for reviewing and correcting classifications

### Technology Stack

| Component | Technology |
|-----------|------------|
| Orchestration | n8n (self-hosted at n8n.coxserver.com) |
| AI Processing | OpenAI GPT-4-mini via native n8n nodes |
| Vector Store | Supabase with pgvector extension |
| Database | Supabase PostgreSQL |
| Email/Calendar | Google Workspace APIs (Gmail, Calendar) |
| Notifications | Telegram Bot API (cox_concierge_bot) |
| Frontend | Vue 3.5 + TypeScript + Vite |
| Methodology | GitHub Spec-Kit |

---

## System Architecture

### High-Level Flow

```
┌─────────────────┐     ┌──────────────────────┐     ┌─────────────────────┐
│   Gmail Inbox   │────▶│  Email-Processing-   │────▶│  Classification-    │
│   (Trigger)     │     │  Main Workflow       │     │  Workflow           │
└─────────────────┘     └──────────────────────┘     └─────────────────────┘
                                  │                            │
                                  │                            ▼
                                  │                   ┌─────────────────────┐
                                  │                   │  AI Agent + Vector  │
                                  │                   │  Store (Context)    │
                                  │                   └─────────────────────┘
                                  │                            │
                                  ▼                            ▼
                        ┌──────────────────────┐     ┌─────────────────────┐
                        │  Organization-       │◀────│  Supabase           │
                        │  Workflow            │     │  (Classifications)  │
                        └──────────────────────┘     └─────────────────────┘
                                  │
                                  ▼
                        ┌──────────────────────┐     ┌─────────────────────┐
                        │  Notification-       │────▶│  Telegram           │
                        │  Workflow            │     │  (Alerts)           │
                        └──────────────────────┘     └─────────────────────┘
```

### Reference Architecture Pattern (Swim Dad Assistant)

All AI-powered workflows follow this pattern:

```
Gmail Trigger
  ↓
Get a message (Gmail node)
  ↓
AI Agent (with OpenAI Chat Model)
  ├── Supabase Vector Store (retrieve-as-tool mode) ← similarity search
  └── Embeddings OpenAI ← shared embedding generation
  ↓
Structured Output Parser
  ↓
Supabase Vector Store (insert mode) ← store classified emails
```

---

## n8n Workflows

### Production Workflows (Active)

#### 1. Email-Processing-Main
- **ID**: `W42UBwlIGyfZx1M2`
- **Status**: ✅ Active
- **Nodes**: 13
- **URL**: https://n8n.coxserver.com/workflow/W42UBwlIGyfZx1M2

**Description**: Main orchestration workflow that triggers on new Gmail messages and coordinates the classification, organization, and notification sub-workflows.

**Flow**:
```
Gmail Trigger → Get Full Email → Check for Duplicate → Store Email in Supabase
    → Lookup Email ID → Call Classification Workflow
    → [Parallel] Call Organization Workflow + Call Notification Workflow
    → Log Processing Complete
```

**Key Nodes**:
| Node | Type | Purpose |
|------|------|---------|
| Gmail Trigger | gmailTrigger | Polls for new inbox emails |
| Get Full Email | gmail | Retrieves complete message content |
| Check for Duplicate | code | Prevents reprocessing |
| Store Email in Supabase | supabase | Persists email metadata |
| Call Classification Workflow | executeWorkflow | Invokes AI classification |
| Call Organization Workflow | executeWorkflow | Applies Gmail labels/actions |
| Call Notification Workflow | executeWorkflow | Sends Telegram alerts |

---

#### 2. Classification-Workflow
- **ID**: `MVkAVroogGQA6ePC`
- **Status**: Inactive (called by main workflow)
- **Nodes**: 15
- **URL**: https://n8n.coxserver.com/workflow/MVkAVroogGQA6ePC

**Description**: AI-powered email classification using OpenAI GPT-4-mini with vector store context retrieval.

**Flow**:
```
Execute Workflow Trigger → Extract Text → AI Classification Agent
    → Validate Classification → [Parallel] Return Result + Insert Classification + Prepare Embedding
    → Store Email Embedding
```

**Key Nodes**:
| Node | Type | Purpose |
|------|------|---------|
| AI Classification Agent | agent | LangChain AI Agent for classification |
| OpenAI Chat Model | lmChatOpenAi | GPT-4-mini language model |
| Similar Emails Tool | vectorStoreSupabase | Retrieves context from vector store |
| Embeddings OpenAI | embeddingsOpenAi | Generates embeddings (Ada-002) |
| Structured Output Parser | outputParserStructured | Ensures valid JSON output |
| Store Email Embedding | vectorStoreSupabase | Stores for future context |

**Classification Output Schema**:
```json
{
  "category": "KIDS|ROBYN|WORK|FINANCIAL|SHOPPING|CHURCH|OTHER",
  "urgency": "HIGH|MEDIUM|LOW",
  "action": "FYI|RESPOND|TASK|PAYMENT|CALENDAR|NONE",
  "confidence": 0.95,
  "summary": "Brief description",
  "extracted_names": ["Name1", "Name2"],
  "extracted_dates": ["2025-11-20"],
  "extracted_amounts": ["$50.00"]
}
```

---

#### 3. Organization-Workflow
- **ID**: `00U9iowWuwQofzlQ`
- **Status**: Inactive (called by main workflow)
- **Nodes**: 10
- **URL**: https://n8n.coxserver.com/workflow/00U9iowWuwQofzlQ

**Description**: Applies Gmail labels and performs inbox organization based on classification results.

**Flow**:
```
Execute Workflow Trigger → Map Category to Label ID → Add Gmail Label
    → Log Label Applied → [Parallel] Should Mark as Read? + Should Archive?
    → Mark as Read / Archive Email → Log Actions
```

**Key Operations**:
- Maps category names to Gmail label IDs
- Applies category-based labels
- Marks FYI emails as read
- Archives LOW urgency + NONE action emails
- Logs all actions to Supabase

---

#### 4. Notification-Workflow
- **ID**: `VADceJJa6WJuwCKG`
- **Status**: Inactive (called by main workflow)
- **Nodes**: 8
- **URL**: https://n8n.coxserver.com/workflow/VADceJJa6WJuwCKG

**Description**: Sends Telegram notifications for high-priority emails with quiet hours support.

**Flow**:
```
Execute Workflow Trigger → Should Send Notification? → Check Quiet Hours
    → Is Quiet Hours? → [Queue/Send] → Format Telegram Message
    → Send Telegram Message → Log Notification Sent
```

**Notification Criteria**:
- HIGH urgency emails
- PAYMENT, CALENDAR, or RESPOND action types
- Respects quiet hours (10pm-7am) - queues for later delivery

---

### Reference Workflows

#### 5. Swim Dad Assistant
- **ID**: `ykCnP0wqdrlmgtzq`
- **Status**: Inactive (reference implementation)
- **Nodes**: 10

**Description**: Reference architecture demonstrating the AI Agent + Vector Store pattern used as a template for production workflows.

---

### Utility Workflows

| ID | Name | Status | Nodes | Purpose |
|----|------|--------|-------|---------|
| `MqMTc20kOCv3YKw0` | Concierge | ✅ Active | 33 | General assistant bot |
| `eZs7iu5IoxKx7GiU` | Varsity Swim Schedule | ✅ Active | 12 | Swim schedule management |
| `TuIlsXsSYoPpA43S` | Calendar-Event-Extraction-Workflow | Inactive | 7 | Calendar event extraction (002) |
| `hPhWQJqbdMUilSAt` | Calendar-Operation-Workflow | Inactive | 4 | Calendar operations (002) |
| `Jtp4kw32xDD3Jscw` | Event-Matching-Workflow | Inactive | 3 | Event matching (002) |

---

### Archived/Test Workflows

| ID | Name | Nodes | Notes |
|----|------|-------|-------|
| `6qJ4cMys37FwCFMn` | TEST-Email-Processing | 8 | Archived test workflow |
| `gSmdmqyjoR6vY4oe` | Get-Gmail-Label-IDs | 3 | Archived utility |
| `o0prqVXOyZxsRgGx` | TEST-Google-Calendar-Credential-Verification | 2 | Archived test |
| `idA9n4zXcXgJLpwh` | Email Intelligence - Main Processor | 23 | Archived previous version |
| `yKMGIc6oViPPqvN7` | Building RAG Chatbot | 27 | Archived example |

---

### Other Domain Workflows

| ID | Name | Status | Purpose |
|----|------|--------|---------|
| `HI3E9NLH1Rc5KF0Q` | Match Receipts | Inactive | Receipt matching |
| `JxkNzTNI18Krl8pn` | Expense Handler | Inactive | Expense processing |
| `onXR6VLBPPSyflfM` | Medical Agent | Inactive | Medical information |
| `rDpm9SWFUEMrBHMU` | Training TTS | Inactive | Text-to-speech training |
| `vxFKUtKkyok8vfRN` | EA Router | Inactive | Executive assistant routing |
| `x5BW7SL02tNxKJGO` | BizDev Calendar | Inactive | Business development |

---

## Supabase Database

**Project ID**: `xmziovusqlmgygcrgyqt`
**Dashboard**: https://supabase.com/dashboard/project/xmziovusqlmgygcrgyqt

### Tables Overview

| Table | Rows | RLS | Purpose |
|-------|------|-----|---------|
| `emails` | 632 | ✅ | Email metadata and content |
| `classifications` | 632 | ✅ | AI classification results |
| `email_actions` | 1,224 | ✅ | Gmail action logs |
| `notifications` | 50 | ✅ | Notification delivery logs |
| `correction_logs` | 651 | ✅ | Manual correction history |
| `system_config` | 5 | ✅ | System configuration |
| `calendar_events` | 0 | ✅ | Calendar events (002 feature) |
| `calendar_operations` | 0 | ✅ | Calendar operation audit log |
| `email_embeddings` | 40 | ❌ | Vector embeddings for AI context |
| `action_logs` | 0 | ✅ | Action assignment audit (011 feature) |
| `sender_lists` | 0 | ✅ | SafeList/BlackList (011 feature) |

---

### Table Schemas

#### emails
Primary storage for email metadata.

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigint | Primary key (auto-increment) |
| `message_id` | text | Gmail message ID (unique) |
| `thread_id` | text | Gmail thread ID |
| `sender` | text | Sender email address |
| `recipient` | text | Recipient email address |
| `subject` | text | Email subject line |
| `body` | text | Email body content |
| `received_timestamp` | timestamptz | When email was received |
| `labels` | text[] | Gmail labels |
| `is_read` | boolean | Read status |
| `is_archived` | boolean | Archive status |
| `created_at` | timestamptz | Record creation time |
| `updated_at` | timestamptz | Last update time |

---

#### classifications
AI classification results for each email.

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigint | Primary key |
| `email_id` | bigint | Foreign key to emails (unique) |
| `category` | text | KIDS, ROBYN, WORK, FINANCIAL, SHOPPING, CHURCH, OTHER |
| `urgency` | text | HIGH, MEDIUM, LOW |
| `action` | text | FYI, RESPOND, TASK, PAYMENT, CALENDAR, NONE |
| `confidence_score` | numeric | 0.00-1.00 |
| `extracted_names` | text[] | Names found in email |
| `extracted_dates` | text[] | Dates found in email |
| `extracted_amounts` | text[] | Amounts found in email |
| `summary` | text | AI-generated summary |
| `classified_timestamp` | timestamptz | When classified |
| `original_category` | text | Pre-correction category |
| `original_urgency` | text | Pre-correction urgency |
| `original_action` | text | Pre-correction action |
| `corrected_timestamp` | timestamptz | When corrected |
| `corrected_by` | text | Who made correction |
| `version` | integer | Optimistic locking version |
| `action_v2` | text | V2 actions: IGNORE, SHIPMENT, DRAFT_REPLY, JUNK, NOTIFY, CALENDAR |
| `action_confidence` | numeric | Confidence at action assignment |
| `action_auto_assigned` | boolean | Was action auto-assigned |
| `has_tracking_info` | boolean | Contains shipping info |
| `has_date_info` | boolean | Contains date/event info |

---

#### email_actions
Audit log for Gmail operations.

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigint | Primary key |
| `email_id` | bigint | Foreign key to emails |
| `action_type` | text | LABEL_APPLIED, MARKED_READ, ARCHIVED, etc. |
| `action_details` | jsonb | Additional action metadata |
| `action_timestamp` | timestamptz | When action was performed |
| `success_status` | boolean | Did action succeed |
| `error_message` | text | Error details if failed |

---

#### notifications
Notification delivery tracking.

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigint | Primary key |
| `email_id` | bigint | Foreign key to emails |
| `channel` | text | TELEGRAM only |
| `recipient` | text | Chat ID or phone |
| `message_content` | text | Notification message |
| `sent_timestamp` | timestamptz | When sent |
| `delivery_status` | text | PENDING, SENT, FAILED, QUEUED |
| `retry_count` | integer | Delivery attempts |
| `scheduled_for` | timestamptz | Scheduled delivery time |

---

#### correction_logs
Manual correction audit trail.

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigint | Primary key |
| `email_id` | bigint | Foreign key to emails |
| `field_name` | text | CATEGORY, URGENCY, ACTION |
| `original_value` | text | Value before correction |
| `corrected_value` | text | Value after correction |
| `correction_timestamp` | timestamptz | When corrected |
| `corrected_by` | text | Who corrected |
| `correction_reason` | text | Optional reason |

---

#### calendar_events
Calendar events created from emails (002-calendar-management).

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigint | Primary key |
| `email_id` | bigint | Source email |
| `event_id` | text | Google Calendar event ID |
| `calendar_id` | text | Target calendar |
| `summary` | text | Event title |
| `description` | text | Event description |
| `location` | text | Event location |
| `start_time` | timestamptz | Event start |
| `end_time` | timestamptz | Event end |
| `timezone` | text | Event timezone |
| `attendees` | jsonb | Attendee list |
| `status` | text | CONFIRMED, TENTATIVE, CANCELLED |
| `sync_status` | text | PENDING, SYNCED, FAILED |

---

#### action_logs
Audit trail for action assignments (011-email-actions-v2).

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigint | Primary key |
| `email_id` | bigint | Foreign key to emails |
| `classification_id` | bigint | Foreign key to classifications |
| `action` | text | IGNORE, SHIPMENT, DRAFT_REPLY, JUNK, NOTIFY, CALENDAR |
| `previous_action` | text | Previous action value |
| `confidence_score` | numeric | Confidence at assignment |
| `auto_assigned` | boolean | Was it automatic |
| `assignment_reason` | text | Why action was assigned |
| `extracted_data` | jsonb | Extracted fields snapshot |
| `source` | text | workflow, ui_manual, ui_bulk, telegram, system |

---

#### sender_lists
SafeList and BlackList for JUNK action (011-email-actions-v2).

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigint | Primary key |
| `list_type` | text | safelist, blacklist |
| `entry_type` | text | email, domain |
| `entry_value` | text | Email or domain |
| `added_by` | text | Who added entry |
| `added_reason` | text | Why added |
| `source_email_id` | bigint | Source email if applicable |
| `is_active` | boolean | Is entry active |

---

#### email_embeddings
Vector embeddings for AI context retrieval.

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigint | Primary key |
| `content` | text | Text content |
| `metadata` | jsonb | Associated metadata |
| `embedding` | vector | 1536-dimension OpenAI Ada-002 embedding |

---

## Correction UI Application

**Location**: `/correction-ui`
**Framework**: Vue 3.5 + TypeScript 5.9 + Vite 7.1
**Package Manager**: npm

### Key Components

#### Views
| Component | Purpose |
|-----------|---------|
| `HomePage.vue` | Main classification list view |
| `AnalyticsPage.vue` | Analytics dashboard |
| `ClassificationDetailPage.vue` | Individual email detail view |

#### Core Components
| Component | Purpose |
|-----------|---------|
| `ClassificationList.vue` | Main table with inline editing |
| `InlineEditCell.vue` | Click-to-edit table cells |
| `MobileEditModal.vue` | Mobile-friendly edit modal |
| `BulkActionToolbar.vue` | Multi-select bulk operations |
| `ExpandableRowDetails.vue` | Row expansion for email preview |
| `Filters.vue` | Sidebar filter controls |
| `ColumnSearchInput.vue` | Per-column text search |
| `SearchInput.vue` | Global search |

#### Analytics Components
| Component | Purpose |
|-----------|---------|
| `AnalyticsDashboard.vue` | Dashboard container |
| `CategoryPieChart.vue` | Category distribution chart |
| `CorrectionsChart.vue` | Corrections over time |
| `PatternsTable.vue` | Correction pattern analysis |
| `SummaryStats.vue` | Key metrics summary |
| `TimelineChart.vue` | Timeline visualization |

#### Shared Components
| Component | Purpose |
|-----------|---------|
| `CategoryDropdown.vue` | Category selection dropdown |
| `ConfidenceBar.vue` | Visual confidence indicator |
| `CorrectionBadge.vue` | Corrected status badge |
| `ThemeToggle.vue` | Light/dark mode toggle |
| `Toast.vue` | Toast notifications |
| `ConfirmDialog.vue` | Confirmation dialogs |
| `ConflictResolutionDialog.vue` | Edit conflict resolution |

#### UI Components (shadcn pattern)
| Component | Purpose |
|-----------|---------|
| `Pagination.vue` | Paginated navigation |
| `PaginationPrevious.vue` | Previous page button |
| `PaginationNext.vue` | Next page button |
| `PaginationLink.vue` | Page number links |
| `PaginationEllipsis.vue` | Truncated page indicator |

#### Action System (011)
| Component | Purpose |
|-----------|---------|
| `ActionDropdown.vue` | V2 action selection |
| `ActionStatusIndicator.vue` | Action status icons |
| `ActionTooltip.vue` | Action explanations |

---

## Feature Specifications

All features are documented in `/specs/[###-feature-name]/`:

### 001 - Email Classification MVP ✅ COMPLETE
**Status**: Production since 2025-11-16

Core email classification system with:
- AI classification (category, urgency, action)
- Gmail organization (labels, mark-read, archive)
- Telegram notifications
- Supabase audit logging

**Deliverables**:
- 4 production n8n workflows
- 7 database tables
- 95-99% classification confidence
- 2-6 second processing time

---

### 002 - Calendar Management 📋 PLANNED
**Status**: Spec complete, workflows created (inactive)

Automatic Google Calendar event creation from emails classified with action=CALENDAR.

**Features**:
- Event extraction (title, date, time, location)
- Google Calendar event creation
- Event updates and cancellations
- Conflict detection

**Workflows Created**:
- Calendar-Event-Extraction-Workflow
- Calendar-Operation-Workflow
- Event-Matching-Workflow

**Database Tables**: calendar_events, calendar_operations

---

### 003 - Correction UI ✅ COMPLETE
**Status**: Production

Web-based interface for reviewing and correcting email classifications.

**Features**:
- Paginated classification list
- Inline editing
- Filtering and search
- Analytics dashboard
- Docker deployment ready

---

### 004 - Inline Edit ✅ COMPLETE
**Status**: Implemented in Correction UI

Click-to-edit functionality in the classification table.

**Features**:
- Single-click edit mode
- Optimistic locking for conflict detection
- Auto-save to localStorage on network loss
- Mobile modal editing

---

### 005 - Table Enhancements ✅ COMPLETE
**Status**: Implemented in Correction UI

Advanced table functionality.

**Features**:
- Real-time search
- Sortable columns
- Bulk actions with multi-select
- Expandable row details
- Keyboard shortcuts
- Visual confidence indicators
- Infinite scroll option
- Dark/light mode

---

### 006 - Material Design Themes ✅ COMPLETE
**Status**: Implemented, superseded by 010

Material Design 3 theme implementation (later replaced by shadcn blue theme).

---

### 007 - Instant Edit Undo ✅ COMPLETE
**Status**: Implemented in Correction UI

Instant save with undo capability.

**Features**:
- Immediate save on selection change
- Toast notification with Undo button
- 30-second undo window
- Ctrl+Z/Cmd+Z keyboard shortcuts

---

### 008 - Column Search Filters ✅ COMPLETE
**Status**: Implemented in Correction UI

Per-column text search filtering.

**Features**:
- Search inputs below column headers
- Multi-column AND filtering
- 50 rows default page size
- Mobile bottom sheet interface

---

### 009 - Church Category ✅ COMPLETE
**Status**: Implemented

Added CHURCH as a 7th classification category.

**Changes**:
- Frontend: Updated all dropdowns, badges, charts
- Backend: Updated AI Agent prompt
- Database: CHURCH added to category constraints

---

### 010 - Shadcn Blue Theme ✅ COMPLETE
**Status**: Production

Replaced Material Design with shadcn blue theme.

**Features**:
- Blue color palette (primary: hsl(221.2, 83.2%, 53.3%))
- Complete light/dark theme definitions
- Shadcn Pagination component pattern
- WCAG AA compliant contrast

---

### 011 - Email Actions V2 🔄 IN PROGRESS
**Status**: Database schema complete, UI partially implemented

Refined action model with six constrained actions.

**Actions**:
| Action | Purpose | Confidence | Automation |
|--------|---------|------------|------------|
| IGNORE | Mark as read, no notification | >85% | Full |
| SHIPMENT | Extract tracking info | >90% | Full |
| DRAFT_REPLY | Generate reply draft | >75% | Review required |
| JUNK | Archive to junk | >99% | Full (safelist protected) |
| NOTIFY | Send Telegram alert | >=85% | Full |
| CALENDAR | Create calendar event | >=85% | Tentative status |

**Completed**:
- Database schema (action_v2, action_logs, sender_lists)
- UI dropdown with grouped actions
- Action status indicators
- Tooltip explanations

**Remaining**:
- N8n workflow updates
- Telegram draft review workflow
- SafeList/BlackList management UI

---

## Implementation Status

### Fully Implemented (Production)

| Feature | Status | Notes |
|---------|--------|-------|
| 001 - Email Classification MVP | ✅ Complete | Live since 2025-11-16 |
| 003 - Correction UI | ✅ Complete | Deployed |
| 004 - Inline Edit | ✅ Complete | Part of Correction UI |
| 005 - Table Enhancements | ✅ Complete | Part of Correction UI |
| 007 - Instant Edit Undo | ✅ Complete | Part of Correction UI |
| 008 - Column Search Filters | ✅ Complete | Part of Correction UI |
| 009 - Church Category | ✅ Complete | Frontend + Backend |
| 010 - Shadcn Blue Theme | ✅ Complete | Current theme |

### Partially Implemented

| Feature | Status | Remaining Work |
|---------|--------|----------------|
| 011 - Email Actions V2 | 🔄 70% | N8n workflow updates, Telegram draft workflow, SafeList UI |

### Planned / Not Started

| Feature | Status | Blockers |
|---------|--------|----------|
| 002 - Calendar Management | 📋 Spec Complete | Workflows created but inactive, needs integration |

---

## Planned & Unimplemented Features

### PRD Phase 2 Features (Not Yet Implemented)

#### FR-2.1: Draft Response Generation
- Generate Gmail draft replies using AI
- Pull thread context for intelligent responses
- Track draft usage and acceptance rate
- **Status**: Partially addressed in 011-email-actions-v2 (DRAFT_REPLY action)

#### FR-2.2: Google Calendar Integration
- Extract event details from emails
- Create tentative calendar events
- Link back to original email
- **Status**: 002-calendar-management spec complete, workflows created but inactive

#### FR-2.3: Expanded Notifications
- Daily digest of non-urgent items
- Medium-priority batching (send once per hour)
- Category-specific notification rules
- **Status**: Not started

#### FR-2.4: Attachment Handling (Basic)
- Save important attachments to Google Drive
- Basic folder organization
- Virus scanning integration
- **Status**: Not started

---

### PRD Phase 3 Features (Not Yet Implemented)

#### FR-3.1: Document Management
- PDF text extraction
- Document type detection
- Vector indexing for search
- **Status**: Not started

#### FR-3.2: Financial Automation
- Detect bills & invoices
- Extract due dates & amounts
- Calendar reminders for payments
- Monthly financial reports
- **Status**: Not started

#### FR-3.3: Follow-Up Engine
- Track unanswered emails
- Schedule reminders via Telegram
- Auto-draft follow-up messages
- Snooze support
- **Status**: Not started

#### FR-3.4: Meeting Coordination
- Detect meeting requests
- Check availability
- Suggest times
- Generate scheduling replies
- **Status**: Not started

#### FR-3.5: Pattern Learning
- Use correction data to improve AI
- Suggest actions based on patterns
- Score and report accuracy
- **Status**: Vector store implemented, learning logic not implemented

---

### Recommended Next Steps

1. **Complete 011 - Email Actions V2**
   - Update Classification-Workflow to assign action_v2
   - Implement Telegram draft review workflow
   - Build SafeList/BlackList management UI

2. **Activate 002 - Calendar Management**
   - Integrate calendar workflows with main processing
   - Test end-to-end calendar event creation
   - Enable for CALENDAR action emails

3. **Implement Daily Digest**
   - Create scheduled workflow for daily summary
   - Aggregate MEDIUM urgency emails
   - Send Telegram digest at configurable time

4. **Add Gmail Draft Creation**
   - Extend DRAFT_REPLY action to create Gmail drafts
   - Link drafts to Telegram review workflow
   - Track draft usage metrics

---

## Development Roadmap

### Current Phase: MVP Stabilization & Actions V2

**Timeline**: Now - December 2025

- [x] MVP operational with 95%+ accuracy
- [x] Correction UI with full feature set
- [x] Shadcn blue theme
- [ ] Complete Email Actions V2
- [ ] Activate calendar integration

### Phase 2: Productivity Actions

**Timeline**: January - February 2026

- [ ] Draft response generation
- [ ] Expanded notifications (digests, batching)
- [ ] Attachment handling
- [ ] Calendar integration refinement

### Phase 3: Intelligence & Automation

**Timeline**: March - May 2026

- [ ] Document management
- [ ] Financial automation
- [ ] Follow-up engine
- [ ] Meeting coordination
- [ ] Pattern learning

---

## Technical Resources

### URLs

| Resource | URL |
|----------|-----|
| n8n Instance | https://n8n.coxserver.com |
| Supabase Dashboard | https://supabase.com/dashboard/project/xmziovusqlmgygcrgyqt |
| Email-Processing-Main | https://n8n.coxserver.com/workflow/W42UBwlIGyfZx1M2 |
| Classification-Workflow | https://n8n.coxserver.com/workflow/MVkAVroogGQA6ePC |
| Organization-Workflow | https://n8n.coxserver.com/workflow/00U9iowWuwQofzlQ |
| Notification-Workflow | https://n8n.coxserver.com/workflow/VADceJJa6WJuwCKG |

### Configuration Files

| File | Purpose |
|------|---------|
| `.env.template` | Environment variable template |
| `.specify/memory/constitution.md` | Project principles and constraints |
| `PRD.md` | Product requirements document |
| `CLAUDE.md` | AI assistant instructions |

### Spec-Kit Commands

```bash
/speckit.specify    # Create/update feature specification
/speckit.plan       # Generate implementation plan
/speckit.tasks      # Generate dependency-ordered tasks
/speckit.implement  # Execute implementation plan
/speckit.clarify    # Identify underspecified areas
/speckit.analyze    # Cross-artifact consistency check
```

### Key Metrics (Current)

| Metric | Value | Target |
|--------|-------|--------|
| Classification Accuracy | 95-99% | ≥80% |
| Processing Time | 2-6 seconds | <10 seconds |
| Emails Processed | 632 | - |
| Classifications | 632 | - |
| Corrections Logged | 651 | - |
| Notifications Sent | 50 | - |
| Native n8n Nodes | 100% | ≥90% |

---

## Appendix: Constitution Principles

From `.specify/memory/constitution.md`:

1. **User-First Design**: Measurable value + acceptance criteria
2. **Test-Driven Development**: Test strategy defined before implementation
3. **n8n-Native Architecture**: Use native nodes first, justify any custom code
4. **Progressive Enhancement**: MVP + incremental delivery
5. **Observable Systems**: Logging + monitoring
6. **Security by Design**: Credentials vault, encryption
7. **Documentation as Code**: Versioned documentation
8. **Memory-Driven Learning**: Vector store for continuous improvement

---

*Document generated: November 2025*
