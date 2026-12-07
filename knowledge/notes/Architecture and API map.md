# Architecture and API map

One Next.js app. The browser reads and does everyday writes directly against Firebase (checked by security rules). Actions that need authority go through route handlers (checked in server code). See [[docs · ARCHITECTURE]].

## Layers

- `src/app/`: routes, in the groups `(marketing)`, `(auth)`, `(app)`, plus `demo/` and `api/`
- `src/features/`: screens, hooks and data access, one folder per feature
- `src/server/`: server only. [[server · http.ts|route()]] wraps every handler; `services/` holds the rules of the business
- `src/lib/`: constants, shared validation ([[lib · validation · schemas.ts|schemas.ts]]), IndexedDB, Firebase client setup
- Shell around signed-in screens: [[features · shell · app-shell.tsx|app-shell.tsx]]
- Appearance (wallpaper, text size, transparency): [[lib · theme.ts|theme.ts]] and [[features · settings · appearance-controls.tsx|appearance-controls]]
- Keyboard shortcuts: [[features · shortcuts · shortcut-layer.tsx|shortcut-layer]]
- [[Search and storage]] and [[Installable app and push]]
- [[Guest demo]]: the interface with local fictional data
- [[Requests reporting and sharing]]

## What every API request goes through

[[services · api.ts|api()]] adds the Firebase ID token (and an App Check token when configured). [[server · http.ts|route()]] checks App Check only if enforcement is on, verifies the token (and, by default, a verified email), validates the body, applies the [[server · rate-limit.ts|rate limit]], then calls the handler. Admin SDK access is in [[server · firebase-admin.ts|firebase-admin.ts]].

## Who calls which route

| Caller | Request | Route | Service |
| --- | --- | --- | --- |
| [[features · auth · auth-screens.tsx\|auth-screens]] | `GET /api/username` | [[app · api · username · route.ts\|route]] | [[server · services · profiles.ts\|profiles]] |
| [[features · auth · auth-screens.tsx\|auth-screens]] | `POST /api/profile` | [[app · api · profile · route.ts\|route]] | [[server · services · profiles.ts\|profiles]] |
| [[features · settings · profile-settings.tsx\|profile-settings]] | `PATCH /api/profile` | [[app · api · profile · route.ts\|route]] | [[server · services · profiles.ts\|profiles]] |
| [[features · auth · auth-provider.tsx\|auth-provider]] | `POST /api/profile/defaults` | [[app · api · profile · defaults · route.ts\|route]] | [[server · services · profiles.ts\|profiles]] |
| [[features · settings · account-settings.tsx\|account-settings]] | `DELETE /api/account` | [[app · api · account · route.ts\|route]] | [[server · services · account.ts\|account]] |
| [[features · contacts · hooks.ts\|contacts hooks]] | `POST /api/blocks` | [[app · api · blocks · route.ts\|route]] | [[server · services · account.ts\|account]] |
| [[features · contacts · hooks.ts\|contacts hooks]] | `POST /api/conversations/direct` | [[app · api · conversations · direct · route.ts\|route]] | [[server · services · conversations.ts\|conversations]] |
| [[features · conversations · new-conversation.tsx\|new-conversation]] | `POST /api/groups` | [[app · api · groups · route.ts\|route]] | [[server · services · groups.ts\|groups]] |
| [[features · conversations · details-panel.tsx\|details-panel]] | `POST /api/groups/{conversationId}` | [[app · api · groups · conversationId · route.ts\|route]] | [[server · services · groups.ts\|groups]] |
| [[features · chat · chat-view.tsx\|chat-view]] | `POST /api/messages/delete` | [[app · api · messages · delete · route.ts\|route]] | [[server · services · messages.ts\|messages]] |
| [[features · chat · forward-dialog.tsx\|forward-dialog]] | `POST /api/messages/forward` | [[app · api · messages · forward · route.ts\|route]] | [[server · services · messages.ts\|messages]] |
| [[features · chat · chat-view.tsx\|chat-view]] | `POST /api/messages/pin` | [[app · api · messages · pin · route.ts\|route]] | [[server · services · messages.ts\|messages]] |
| [[features · conversations · saved.ts\|saved]] | `POST /api/conversations/saved` | [[app · api · conversations · saved · route.ts\|route]] | [[server · services · conversations.ts\|conversations]] |
| [[features · media · media-url.ts\|media-url]] | `GET /api/media/{mediaId}/thumbnail` | [[app · api · media · mediaId · thumbnail · route.ts\|route]] | [[server · services · media.ts\|media]] |
| [[features · media · upload.ts\|upload]] | `POST /api/media/sign` | [[app · api · media · sign · route.ts\|route]] | [[server · services · media.ts\|media]] |
| [[features · media · upload.ts\|upload]] | `POST /api/media/complete` | [[app · api · media · complete · route.ts\|route]] | [[server · services · media.ts\|media]] |
| [[features · media · media-url.ts\|media-url]] | `GET /api/media/{mediaId}` | [[app · api · media · mediaId · route.ts\|route]] | [[server · services · media.ts\|media]] |
| [[features · groups · invite-links.tsx\|invite-links]] | `GET/POST/DELETE /api/groups/{conversationId}/invites` | [[app · api · groups · conversationId · invites · route.ts\|route]] | [[server · services · invites.ts\|invites]] |
| [[features · groups · invite-screen.tsx\|invite-screen]] | `POST /api/invites/preview`, `/join` | [[app · api · invites · join · route.ts\|route]] | [[server · services · invites.ts\|invites]] |
| [[features · notifications · push.ts\|push]] | `POST/DELETE /api/push/devices`, `POST /api/push/notify` | [[app · api · push · notify · route.ts\|route]] | [[server · services · push.ts\|push]] |
| [[features · settings · account-settings.tsx\|account-settings]] | `DELETE /api/account/sessions` | [[app · api · account · sessions · route.ts\|route]] | [[server · services · account.ts\|account]] |
| [[features · requests · store.ts\|requests store]] | `POST /api/requests` | [[app · api · requests · route.ts\|route]] | [[server · services · requests.ts\|requests]] |
| [[features · reports · report-dialog.tsx\|report-dialog]] | `POST /api/reports` | [[app · api · reports · route.ts\|route]] | [[server · services · reports.ts\|reports]] |
| [[features · auth · receipts.ts\|receipts]], [[features · auth · tidy.ts\|tidy]] | `POST /api/account/receipts`, `/tidy` | [[app · api · account · tidy · route.ts\|route]] | [[server · services · maintenance.ts\|maintenance]] |
| [[features · presence · presence.ts\|presence]] | `POST /api/presence/sync` | [[app · api · presence · sync · route.ts\|route]] | [[server · services · conversations.ts\|conversations]] |

## State

Zustand stores: [[features · auth · session.ts|session]], [[features · conversations · workspace.ts|workspace]], [[features · chat · outbox.ts|outbox]], [[features · chat · drafts.ts|drafts]], [[features · profile · profiles.ts|profiles]], [[features · notifications · hooks.ts|notifications]], [[stores · toast.ts|toasts]].
