# Installing the iPhone app – without a Mac, for free

Apple only allows apps outside the App Store if they are signed. For this you need **no Mac
and no paid developer account**: the app is built for free in the cloud
(GitHub Actions) and brought to the iPhone on Windows with **Sideloadly** and your **regular Apple ID**.

| What | Cost |
|---|---|
| Building the app (GitHub Actions, public repo) | free |
| Sideloadly | free |
| Apple ID (no developer program needed) | free |
| Limitation | The app has to be re-signed every **7 days** (Sideloadly can do this automatically) |

## 1. Get the IPA

- **Simple:** On the [Releases page](https://github.com/diegohosilver/RayBanClaude/releases/latest)
  download the file `RayBanClaude.ipa`. For verification, `RayBanClaude.ipa.sha256` sits next to it –
  on Windows compare with: `Get-FileHash RayBanClaude.ipa -Algorithm SHA256`

Or build it yourself:

1. [Fork the repository](https://github.com/diegohosilver/RayBanClaude/fork).
2. In your fork, open the **Actions** tab, enable workflows, then choose **Build iOS app → Run workflow**.
3. Open the green run and download `RayBanClaude-ipa` under *Artifacts* at the bottom, then unzip it.
   Artifacts are kept for 30 days; run the workflow again if yours has expired.

## 2. Set up Sideloadly (Windows)

1. Install **iTunes and iCloud** from apple.com – the versions *from the Apple website*,
   not from the Microsoft Store (Sideloadly needs their drivers).
2. Download and install **Sideloadly** from <https://sideloadly.io>.
3. Connect the iPhone with a **USB cable** and tap "Trust This Computer" on the iPhone.

## 3. App onto the iPhone

1. Open Sideloadly and drag `RayBanClaude.ipa` into the window.
2. Enter your **Apple ID** → **Start**. (The password only goes to Apple; if you want to be careful, use
   an app-specific password or a secondary Apple ID.)
3. If Sideloadly reports that the bundle ID is taken: under *Advanced Options* choose your own
   bundle ID, e.g. `com.yourname.raybanclaude` (**without a hyphen**).
4. On the iPhone:
   - *Settings → General → VPN & Device Management →* your Apple ID → **Trust**
   - *Settings → Privacy & Security → Developer Mode →* **on** (the iPhone restarts)

## 4. Refresh every 7 days

With a free Apple ID the signature expires after 7 days. In Sideloadly, enable
"Automatic Refresh" (PC and iPhone on the same Wi-Fi) – then it happens on its own.
Alternatively just repeat step 3; settings and pairing are kept.

> With a paid Apple Developer account (€99/year) the signature lasts a year.
> Alternatives to Sideloadly: AltStore or SideStore.

## 5. Pair with the PC

1. Start **"RayBan Claude"** on the PC (`start.cmd`) → the dashboard opens.
2. With the iPhone on the same VPN as the PC, point the regular **Camera app** at the QR code.
3. "Open in RayBan Claude" → confirm **Pair**. Done.

The QR code holds the PC's VPN address. To pair over the home Wi-Fi, set `RAYBANCLAUDE_ALLOW_FROM=lan` and run
`firewall.ps1 -Lan`.

## Glasses Camera

Voice needs none of this. The steps below are for camera access only.

Meta's requirements, from the Wearables Developer Center documentation:

- A developer account at <https://wearables.developer.meta.com>, in an organization you create or join.
- A verified organization. Meta has required business or identity verification since December 9, 2026.
- Your personal Meta account set as a test account by that organization.
- Meta AI app V302 or later and glasses software V130 or later, for toolkit 1.2.0.

Then:

1. Meta AI app: Settings > App Info, tap the App version number five times, turn on **Developer Mode**, and choose Enable.
2. In RayBan Claude: Settings → **Connect glasses via Meta AI** → allow in the Meta AI app.
3. Tap **Glasses** at the bottom right and confirm the camera permission.

In developer mode you need **no** Meta app ID of your own. Only if you want to distribute the app to others via
Meta release channels do you enter it in `ios/Secrets.xcconfig`.
