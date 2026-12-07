# Presence and typing

Stored in the Realtime Database because it can clean up when a connection drops.

- [[features · presence · presence.ts|presence]]: one connection entry per tab, last seen, shared listeners. Started by [[features · shell · app-shell.tsx|app-shell]].
- [[features · presence · typing.ts|typing]]: writes at most every 3 seconds, stops after 4 idle seconds, ignored after 6. Not written when you hide typing.
- [[server · mirror.ts|mirror]]: database rules cannot read Firestore, so the server copies membership and visibility across. Blocks are written by the [[server · services · account.ts|account service]].
- Removing someone, leaving and account deletion record the mirror work in `mirrorRepairs` inside the same transaction; other failed mirror writes are retried and then queued there. A later request finishes waiting records one by one. The mirror is always rebuilt from current Firestore data.
- Self-repair: if a read is refused, the browser calls `POST /api/presence/sync` once per page load, which runs `repairMirror` in the [[server · services · conversations.ts|conversations service]].

Related: [[Data and security rules]], [[tests · unit · signals.test.ts]], [[tests · unit · mirror.test.ts]], [[tests · unit · revocation.test.ts]]
