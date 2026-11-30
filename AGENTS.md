# Instructions for AI coding agents

## Project knowledge graph

A local code graph (Graphify) is in `graphify-out/`. It helps find the relevant code without reading the whole project.

**Use it** for questions that span several files: how a feature works, what depends on something, what a change could break. **Skip it** for small jobs where you already know which file to open.

```bash
graphify query "<question>" --budget 1500   # relevant symbols and files
graphify explain "commitMessage()"          # one symbol and its connections
graphify affected "src/server/http.ts"      # what depends on it (check before changing)
graphify path "<A>" "<B>"                   # how two things connect
```

- Ask narrow questions that use names from the code. Open only the files and lines the results point to.
- Do not load `graph.json`, `graph.html`, all of `GRAPH_REPORT.md` or the whole `knowledge/` folder into context.
- Do not re-read files that have not changed since you last read them.
- The graph is a guide, not the truth. Confirm in the source before relying on or changing anything.
- It does not show network calls or the rule files. See `knowledge/notes/Architecture and API map.md` for which code calls which API route, and open `firestore.rules` and `database.rules.json` directly.
- After a significant change (files added, moved or removed, or relationships changed), run `node scripts/knowledge.mjs update`. Skip it for trivial edits.
- If the graph is missing or `node scripts/knowledge.mjs status` shows it is out of date, update it or read the source directly.

## Safety

- Never read, print or index `.env.local`, other credential files or `*.log` files.
- Ask the owner before running anything that can send project content to an AI service: the `/graphify` build, `graphify extract` without `--code-only`, `graphify label`, or any command given a `--backend`.
- Do not edit `knowledge/generated/`; it is overwritten. Hand-written notes belong in `knowledge/notes/`.
