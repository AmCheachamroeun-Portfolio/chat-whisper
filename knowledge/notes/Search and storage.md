# Search and storage

Background: [[docs · ARCHITECTURE]], [[Messaging]].

## Search

- Matching and filters: [[features · search · criteria.ts|criteria]]
- Older history, read in bounded steps on request: [[features · search · history.ts|history]], [[features · search · use-older-search.ts|use-older-search]]
- Screens: [[features · chat · message-search.tsx|message-search]], [[features · search · global-search.tsx|global-search]]
- No search service. The screen must keep saying how far it looked.
- Searching people by username needs the `publicProfiles` index (`discoverable` + `username`). If the database refuses the query, the screen says search isn't working ([[features · contacts · use-people-search.ts|emptySearchMessage]]); it never says "No matches" for a failure. Test: [[tests · unit · people-search.test.ts]].

## On the device

- Drafts, unsent queue, waiting files and own wallpapers: [[lib · indexeddb · db.ts|db.ts]], one database per account
- Tabs stay in step through [[features · chat · store-channel.ts|store-channel]]
- Usage and clearing: [[features · settings · storage-settings.tsx|storage-settings]], [[features · settings · device-data.ts|device-data]]. Clearing never touches the server, and unsent work is kept unless chosen

Related: [[Installable app and push]], [[tests · unit · local-store.test.ts]], [[tests · unit · outbox.test.ts]]
