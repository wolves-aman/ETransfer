# Privacy

ETransfer is designed to avoid storing transferred content. This document describes what the reference server processes.

## Content

- Chat messages, images, file chunks and file metadata are sent through WebRTC DataChannels and encrypted end to end between the two browsers.
- The signaling server relays room IDs, names, connection metadata and SDP/ICE candidates. It does not receive chat/file plaintext.
- Received files are written to the receiver's local filesystem. Senders do not upload files to the server.

## Server data

- In-memory room state: room ID, optional password hash, user names, connection identities. Destroyed when the room closes or the process exits.
- Access logs: timestamp, method, path, status, duration, client IP and request ID. Query strings are not logged.
- `STATS_FILE`, when configured, stores only the number of rooms created.
- TURN, when configured, relays encrypted WebRTC traffic and may retain connection metadata according to the TURN operator's policy.

## Browser storage

- The display name is stored in `localStorage`.
- Messages/images are kept in memory and cleared when the page starts; the current build does not restore chat across reloads.
- Service worker caches the app shell only.

## Third parties

- The default STUN servers are operated by Google.
- A configured TURN service is operated by whoever deploys it.

## Contact

Use GitHub Security Advisories for security reports. For privacy questions, open a non-sensitive issue in the repository.
