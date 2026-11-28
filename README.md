# Pitch Red-Team — a human-in-the-loop agent that stress-tests your startup pitch

**Task automated:** the first round of "investor-style" pitch scrutiny (finding hidden assumptions, drafting tough questions, and critiquing the founder's answers).
**Design rule:** the AI *attacks*, the founder *decides and answers*. The AI never writes the founder's answers.

## Run it (free, ~2 minutes)
Requires Node 18+. No npm dependencies.

Pick ONE free model option:
```bash
# A) Fully local & open-weight (Ollama: https://ollama.com)
ollama pull llama3.1:8b
node server.js

# B) Free tier API (Groq) - get a free key at console.groq.com
LLM_BASE_URL=https://api.groq.com/openai/v1 LLM_API_KEY=<your free key> LLM_MODEL=llama-3.3-70b-versatile node server.js

# C) Google Gemini free tier (OpenAI-compatible endpoint)
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai LLM_API_KEY=<free key> LLM_MODEL=gemini-2.0-flash node server.js
```
Open http://localhost:3000. Run `npm test` for the offline pipeline test (uses a fake model, costs nothing).
Never commit keys; they are read from environment variables only.

## Workflow & architecture
```mermaid
flowchart LR
  P[Founder pastes pitch] --> A[LLM: extract hidden assumptions<br/>+ exact quotes from pitch]
  A --> H1{{CHECKPOINT 1<br/>Human keeps / edits / rejects}}
  H1 --> C[LLM: investor question,<br/>evidence needed, 7-day test<br/>for KEPT assumptions only]
  C --> H2{{CHECKPOINT 2<br/>Human writes own answers}}
  H2 --> R[LLM: critique gaps<br/>never writes the answer]
  R --> E[Prep sheet .md export]
```
Server: `server.js` (Node, any OpenAI-compatible endpoint). UI: `public/index.html`.
Reliability: 2 automatic retries on HTTP errors, JSON-repair retry on malformed output, input validation, clear error messages in the UI, offline test suite.

## AI Disclosure Statement
| Item | Role | Plan |
|---|---|---|
| Llama 3.1 8B via Ollama (default) | runtime model | open-weight, runs locally, no cost |
| Llama 3.3 70B via Groq / Gemini Flash (optional) | runtime model | free tiers only |
| Claude Code (Anthropic) | AI-assisted *building* of the code and docs (declared) | not used at runtime |

Calls per full run: **3** (assumptions, challenges, critique). Estimated tokens per run: **~3,000–5,000**.

## Time-Saved Report (estimate — to be replaced with our measured test)
| Step | Before (manual) | After (agent) |
|---|---|---|
| List assumptions behind a pitch | 30–45 min | ~1 min + 3 min review |
| Draft investor questions + tests | 45–60 min | ~1 min + 3 min review |
| Gap-check own answers | 30 min (needs a mentor) | ~1 min |
| **Total** | **~2 h** | **~15 min incl. writing answers** |

> TODO before submission: time 3 real founders/classmates doing the manual task vs the agent and replace this estimate with measured numbers.

## Human Judgment
- Agent: proposes assumptions, questions, tests; points to gaps.
- Human: decides which assumptions are real (Checkpoint 1), writes every answer (Checkpoint 2), and acts on the verdict.
- Why: investors fund the founder's judgment, not the model's. Every assumption shows the **exact quote** from the pitch (or says "Inferred") so it can be verified.

## Responsible AI
- **Data:** only the text the user pastes; sent to the chosen model endpoint (local with Ollama = never leaves the machine). Nothing is stored server-side.
- **Limits:** small models can misread pitches, invent plausible-sounding objections, and know nothing about live market data; the agent states "unknown" rather than numbers, but it can still be wrong.
- **Bias:** models reflect Western startup norms; may under-challenge or over-challenge niche/non-tech markets. Treat output as a prompt for thinking.
- **Failure cases:** malformed JSON (auto-retried then reported), model offline (clear error), very short pitches (rejected).
