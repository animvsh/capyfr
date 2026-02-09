# Phase 2: Intent & Logic Stress Test - Fix Log

## Issue
The system previously handled ambiguous prompts (e.g., "Look into Stripe") by defaulting to a general search or business lookup without context, often leading to irrelevant results or hallucinations. It lacked a mechanism to ask for clarification.

## Fix
Modified the reasoning loop and router to support clarification questions.

### Changes
1.  **`supabase/functions/capy-chat/types.ts`**:
    *   Added `clarificationQuestion` field to `Thought` and `InvestigationResult` interfaces.

2.  **`supabase/functions/capy-chat/brain/reasoning-loop.ts`**:
    *   Updated `buildThinkingPrompt` with specific instructions: "If the user provides a vague or ambiguous request... DO NOT GUESS. Ask for specific clarification."
    *   Updated `parseThoughtResponse` to handle the new JSON field.
    *   Updated `investigate` loop to detect clarification questions and return immediately.

3.  **`supabase/functions/capy-chat/router.ts`**:
    *   Updated `runInvestigation` to return the clarification question as the main response message.
    *   Updated `runInvestigationStreaming` to include the question in the 'complete' event.

## Verification
Static analysis confirms the prompt now explicitly forbids guessing on vague inputs and provides a structured way to return a question.
