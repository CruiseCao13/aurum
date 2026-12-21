# iPhone client roadmap

| Route | Product capability | Maintenance |
| --- | --- | --- |
| Continue PWA | Same private URL and icon, responsive system type, file picker and upload, WebAuthn if enabled at the identity provider. Browser and iOS installation/update behavior apply. Widgets and native system integration are limited. | Lowest. Deliver verified backend and accessibility first. Keep the server authoritative and test Safari and the installed app separately. |
| Capacitor | Shares most React UI. Thin Swift/plugin layer can provide Keychain, Face ID local unlock, document pickers, share entry and local notifications. Widgets and share extensions require native targets. | Medium. Maintain signing, plugins, WKWebView compatibility, native privacy settings and safe external sign-in with the system browser. Avoid storing access tokens in the WebView. |
| SwiftUI | Native navigation, sizing, gestures and system accessibility. Enables native document picker, Share extension, WidgetKit, App Intents, Keychain and LocalAuthentication. | Highest. Requires a second UI, independent accessibility coverage and release pipelines. Share the versioned HTTP API and finance calculation results, not a second ledger or rule engine. |

Start with the online PWA and production verification. A signed Capacitor spike can validate document and sheet interactions if the PWA does not meet them. Native authentication must use an approved system sign-in and API audience. Face ID is a local unlock capability and does not replace server identity. Passkey support depends on the chosen identity flow and correctly associated domains. Background upload and refresh remain per-OS best effort. Keep full statements out of widget timelines and notifications. Move one screen at a time to SwiftUI only if verified device feedback justifies the maintenance load.

Xcode needs macOS, suitable signing access and device testing. Apple lists a standard Apple Developer Program fee of US$99/year or local currency. A free account can exercise limited personal-device signing, subject to provisioning limits. TestFlight and sustainable app distribution require program enrollment, signed releases and Apple's review/distribution requirements as applicable. No membership was purchased. Keep PWA delivery as a fallback through the same API and data schema, and verify update, sign-out, Share and recovery on actual devices before launch.

[Apple Developer Program](https://developer.apple.com/programs/) · [TestFlight](https://developer.apple.com/testflight/) · [Capacitor iOS](https://capacitorjs.com/docs/ios)

## Local iOS client

The first native target lives in `mobile/ios/App/App.xcodeproj`. It shares the encrypted local vault, finance code, SQL migrations and file readers. It has its **own** ledger, separate from Safari, the PWA and the cloud account. There is no session bridge, Access token in the web view or automatic upload. System authentication gates the view and covers it during inactivity. The vault password remains necessary after a cold start. Device authentication may fall back to the system passcode.

Use Node 24, run `npm ci`, `npm --prefix mobile ci`, then `npm --prefix mobile run sync` from the repository root. Run `npm run test:e2e -- --config mobile/playwright.config.ts` with WebKit installed. This tests only the synchronized web assets over loopback. Generated bundles, signing files and private data stay out of Git. The target uses Swift Package Manager and iOS 16 or later.

On a signing-capable Mac, select an authorized team and a unique identifier and run the App target on an iPhone. Before private data, verify unlock, cancellation and retry, app-switcher privacy, Files PDF unlock, Photos PNG/JPEG selection, relaunch, and verified encrypted ZIP recovery into an isolated ledger. The ZIP action depends on system file sharing support. No signed binary, cloud sign-in, TestFlight distribution or device acceptance is implied by a successful sync.
