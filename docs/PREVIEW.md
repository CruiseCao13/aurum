# Private preview

The demo is a static PWA containing synthetic fixtures. The V0.1 build was verified on port 3000 from inside Codex Cloud. The environment describes a port 3000 HTTP portal but returned no hosted HTTPS URL, and this session exposes no forwarding tool. A localhost URL reaches the Cloud machine only.

## First choice — authenticated Codex HTTP preview

Use the current authenticated port 3000 preview if the environment begins providing a URL. Its session must stay running. On iPhone, open that exact HTTPS URL in Safari, verify the owner sign-in and demo entry, then use Share → Add to Home Screen with Open as Web App enabled. Verify opening from the icon and check the authorization flow again in its standalone browser context. A portal URL without a running service is insufficient.

## Alternative — Tailscale Serve from an existing private computer

Requires the owner's approval to authorize Tailscale and an existing computer that can stay awake. No new public hosting or repository access is needed. The compiled demo stays on the computer. Tailscale manages account/device identity and the HTTPS certificate. Use the Personal plan where eligible and confirm its current terms before connecting. The public certificate log can disclose the machine's tailnet DNS hostname, so use a generic machine name. Only authorized tailnet devices can reach the service. Keep access within the owner's devices and use Serve without Funnel.

1. Sign in to the same tailnet on the serving computer and the iPhone. Enable HTTPS certificates for the tailnet under Tailscale DNS settings if prompted.
2. Unpack the compiled demo privately. Serve the unpacked folder on loopback port 3000. For example, run `python3 -m http.server 3000 --bind 127.0.0.1 --directory /path/to/aurum-demo`.
3. Run `tailscale serve --bg http://127.0.0.1:3000` on the serving computer. Use its reported HTTPS URL in Safari. With Tailscale disconnected, verify the endpoint is unavailable. The local computer and Tailscale must remain running.
4. Open the demo, navigate all five tabs, then add it to the Home Screen. Browser and installed-app storage may be separate. Test with synthetic records and export a demo backup when moving between contexts.

[Tailscale Serve](https://tailscale.com/kb/1312/serve) · [HTTPS certificate visibility](https://tailscale.com/kb/1153/enabling-https) · [Pricing](https://tailscale.com/pricing)

An always-on hosted option would need authorization for a private hosting service and an access policy protecting the complete origin, including static assets and alternate hostnames, before upload. No third-party deployment or authorization was performed. Keep the GitHub repository private. Use the run commands in the README for a Codex or developer environment.

## Hosted iPhone option — Workers Static Assets and Cloudflare Access

Consider this only after the owner authorizes the service. A Workers Free static-assets deployment can use a `workers.dev` HTTPS address with an owner-only Cloudflare Access policy. Static-asset requests are free under the published terms. Access has a free tier for eligible small teams. No custom domain or GitHub OAuth connection is needed. Upload only `dist/` and exclude sourcemaps, archives and real data. Cloudflare receives the deployed bundle and access/authentication metadata. Demo records remain on the iPhone.

Configure the owner-only Access application and disable alternate version-preview URLs before assets become externally reachable. Use direct upload with a narrowly scoped credential in the owner's Cloudflare session. Verify that signed-out requests for HTML, JS, manifest and icons are rejected, then verify the signed-in install flow. If the account cannot enforce Access before exposing every URL, keep the deployment disabled. The account, identity allowlist and authorization are currently outstanding.

[Access on workers.dev](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [Static asset pricing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [Access plans](https://www.cloudflare.com/plans/zero-trust-services/)

## Round 3 handoff

The packaged static PWA includes the sample normalized bank, payroll and balance files plus offline routing. Use an owner-approved Cloudflare account on the Free plan. Complete account authorization in the Cloudflare UI or its local OAuth flow. No secrets are needed in chat.

1. Create the owner-only Access policy in the authorized Cloudflare account. Specify your own approved sign-in identity and keep alternate version preview URLs disabled.
2. Upload only the contents of the packaged demo build as Workers Static Assets. Do not connect the GitHub repository. Keep the URL disabled until the Access policy is verified to cover the route and its assets.
3. In a signed-out browser verify denial for HTML, JS, manifest and every asset. Then open the HTTPS URL in iPhone Safari while signed in, use Share → Add to Home Screen, and verify the standalone launch and Access session.
4. In Capture, choose the synthetic CSV, payroll JSON and balance JSON together. Review and confirm the batch, classify the exception, and open Savings reserve in Assets to inspect the statement and linked entries.

The reported Cloud port has no external HTTPS URL. This handoff is a deployment recipe and bundle. No external account or service has been created.

## V0.2.4 static upload

Use the tested V0.2.4 ZIP as the artifact. Its top level contains `index.html`, the manifest, the service worker and the built asset directory including the PDF worker. Upload this ZIP in Workers Static Assets or extract it and select its root if the dashboard uses directory upload. Maintain your account-level Access policy before enabling the endpoint, including alternate preview hosts. Verify sign-out denies the whole route. In Safari, verify the page, manifest and same-origin PDF worker load behind Access. This ZIP needs no build command, secrets, GitHub connection or server-side database. Use only the synthetic fixtures from the repository to try uploads. The commit does not create or publish a Worker.
