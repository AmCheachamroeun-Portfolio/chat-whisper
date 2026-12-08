# Authentication and users

Firebase Authentication in the browser; ID tokens verified on the server.

## Session states

[[features · auth · auth-provider.tsx|auth-provider]] turns Firebase's sign-in state into `loading`, `signed-out`, `unverified`, `onboarding` or `ready`, stored in [[features · auth · session.ts|session]]. [[features · auth · guard.tsx|RequireSession]] redirects screens that need a different state. This protects the interface only: real protection is in the security rules and in [[server · http.ts|route()]].

## Accounts

- Screens (sign in, sign up, reset, verify, onboarding): [[features · auth · auth-screens.tsx|auth-screens]]
- Profile and username creation: [[server · services · profiles.ts|profiles service]]
- Sign out and clearing cached data between accounts: [[features · auth · sign-out.ts|sign-out]]
- Sign out everywhere: [[app · api · account · sessions · route.ts|sessions route]], same recent sign-in rule
- Account deletion needs a sign-in from the last 5 minutes ([[app · api · account · route.ts|route]]), then runs in the [[server · services · account.ts|account service]]. Started from [[features · settings · account-settings.tsx|account-settings]]

## Other people

- Search and cached public profiles: [[features · profile · profiles.ts|profiles]]
- Contacts (direct writes, private) and blocking (server): [[features · contacts · hooks.ts|contacts hooks]]. Saving a contact does not notify anyone; a contact request does, and connects both people when accepted: [[Requests reporting and sharing]]
- Preferences (direct writes): [[features · settings · preferences.ts|preferences]]

Related: [[Data and security rules]], [[Architecture and API map]]
