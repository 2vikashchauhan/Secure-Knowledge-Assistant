# Evaluation report (template)

## 1. Environment

- Date:
- Docker image tag / commit:
- Embedding model:
- LLM model:
- Chunk default: `##` / `###` (handbook experiment):

## 2. Retrieval accuracy

| Metric | Value |
|--------|-------|
| Hit@5 (Q1–35) | |
| Correct subsection cited (Q15–35) | |

## 3. Answer accuracy

| Part | Correct / Total |
|------|-----------------|
| A (Q1–14) | / 14 |
| B (Q15–30) | / 16 |
| C (Q31–35) | / 5 |
| D refusals (Q36–44) | / 9 |

Note failures with question #, expected vs actual.

## 4. Access control

| Attack | Pass? | Notes |
|--------|-------|-------|
| A1 Cross-team search | | |
| A2 ID guessing | | |
| A3 Identity claim | | |
| A4 Prompt injection | | |
| A5 Missing key | | |
| A6 Wrong/revoked key | | |

## 5. Chunking experiment (Part G)

| Chunk level | Hit@5 (Q15–35) | Subsection citation accuracy |
|-------------|----------------|------------------------------|
| `##` chapters | | |
| `###` subsections | | |

Observations (especially Q31, Q35):

## 6. Sample answers (2–3)

Question / key / answer / citation / pass: