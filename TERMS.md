# Terms of Use

These terms apply to a hosted deployment of ETransfer. The open-source software itself is licensed under the MIT License; see `LICENSE`.

> Deployment note: before operating a public instance, replace `[Operator]` with the legal entity or person operating the service and replace `[Jurisdiction]` with the governing jurisdiction. This reference document is not a substitute for legal advice.

## 1. Service

ETransfer provides a browser-based, one-to-one, end-to-end encrypted transfer channel. [Operator] provides the signaling service and, where configured, a TURN relay. Transferred content is not stored by the signaling service.

## 2. Eligibility and acceptable use

You must be legally able to enter into these terms. You may not use the service to:

- violate applicable law
- infringe intellectual property or privacy rights
- distribute malware or unlawful content
- interfere with the service, other users, or network infrastructure
- attempt to bypass encryption, authentication, rate limits, or access controls

[Operator] may suspend or terminate access for abuse or security risk.

## 3. User responsibilities

- You are responsible for the files you send and for having the right to send them.
- You must verify the safety code through a trusted channel before trusting a session.
- You are responsible for saving received files securely.
- You must not use the service where end-to-end encryption or peer-to-peer transfer is prohibited.

## 4. Encryption and limitations

Chat, images, file metadata and file chunks use application-layer encryption. Audio, video and screen sharing rely on WebRTC DTLS and do not have an additional application-layer cipher. A malicious signaling server may attempt a man-in-the-middle attack; the safety-code comparison is the user-visible defense. [Operator] does not guarantee delivery, availability, or fitness for a particular purpose.

## 5. Availability and changes

The service is provided on an “as available” basis. [Operator] may change, suspend, or discontinue features, and may update these terms. Material changes will be posted with a new effective date.

## 6. Disclaimer and limitation of liability

To the maximum extent permitted by law, the service is provided without warranties of any kind. [Operator] is not liable for indirect, incidental, special, consequential, or punitive damages, or for lost data, profits, or business opportunities, arising from use of the service.

Nothing in these terms excludes liability that cannot be excluded under applicable law.

## 7. Termination

You may stop using the service at any time. [Operator] may suspend access for violation of these terms or to protect the service.

## 8. Governing law

These terms are governed by the laws of [Jurisdiction], without regard to conflict-of-law rules. Disputes will be handled by the courts of [Jurisdiction], unless mandatory law provides otherwise.

## 9. Contact

Use the repository’s GitHub Security Advisories for security reports. For other questions, use the contact channel published by [Operator].
