# Implementation Plan: Draft Response Generation

**Branch**: `012-draft-response-generation` | **Date**: 2025-11-27 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/012-draft-response-generation/spec.md`

## Summary

Extend the existing DRAFT_REPLY action from 011-email-actions-v2 to generate context-aware AI draft replies that are saved to Gmail Drafts, reviewed via Telegram with inline action buttons (Send/Edit/Discard), and tracked for analytics. Key capabilities include:
- Thread context retrieval (up to 10 messages) for intelligent draft generation
- Gmail Drafts API integration for native draft creation
- Telegram inline buttons for mobile-first approval workflow
- Draft usage analytics with acceptance/modification/rejection rates
- Immediate content deletion after final action (privacy requirement)

## Technical Context

**Language/Version**: JavaScript (n8n Code nodes), TypeScript 5.9+ (correction-ui)
**Primary Dependencies**: n8n native nodes (AI Agent, Gmail, Telegram), Vue 3.5+, Pinia 3.0, Supabase JS 2.84+
**Storage**: Supabase PostgreSQL (project: xmziovusqlmgygcrgyqt) - extends existing `drafts` table from 011
**Testing**: Manual n8n workflow testing, Vue component testing via Vitest
**Target Platform**: n8n Cloud (n8n.coxserver.com), Web browser (correction-ui)
**Project Type**: Hybrid (n8n workflows + web frontend)
**Performance Goals**: Draft generation <10 seconds, Telegram notification <60 seconds, Gmail API 99% success
**Constraints**: Max 10 thread messages for context, 3 rewrite limit per draft, 24-hour expiration
**Scale/Scope**: Single user, ~10-20 drafts/day expected volume

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] **User-First Design**: Feature delivers 30% reduction in email composition time (SC-006), 40% acceptance rate target (SC-002)
- [x] **Test-Driven Development**: Each user story has independent test defined; acceptance scenarios specified
- [x] **n8n-Native Architecture**: Uses native Gmail, Telegram, AI Agent nodes; Code nodes only for data transformation
- [x] **Progressive Enhancement**: P1 stories (draft generation, Gmail save, Telegram review) form MVP; P2 analytics/rewrite are incremental
- [x] **Observable Systems**: FR-014 requires logging all draft events; execution history in n8n
- [x] **Security by Design**: FR-019 mandates immediate content deletion; FR-017 prevents auto-send
- [x] **Documentation as Code**: This plan, research.md, data-model.md, contracts/ all versioned
- [x] **Memory-Driven Learning**: Thread context stored temporarily; analytics track acceptance patterns

## Project Structure

### Documentation (this feature)

```text
specs/012-draft-response-generation/
├── plan.md              # This file
├── research.md          # Phase 0: Gmail API, Telegram callbacks, AI prompting research
├── data-model.md        # Phase 1: Draft table extensions, analytics views
├── quickstart.md        # Phase 1: Setup and testing guide
├── contracts/           # Phase 1: Telegram message formats, workflow interfaces
│   ├── telegram-messages.md
│   └── workflow-interfaces.md
└── tasks.md             # Phase 2 output (via /speckit.tasks)
```

### Source Code (repository root)

```text
# n8n Workflows (via n8n MCP)
n8n workflows:
├── Draft-Generation-Workflow     # New: AI draft generation with thread context
├── Draft-Action-Handler          # New: Telegram callback processing
└── Draft-Expiration-Checker      # New: Scheduled 24-hour expiration

# correction-ui (existing Vue app)
correction-ui/
├── src/
│   ├── components/
│   │   └── drafts/
│   │       ├── DraftAnalytics.vue      # New: Analytics dashboard
│   │       └── DraftMetricCard.vue     # New: Individual metric display
│   ├── composables/
│   │   └── useDraftAnalytics.ts        # New: Analytics data fetching
│   ├── stores/
│   │   └── draftStore.ts               # New: Draft state management
│   └── types/
│       └── draft.ts                    # New: TypeScript interfaces
└── tests/
    └── components/
        └── DraftAnalytics.spec.ts      # New: Component tests
```

**Structure Decision**: Hybrid structure with n8n workflows handling core draft generation/action flows, and correction-ui Vue app providing the analytics dashboard. Extends existing patterns from 011-email-actions-v2.

## Complexity Tracking

> No Constitution violations identified. All implementation uses n8n-native nodes.

| Component | Native Node Used | Justification |
|-----------|------------------|---------------|
| Draft generation | AI Agent + OpenAI Chat Model | Native n8n AI node |
| Gmail operations | Gmail node (drafts.create, send, delete) | Native Gmail node |
| Thread retrieval | Gmail node (messages.get with threadId) | Native Gmail node |
| Telegram notifications | Telegram node with inline keyboard | Native Telegram node |
| Data transformation | Code node (JavaScript) | Permitted per constitution |

## Research Areas (Phase 0)

1. **Gmail Drafts API via n8n**: How to create drafts linked to threads, format RFC 2822 messages
2. **Telegram Inline Buttons**: Callback data format, button state management
3. **Thread Context Retrieval**: Gmail threadId usage, message ordering
4. **AI Prompt Engineering**: Context window management, language detection
5. **Analytics Aggregation**: Efficient rate calculations in PostgreSQL

## Design Outputs (Phase 1)

1. **data-model.md**: Extensions to drafts table (gmail_draft_id, thread_context), analytics views
2. **contracts/telegram-messages.md**: Message format for draft preview with inline buttons
3. **contracts/workflow-interfaces.md**: Data flow between workflows
4. **quickstart.md**: Environment setup, testing procedures
