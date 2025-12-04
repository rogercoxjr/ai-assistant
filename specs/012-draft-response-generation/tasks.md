# Tasks: Draft Response Generation

**Input**: Design documents from `/specs/012-draft-response-generation/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/telegram-messages.md, contracts/workflow-interfaces.md, quickstart.md

**Tests**: Manual n8n workflow testing + Vue component testing via Vitest (as specified in plan.md)

**Organization**: Tasks grouped by user story to enable independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3, US4, US5)
- Include exact file paths in descriptions

## Path Conventions

- **n8n workflows**: Created via n8n MCP at n8n.coxserver.com
- **Database migrations**: Executed via Supabase MCP
- **correction-ui**: `correction-ui/src/` for Vue components

---

## Phase 1: Setup

**Purpose**: Database schema changes and shared infrastructure

- [x] T001 Apply migration 20251127_drafts_gmail_integration.sql to add new columns (gmail_draft_id, gmail_draft_link, thread_context, final_status, content_deleted_at) via Supabase MCP
- [x] T002 Apply migration 20251127_draft_analytics_view.sql to create draft_analytics_daily view via Supabase MCP
- [x] T003 [P] Apply migration 20251127_draft_rate_functions.sql to create get_draft_rates() function via Supabase MCP
- [x] T004 [P] Apply migration 20251127_draft_content_deletion.sql to create delete_draft_content() function via Supabase MCP
- [x] T005 [P] Apply migration 20251127_draft_expiration.sql to create expire_pending_drafts() function via Supabase MCP
- [x] T006 Verify all migrations applied successfully by running verification queries from quickstart.md

---

## Phase 2: Foundational (TypeScript Types)

**Purpose**: Shared TypeScript interfaces used by all user stories

**⚠️ CRITICAL**: Types must be complete before correction-ui work begins

- [x] T007 Create Draft TypeScript interfaces in correction-ui/src/types/draft.ts per data-model.md type definitions
- [x] T008 Create ThreadMessage interface in correction-ui/src/types/draft.ts per data-model.md
- [x] T009 [P] Create DraftAnalyticsDaily interface in correction-ui/src/types/draft.ts
- [x] T010 [P] Create DraftRates interface in correction-ui/src/types/draft.ts
- [x] T011 [P] Create FinalStatus type union in correction-ui/src/types/draft.ts
- [x] T012 Export all types from correction-ui/src/types/draft.ts and add to index

**Checkpoint**: Foundation ready - user story implementation can begin

---

## Phase 3: User Story 1 - AI Generates Context-Aware Draft Reply (Priority: P1) 🎯 MVP

**Goal**: Generate intelligent draft replies using email thread context with up to 10 previous messages

**Independent Test**: Send an email with a direct question, verify the system generates a draft reply that addresses the specific question and references relevant thread context

> **⚠️ NOTE**: n8n workflows (T013-T046) require manual creation via n8n UI at https://n8n.coxserver.com
> Refer to `quickstart.md` and `contracts/workflow-interfaces.md` for detailed configuration.

### Implementation for User Story 1

- [x] T013 [US1] Create Draft-Generation-Workflow skeleton in n8n with Webhook trigger (POST /draft-generation)
- [x] T014 [US1] Add Gmail Get Thread node to Draft-Generation-Workflow to retrieve thread by threadId
- [x] T015 [US1] Add Code node to Draft-Generation-Workflow to extract last 10 messages as ThreadContext per contracts/workflow-interfaces.md
- [x] T016 [US1] Add AI Agent node with OpenAI Chat Model to Draft-Generation-Workflow using prompt template from research.md
- [x] T017 [US1] Add Structured Output Parser to Draft-Generation-Workflow to extract draftContent, confidence, languageDetected
- [x] T018 [US1] Add Code node to Draft-Generation-Workflow for low-confidence fallback (send notification if confidence < 0.75)
- [x] T019 [US1] Add Supabase node to Draft-Generation-Workflow to insert draft record with thread_context and generation metadata
- [ ] T020 [US1] Test US1: Send test email, verify AI-generated draft addresses question with thread context

**Checkpoint**: Draft generation working - content-aware replies being created

---

## Phase 4: User Story 2 - Draft Saved to Gmail Drafts Folder (Priority: P1)

**Goal**: Create Gmail drafts linked to original email thread using Gmail API

**Independent Test**: Trigger DRAFT_REPLY action, verify a draft appears in Gmail Drafts folder linked to the original email thread with correct subject line and recipient

### Implementation for User Story 2

- [x] T021 [US2] Add Gmail Create Draft node to Draft-Generation-Workflow with threadId parameter per research.md
- [x] T022 [US2] Add Code node to Draft-Generation-Workflow to format subject as "Re: [Original Subject]" preserving existing Re: prefix
- [x] T023 [US2] Add Code node to Draft-Generation-Workflow to generate gmail_draft_link from draft ID
- [x] T024 [US2] Update Supabase insert node in Draft-Generation-Workflow to include gmail_draft_id and gmail_draft_link
- [x] T025 [US2] Add error handling branch in Draft-Generation-Workflow for Gmail API failures per contracts/workflow-interfaces.md fallback behavior
- [ ] T026 [US2] Test US2: Trigger DRAFT_REPLY, verify draft appears in Gmail Drafts linked to thread with correct To/Subject

**Checkpoint**: Gmail integration complete - drafts appear in user's Gmail Drafts folder

---

## Phase 5: User Story 3 - Review Draft via Telegram (Priority: P1)

**Goal**: Send draft preview to Telegram with inline action buttons (Send, Edit, Rewrite, Discard)

**Independent Test**: Verify Telegram message arrives with draft preview and four inline buttons, and each button triggers the correct action

### Implementation for User Story 3

- [x] T027 [US3] Add Code node to Draft-Generation-Workflow to format Telegram message per contracts/telegram-messages.md template
- [x] T028 [US3] Add Code node to Draft-Generation-Workflow to build inline keyboard JSON with callback_data format draft_[action]_[id]
- [x] T029 [US3] Add Telegram Send Message node to Draft-Generation-Workflow with inline keyboard and Markdown parse_mode
- [x] T030 [US3] Add Supabase update node to Draft-Generation-Workflow to save telegram_message_id and sent_to_telegram_at
- [x] T031 [US3] Add Respond to Webhook node to Draft-Generation-Workflow returning success response
- [x] T032 [US3] Create Draft-Action-Handler workflow in n8n with Telegram Trigger (callback_query updates)
- [x] T033 [US3] Add Code node to Draft-Action-Handler to parse callback_data per contracts/telegram-messages.md parsing logic
- [x] T034 [US3] Add Supabase Get node to Draft-Action-Handler to load draft by ID
- [x] T035 [US3] Add Switch node to Draft-Action-Handler to route by action (send, edit, rewrite, discard)
- [x] T036 [US3] Implement Send branch in Draft-Action-Handler: Gmail Send Draft, update status=sent/final_status=sent_as_is, delete content
- [x] T037 [US3] Implement Edit branch in Draft-Action-Handler: Send Gmail link message per contracts/telegram-messages.md
- [x] T038 [US3] Implement Discard branch in Draft-Action-Handler: Gmail Delete Draft, update status=discarded/final_status=discarded, delete content
- [x] T039 [US3] Add Telegram Answer Callback Query node to Draft-Action-Handler with short notification text
- [x] T040 [US3] Add Telegram Edit Message node to Draft-Action-Handler to update original message with result confirmation
- [x] T041 [US3] Create Draft-Expiration-Checker workflow in n8n with Schedule Trigger (every 1 hour)
- [x] T042 [US3] Add Supabase Select node to Draft-Expiration-Checker to find pending drafts where expires_at < NOW()
- [x] T043 [US3] Add Loop node to Draft-Expiration-Checker to process each expired draft (update status, delete content, notify)
- [x] T044 [US3] Add Telegram Edit Message node to Draft-Expiration-Checker to update expired draft messages
- [x] T045 [US3] Modify Organization-Workflow (existing) to call Draft-Generation-Workflow webhook when action_v2 = 'DRAFT_REPLY'
- [ ] T046 [US3] Test US3: Generate draft, verify Telegram notification, test all buttons (Send, Edit, Discard), test expiration

**Checkpoint**: Complete MVP - draft generation, Gmail save, and Telegram approval workflow functional

---

## Phase 6: User Story 4 - Track Draft Usage Analytics (Priority: P2)

**Goal**: Display acceptance rate, modification rate, and rejection rate in correction-ui dashboard

**Independent Test**: Generate 10 drafts, take various actions, verify dashboard displays accurate counts and rates

### Implementation for User Story 4

- [x] T047 [US4] Create useDraftAnalytics composable in correction-ui/src/composables/useDraftAnalytics.ts
- [x] T048 [US4] Implement fetchDraftRates() in useDraftAnalytics.ts calling get_draft_rates() RPC function with days parameter
- [x] T049 [US4] Implement fetchDailyMetrics() in useDraftAnalytics.ts querying draft_analytics_daily view
- [x] T050 [US4] Add time period filter support (7, 30, all) to useDraftAnalytics.ts
- [x] T051 [US4] Create draftStore in correction-ui/src/stores/draftStore.ts using Pinia for analytics state
- [x] T052 [US4] Create DraftMetricCard.vue component in correction-ui/src/components/drafts/DraftMetricCard.vue
- [x] T053 [US4] Implement DraftMetricCard.vue with metric name, value, percentage, and trend indicator
- [x] T054 [US4] Create DraftAnalytics.vue component in correction-ui/src/components/drafts/DraftAnalytics.vue
- [x] T055 [US4] Implement DraftAnalytics.vue with 4 metric cards (acceptance, modification, rejection, expiration rates)
- [x] T056 [US4] Add time period filter UI (7d/30d/All) to DraftAnalytics.vue
- [x] T057 [US4] Add low acceptance rate recommendation display to DraftAnalytics.vue (show when < 50%)
- [x] T058 [US4] Add drill-down capability to DraftAnalytics.vue showing list of emails for clicked metric
- [x] T059 [US4] Integrate DraftAnalytics.vue into correction-ui dashboard/navigation
- [ ] T060 [US4] Test US4: Generate drafts, take actions, verify analytics display correct rates and counts

**Checkpoint**: Analytics dashboard complete - users can track draft effectiveness

---

## Phase 7: User Story 5 - Request Draft Rewrite via Telegram (Priority: P2)

**Goal**: Allow users to request draft rewrites with natural language instructions via Telegram

**Independent Test**: Receive draft, click Rewrite, provide instructions, verify new draft generated following instructions

### Implementation for User Story 5

- [x] T061 [US5] Implement Rewrite branch in Draft-Action-Handler: check rewrite_count < 3, send prompt if available
- [x] T062 [US5] Add Telegram Send Message node for rewrite prompt per contracts/telegram-messages.md template
- [x] T063 [US5] Update Supabase to set status='rewriting' when rewrite requested
- [x] T064 [US5] Create rewrite instruction handler in Draft-Rewrite-Handler triggered by text message after rewrite callback
- [x] T065 [US5] Add AI Agent node for rewrite generation with original draft + instructions + thread context
- [x] T066 [US5] Add Gmail Delete Draft node to remove old draft before creating new one
- [x] T067 [US5] Add Gmail Create Draft node for rewritten draft linked to same thread
- [x] T068 [US5] Update Supabase to increment rewrite_count, update draft_content, gmail_draft_id, status='pending'
- [x] T069 [US5] Add Telegram Send Message node to display rewritten draft with inline keyboard
- [x] T070 [US5] Implement rewrite limit check (>= 3) with limit reached message per contracts/telegram-messages.md
- [ ] T071 [US5] Test US5: Request rewrite, provide instructions, verify new draft, test limit at 3 rewrites

**Checkpoint**: Rewrite feature complete - users can iteratively refine drafts via Telegram

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Error handling, documentation, and final validation

- [x] T072 [P] Add error handling and retry logic to Draft-Generation-Workflow per contracts/workflow-interfaces.md retry strategy
- [x] T073 [P] Add error handling to Draft-Action-Handler with user-friendly error messages per contracts/telegram-messages.md
- [x] T074 [P] Add logging nodes to all workflows for observability per contracts/workflow-interfaces.md logged events
- [ ] T075 Run all quickstart.md test scenarios (6 tests: generation, send, edit, rewrite, discard, expiration)
- [x] T076 Update existing workflows to handle DRAFT_REPLY action integration point
- [ ] T077 Verify content deletion (FR-019) works correctly after all final actions
- [ ] T078 Performance validation: draft generation < 10s, Telegram notification < 60s

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - migrations can start immediately
- **Foundational (Phase 2)**: Depends on Phase 1 - TypeScript types need schema knowledge
- **US1 (Phase 3)**: Depends on Phase 2 - needs types and database schema
- **US2 (Phase 4)**: Depends on US1 - extends Draft-Generation-Workflow
- **US3 (Phase 5)**: Depends on US2 - adds Telegram to existing workflow
- **US4 (Phase 6)**: Depends on Phase 2 only - can run parallel with US1-3
- **US5 (Phase 7)**: Depends on US3 - extends Draft-Action-Handler
- **Polish (Phase 8)**: Depends on US1-5 completion

### User Story Dependencies

- **User Story 1 (P1)**: Foundation + database schema required
- **User Story 2 (P1)**: Depends on US1 (extends same workflow)
- **User Story 3 (P1)**: Depends on US2 (extends same workflow, adds handler)
- **User Story 4 (P2)**: Independent of US1-3 after Foundation - can work in parallel
- **User Story 5 (P2)**: Depends on US3 (extends Draft-Action-Handler)

### Within Each User Story

- Models/types before services
- Services before UI components
- n8n workflow nodes in execution order
- Core implementation before integration

### Parallel Opportunities

- **Phase 1**: T003, T004, T005 can run in parallel (different functions)
- **Phase 2**: T009, T010, T011 can run in parallel (different interfaces)
- **Phase 6 (US4)**: Can start after Phase 2, parallel with US1-3
- **Phase 8**: T072, T073, T074 can run in parallel (different workflows)

---

## Parallel Example: Foundation Phase

```bash
# Launch parallel migrations (after T001-T002):
Task: "Apply migration 20251127_draft_rate_functions.sql"
Task: "Apply migration 20251127_draft_content_deletion.sql"
Task: "Apply migration 20251127_draft_expiration.sql"

# Launch parallel type definitions (after T007-T008):
Task: "Create DraftAnalyticsDaily interface"
Task: "Create DraftRates interface"
Task: "Create FinalStatus type union"
```

## Parallel Example: US4 Analytics (Independent)

```bash
# US4 can run in parallel with US1-3 workflow development:
# Team member on correction-ui can work while n8n workflows are built

Task: "Create useDraftAnalytics composable"
Task: "Create DraftMetricCard.vue component"
Task: "Create DraftAnalytics.vue component"
```

---

## Implementation Strategy

### MVP First (User Stories 1-3)

1. Complete Phase 1: Setup (database migrations)
2. Complete Phase 2: Foundational (TypeScript types)
3. Complete Phase 3: US1 (draft generation)
4. Complete Phase 4: US2 (Gmail save)
5. Complete Phase 5: US3 (Telegram review)
6. **STOP and VALIDATE**: Test complete MVP workflow end-to-end
7. Deploy/demo MVP

### Incremental Delivery

1. MVP (US1+US2+US3) → Core draft workflow functional
2. Add US4 (Analytics) → Dashboard visibility
3. Add US5 (Rewrite) → Enhanced user control
4. Polish phase → Production hardening

### Parallel Team Strategy

With multiple developers:
1. Team completes Setup + Foundation together
2. Once Foundation is done:
   - Developer A: US1 → US2 → US3 (n8n workflows)
   - Developer B: US4 (correction-ui analytics) - can work in parallel
3. After US3 complete:
   - Developer A: US5 (rewrite feature)
   - Developer B: Polish tasks

---

## Task Summary

| Phase | Tasks | Parallel Tasks | Story Coverage |
|-------|-------|----------------|----------------|
| Setup | 6 | 3 | Foundation |
| Foundational | 6 | 3 | Types |
| US1 | 8 | 0 | AI Draft Generation |
| US2 | 6 | 0 | Gmail Integration |
| US3 | 20 | 0 | Telegram Approval |
| US4 | 14 | 0 | Analytics Dashboard |
| US5 | 11 | 0 | Rewrite Feature |
| Polish | 7 | 3 | Error Handling |
| **Total** | **78** | **9** | **5 User Stories** |

---

## Notes

- All n8n workflows created via n8n MCP tools
- Database changes applied via Supabase MCP
- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- US4 is independent and can run parallel with core MVP work
