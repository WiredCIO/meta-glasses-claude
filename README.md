# Meta Glasses Claude

Voice and camera link from Ray-Ban Meta glasses to Claude Code on a Windows PC, through an iPhone app. This repository is a fork of [RayBan Claude](https://github.com/diegohosilver/RayBanClaude) by diegohosilver, under the MIT license.

## Operation

1. You say "Hey Claude" through the glasses' microphone.
2. The iPhone app converts your speech to text and sends it to the channel server on your PC.
3. Claude Code answers in its session, and the app reads the answer aloud.
4. Claude requests a photo from the glasses when a question needs one.
5. The app reads each tool approval aloud, and you answer by voice or on the phone.

## Fork Changes

| Area | Change |
|---|---|
| Network | The server accepts connections from this PC and from VPN addresses in 100.64.0.0/10. The home network is opt-in. |
| Pairing | The QR code carries the VPN address, so the app uses one address on every network. |
| Attachments | Replies attach files from the channel's inbox and outbox folders. More folders are opt-in. |
| Permissions | Claude Code starts in default permission mode. Replies, message edits, photo requests, and forgetting are pre-approved. |
| Spoken approvals | The app approves on an explicit yes or allow at the start of your answer. |
| Listening | The wake word stays active while the app reconnects to the PC. |
| Setup | `setup.cmd` checks for Bun and Claude Code and installs the locked dependencies. You install both tools yourself. |
| Removed | API gateway, Windows installer, Claude desktop link, and upstream Claude Code hooks. |

## Requirements

- Windows PC with Claude Code and Bun 1.1 or later
- Claude Code channels, a research preview feature
- iPhone on iOS 17.2 or later
- Ray-Ban Meta glasses paired in the Meta AI app, with Developer Mode on for camera access
- VPN that gives the PC an address in 100.64.0.0/10, such as Cloudflare Mesh or Tailscale

The upstream project names Ray-Ban Meta Gen 2. Gen 3 is untested.

## PC Setup

1. Run `setup.cmd`.
2. In an administrator PowerShell, run `.\firewall.ps1`. It opens the port on the `CloudflareWARP` adapter for 100.96.0.0/12. For another VPN, pass `-InterfaceAlias` and `-RemoteAddress`.
3. Run `start.cmd`. Claude Code starts with the channel, and the dashboard opens in your browser.

`start.cmd -Project C:\path\to\project` runs Claude Code in that folder. `start.cmd -New` starts a new conversation.

## iPhone App

The Build iOS app workflow in the Actions tab produces an unsigned `RayBanClaude-ipa` artifact. The [iPhone guide](docs/IPHONE-WITHOUT-MAC.md) covers installing it from Windows with Sideloadly and pairing with the QR code on the dashboard.

## Settings

| Variable | Default | Purpose |
|---|---|---|
| `RAYBANCLAUDE_PORT` | 18790 | Listening port. `start.cmd -Port` and `firewall.ps1 -Port` set it for one PC. |
| `RAYBANCLAUDE_ALLOW_FROM` | 100.64.0.0/10 | Allowed source ranges, comma-separated. `lan` adds the private ranges. |
| `RAYBANCLAUDE_ATTACH_ROOTS` | none | Extra attachment folders, semicolon-separated |

## Limits

- Photos only. The app sends no video.
- One Claude Code session per channel server.
- Traffic between the phone and the PC is HTTP. The VPN encrypts it in transit.
- Anyone holding the pairing token can prompt Claude and answer its approval requests.

## License

MIT. See [LICENSE](LICENSE).
