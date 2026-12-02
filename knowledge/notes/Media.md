# Media

Photos, files, voice messages and profile pictures, stored in Cloudinary. The API secret stays on the server ([[server · cloudinary.ts|cloudinary.ts]]).

## Upload

1. [[features · chat · composer.tsx|composer]] or [[features · media · avatar-upload.tsx|avatar-upload]] calls [[features · media · upload.ts|uploadMedia]]. Voice is recorded by [[features · media · use-recorder.ts|use-recorder]].
2. `sign`: `signUpload` in the [[server · services · media.ts|media service]] checks permission and creates a `media` record marked pending.
3. The browser uploads straight to Cloudinary.
4. `complete`: the server asks Cloudinary what actually arrived and enforces the size limit.
5. The message refers to the record; the rules require it to belong to the sender and the conversation.

## Viewing and removal

- Chat attachments are private. [[features · media · media-url.ts|media-url]] asks the server for a short-lived link, after a membership check. Display components get links through [[features · media · media-context.tsx|media-context]], so they do not depend on the server directly. Images are shrunk first by [[features · media · compress.ts|compress]]. Display: [[features · media · message-media.tsx|message-media]], [[features · media · voice-player.tsx|voice-player]].
- Profile and group pictures are public by design.
- Deleting a message releases its file; the file is destroyed once nothing else refers to it.

Related: [[Messaging]], [[tests · unit · media-access.test.ts]]
