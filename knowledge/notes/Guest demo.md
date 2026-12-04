# Guest demo

`/demo` shows the chat interface with fictional people. No sign-in, no writes to Firebase or Cloudinary, and everything resets on reload. Only appearance choices are saved on the device.

- Screen: [[features · demo · demo-app.tsx|demo-app]], loaded in the browser only by [[features · demo · demo-loader.tsx|demo-loader]]
- Fictional data and state changes: [[features · demo · model.ts|model]]
- Simulated sending, typing, replies and uploads: [[features · demo · use-demo-actions.ts|use-demo-actions]]
- It reuses the app's view components through [[features · chat · composer-driver.ts|composer-driver]] and [[features · media · media-context.tsx|media-context]].

**Keep it isolated.** [[tests · unit · demo.test.ts]] fails if the demo's imports reach Firebase, the server code, IndexedDB or sign-in. Browser checks: [[tests · e2e · demo.spec.ts]].

It also simulates forwarding, pins, delete for me or everyone, Saved Messages, and a simplified details view ([[features · demo · demo-details.tsx|demo-details]], [[features · demo · demo-forward.tsx|demo-forward]]) that shares [[features · conversations · shared-media-view.tsx|shared-media-view]] and [[features · chat · forward-choice.tsx|forward-choice]] with the app.

Not in the demo: group management, search across chats, contacts, account settings.

Related: [[Messaging]], [[Media]]
