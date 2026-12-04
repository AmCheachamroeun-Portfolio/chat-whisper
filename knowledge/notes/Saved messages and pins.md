# Saved messages and pins

Background: [[Messaging]], [[Privacy and visibility]], [[docs · DATABASE]].

## Saved Messages

- A conversation of type `saved` with ID `s_{uid}` and exactly one member: you. It is created the first time you open or forward into it by `POST /api/conversations/saved` ([[server · services · conversations.ts|conversations service]]).
- It reuses the normal sending, files, voice, offline queue and forwarding code, so it needs no special storage. Access rules are the ordinary membership rules.
- Client pieces: [[features · conversations · saved.ts|saved.ts]], the row in [[features · conversations · conversation-list.tsx|conversation-list]], and the choice in [[features · chat · forward-dialog.tsx|forward-dialog]].

## Pinned messages

- `conversation.pins`: up to five `{messageId, pinnedBy, pinnedAt}`, newest first. Only the server changes it (`setPinned` in the [[server · services · messages.ts|messages service]]).
- Who may pin: anyone in a direct conversation or Saved Messages; in groups owners and admins, or everyone if the owner allows it ([[features · groups · permissions.ts|permissions]]). Locked conversations refuse.
- Only IDs are stored, so a pin cannot show text the message does not contain. Deleting a message removes its pin.
- UI: [[features · chat · pinned-bar.tsx|pinned-bar]] shows one pin at a time and cycles; [[features · chat · use-messages.ts|use-messages]] reads just those messages in one listener.

## Shared media

[[features · conversations · shared-media.tsx|shared-media]] in the details panel: Photos, Videos, Files, Voice and Links tabs ([[features · conversations · shared-items.ts|shared-items]]), 24 per page (links read 100 text messages), nothing read until a tab opens. Photo previews use the thumbnail route described in [[Media]].

Tests: [[tests · unit · pins-and-saved.test.ts]], [[tests · unit · media-access.test.ts]]
