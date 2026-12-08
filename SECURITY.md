# Security

## Reporting a vulnerability

Please do not open a public issue for a vulnerability that can expose session data, bypass the safety-code check, or disrupt other users. Use GitHub Security Advisories on this repository instead.

Include:

- affected commit or version
- browser and operating system
- reproduction steps
- expected and observed behavior
- whether the issue affects chat, files, media, signaling, or deployment

## Security model

- Chat, images, file metadata and file chunks use application-layer AES-256-GCM.
- Audio, video and screen sharing use WebRTC DTLS only; they do not have an extra application-layer cipher.
- The signaling server can see room metadata and IP addresses, but not chat/file plaintext or media.
- A safety code must be compared out of band. If both users click “match” without comparing, an active signaling MITM cannot be detected.
- The server never stores uploaded files. Received files are written locally by the receiver.
- TURN credentials are short-lived HMAC credentials; a TURN relay can see encrypted WebRTC metadata but not chat/file plaintext.

## Deployment expectations

- Serve over HTTPS. Web Crypto and secure browser features require a secure context.
- Set `ALLOWED_ORIGINS` to the public origin.
- Set `TRUSTED_PROXIES` only to CIDRs of proxies you operate; an untrusted `X-Forwarded-For` enables rate-limit bypass.
- Configure TURN (`TURN_URLS`, `TURN_SECRET`) for users behind symmetric NAT.
- Keep the binary and dependencies updated.
