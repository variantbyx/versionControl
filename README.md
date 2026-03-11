# Github

A MERN based GitHub replica with custom version control implemented from scratch.

## Copy Detection Module

This project now includes repository copy-detection checks that make "clone -> rename -> republish" behavior detectable.

Implemented checks:

1. Git history overlap detection (matching commit hash signatures).
2. Code similarity detection (token overlap + exact line overlap).
3. Search fingerprint extraction (quoted snippets for GitHub search).
4. Semantic and AST-shape similarity heuristics.
5. Human-review signals (shared comments, bug markers, scaffolding patterns).

### API endpoints

- `GET /repo/detection/:id` -> fetch stored detection report.
- `GET /repo/detection/:id?refresh=true` -> recompute and fetch report.
- `POST /repo/detection/:id/run` -> force recompute detection report.

Detection reports are automatically generated during:

- `POST /repo/create`
- `PUT /repo/update/:id`
