# iPhone client roadmap

| Route | Product capability | Maintenance |
| --- | --- | --- |
| Continue PWA | Same private URL and icon, responsive system type, file picker and upload, WebAuthn if enabled at the identity provider. Browser and iOS installation/update behavior apply. Widgets and native system integration are limited. | Lowest. Deliver verified backend and accessibility first. Keep the server authoritative and test Safari and the installed app separately. |
| Capacitor | Shares most React UI. Thin Swift/plugin layer can provide Keychain, Face ID local unlock, document pickers, share entry and local notifications. Widgets and share extensions require native targets. | Medium. Maintain signing, plugins, WKWebView compatibility, native privacy settings and safe external sign-in with the system browser. Avoid storing access tokens in the WebView. |
| SwiftUI | Native navigation, sizing, gestures and system accessibility. Enables native document picker, Share extension, WidgetKit, App Intents, Keychain and LocalAuthentication. | Highest. Requires a second UI, independent accessibility coverage and release pipelines. Share the versioned HTTP API and finance calculation results, not a second ledger or rule engine. |

Start with the online PWA and production verification. A signed Capacitor spike can validate document and sheet interactions if the PWA does not meet them. Native authentication must use an approved system sign-in and API audience. Face ID is a local unlock capability and does not replace server identity. Passkey support depends on the chosen identity flow and correctly associated domains. Background upload and refresh remain per-OS best effort. Keep full statements out of widget timelines and notifications. Move one screen at a time to SwiftUI only if verified device feedback justifies the maintenance load.

Xcode needs macOS, suitable signing access and device testing. Apple lists a standard Apple Developer Program fee of US$99/year or local currency. A free account can exercise limited personal-device signing, subject to provisioning limits. TestFlight and sustainable app distribution require program enrollment, signed releases and Apple's review/distribution requirements as applicable. No membership was purchased. Keep PWA delivery as a fallback through the same API and data schema, and verify update, sign-out, Share and recovery on actual devices before launch.

[Apple Developer Program](https://developer.apple.com/programs/) · [TestFlight](https://developer.apple.com/testflight/) · [Capacitor iOS](https://capacitorjs.com/docs/ios)
