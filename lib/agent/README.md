# Agent Orchestration Layer

The interactive editor calls writing and review API routes. The serial-generation worker runs [the chapter pipeline](chapterPipeline.ts) and [the generation job](../jobs/generateChapterHandler.ts). Both use typed TypeScript services and share chapter context assembly.

## Design Principles

1. **Pure functions where possible** — agents don't mutate global state.
2. **Explicit inputs/outputs** — shared writing contracts live in `contracts.ts`. The worker also defines its chapter input and result types in `chapterPipeline.ts`.
3. **Fail-open for retrieval** — if RAG fails, the Writer still proceeds.
4. **State changes** — the editor asks the author to confirm a `StateDiff`. In serial generation, the worker validates the proposed changes before committing them with an accepted chapter.
5. **Durable serial generation** — the database records run progress and pending jobs so the worker can resume after a restart.

## Agent Inventory

| Agent | File | Input | Output | Status |
|---|---|---|---|---|
| **Outline / beat sheet** | `planOutline.ts`, per-chapter outline route | Story state or chapter context | Outline or editable chapter beats | The editor can generate beats for a chapter. The serial worker plans batches of chapters. |
| **Retrieval** | `retrieval.ts` | Novel and chapter context | Ranked memories | Vector similarity, keyword matches and chapter distance contribute to ranking. |
| **Writer** | Draft route, `chapterPipeline.ts` | Chapter context | Candidate prose | Streams a candidate in the editor and returns a draft to the worker. |
| **Critic** | Critic route, `chapterPipeline.ts` | Draft and context | Issues by severity | The editor shows feedback. Major or critical issues can trigger automatic revision in the worker. |
| **State Updater** | State-diff route, generation job | Chapter text and prior state | `StateDiff` | The editor offers a proposed update for confirmation. The worker validates and applies changes to accepted chapters. |
| **Summarizer** | Summarize route | Chapter text | Summary | Per-chapter summary. |
| **Tiered Summarizer** | `summaries.ts` | Chapter or volume summaries | Volume or novel summary | Aggregates summaries for later chapters. |
| **Judge** | [Judge snapshots](../evals/judgeSnapshot.ts) | Chapter window and open expectations | Scores with evidence | Defaults to `shadow`, records the verdict and its input for offline calibration. |

## Orchestration Flow

**Editor.** The author can edit a beat sheet before drafting. The Writer streams text into a candidate panel that also shows Critic feedback. The author chooses whether to replace the chapter, append the candidate, insert it at the cursor or discard it. The state-tracking panel lets the author review proposed changes to the story bible.

**Serial generation.** The worker plans chapters, loads the story facts valid before the next chapter, drafts, and runs the Critic. It can revise the draft and reassess it within the configured round limit. The generation job evaluates quality and proposed state changes before it commits accepted text, memory updates, run progress and follow-up jobs in one transaction. A candidate that fails these quality or state checks remains an editable draft. Continuous runs then pause for review. See [Judge calibration](../../docs/evals/judge-calibration.md) for the role of recorded scores.

## Context Builder

`buildChapterContext()` in `chapterContext.ts` receives the summaries and retrieval results selected by [the shared context assembler](chapterContextAssembly.ts). The resulting context includes the following inputs when available.

1. **Bible** — full novel bible.
2. **Story State** — optional `story_state` from Bible.
3. **Outline** — current chapter title/summary.
4. **Novel Summary** — high-level plot recap.
5. **Volume Summary** — current arc summary.
6. **Recent Chapters** — last 5 chapter summaries (or 900-char excerpts).
7. **Retrieved Memories** — top-K relevant chunks from RAG.

## Adding a New Agent

1. Define `YourAgentInput` and `YourAgentOutput` in `contracts.ts`.
2. Create a pure function or route handler that accepts the input and returns the output.
3. Add a prompt builder in `lib/llm/prompts/` with a corresponding `.test.ts`.
4. Wire the agent into the orchestration flow (usually `buildChapterContext()` or a route).
5. Update this README.

## Prompt Testing

Every agent prompt should have a Vitest file in `lib/llm/prompts/*.test.ts` that asserts:
- The prompt contains expected sections/keywords.
- The prompt does not exceed a reasonable token budget (optional).
- Edge cases (missing story_state, empty previous chapters) are handled.
