# Soundcheck for Astro · Google Sheets

Google Sheets is optional. You can keep the existing Google tag or GTM setup, or use Sheets alone. The WordPress plugin does not participate.

## Try it locally first

From the source project run `npm ci` and `npm run demo:sheets`. Open http://127.0.0.1:4341/ and use **Live split**. A view adds an assignment. Clicking the sample CTA updates that same assignment. Use **New visitor** to create another. Previews add nothing. No Google sign-in or deployment is needed for this demo.

The simulator runs the actual server handler and the supplied Apps Script code with in-memory substitutes for Google services. Its simulated Sheet is discarded on server restart. Browser assignments survive restart, so choose **New visitor** for a fresh row. A live Google deployment, provider quotas and account permissions need a separate staging check.

## 1. Prepare a destination for each client

Use a dedicated private Google Sheet for one site. Keep staging and production separate. Only give edit access to trusted admins because editors can access the bound script. Share a separate report with anyone who should only see totals.

1. In a new spreadsheet open **Extensions → Apps Script**. Paste the entire contents of [Soundcheck.gs](Soundcheck.gs) into the script editor and save. The installed copy is under `node_modules/@red-ear/soundcheck-astro/sheets/`.
2. Run **setupSoundcheck** in the editor as the owner. Review Google's permissions. The setup creates **Soundcheck results** and **Soundcheck log**. Return to the spreadsheet to copy the private key from the dialog. Running setup again in the same project displays the existing key.
3. Choose **Deploy → New deployment → Web app**. Execute as the deploying user. The server must be able to call the web app without interactive Google sign-in. Select **Anyone** only if permitted for the account. This makes the script URL callable, while the spreadsheet stays private and writes require a valid signature. If the workspace prohibits this deployment, leave Sheets disabled and consult the administrator.
4. Copy the deployment URL ending in `/exec`. Use **Manage deployments** and a new version when updating deployed code.

The script checks a timestamped HMAC signature and will not write unsigned data. The signing key belongs only in the bound script's properties and the site's server secrets. Never put either setting in a `PUBLIC_` variable, a component prop, a client bundle, a repository or a spreadsheet cell.

## 2. Add the server route

Set these private environment variables in the host's secrets manager. Local development can use an ignored `.env` file. Replace both placeholders.

```dotenv
SOUNDCHECK_SHEETS_URL=https://script.google.com/macros/s/DEPLOYMENT_ID/exec
SOUNDCHECK_SHEETS_SECRET=PRIVATE_KEY_FROM_SETUP
```

Copy [endpoint.ts](endpoint.ts) to `src/pages/api/soundcheck.ts`. Set the actual HTTPS origin with no trailing slash and allowlist the intended experiment IDs and matching goals. The default click goal is `click`. Use `submit` for submit attempts and `custom` for confirmed success. The handler rejects unlisted tests. The server route returns HTTP 204 only after the writer confirms success.

- **Astro with a server adapter** can serve just this route on demand while keeping the rest of the site static. The example reads server environment settings through `import.meta.env`. For runtime-only secrets use the host's server environment bindings instead.
- **Fully static hosting** needs a serverless or edge function on the same origin at `/api/soundcheck`. Copy the handler configuration and return `handle(request)` from its fetch handler. The host needs Web Crypto, Request, Response, fetch and an HTTPS connection to Google. Forward the original Origin and Content-Type headers. Exclude the endpoint from cache, redirects and trailing-slash rewrites.
- Apply request rate limits at your host. The origin check and allowlist help constrain incoming requests. Browser submissions are inherently reproducible. Use a server-confirmed outcome for business-critical conversions.

## 3. Enable on the shared layout

```astro
---
import Soundcheck from '@red-ear/soundcheck-astro/Soundcheck.astro';
---
<head>
  <Soundcheck measurementId={import.meta.env.PUBLIC_GA4_ID} sheets />
</head>
```

For GTM use `<Soundcheck mode="gtm" sheets />`. For Sheets without GA4 use `<Soundcheck mode="local" sheets />`. Use the same configuration on any confirmation page. Connect the site's permission callback with [setConsent](../README.md#2-connect-consent). The visitor must grant permission before recording. Turning off Sheets stops future deliveries. For a new destination or a clean reporting period use fresh IDs. There is no historical backfill.

```astro
<ABTest id="quote-button-v1">
  <a slot="a" href="/contact/" data-sc-goal>Contact us</a>
  <a slot="b" href="/contact/" data-sc-goal>Get a quote</a>
</ABTest>
```

## What reaches the Sheet

- **Soundcheck log** stores site origin, experiment ID, variant, goal type, UTC exposure time and optional UTC conversion time. A hidden technical column holds a keyed digest of a random receipt scoped to one experiment assignment. Keep the tab names, column order, row keys and headers intact. This receipt prevents duplicates. No form fields, page paths, query strings, IP addresses, email addresses or GA client identifiers are included in the rows. Treat the log as pseudonymous, keep identifiers free of personal data, and define retention for the client.
- **Soundcheck results** summarizes each site, experiment and goal. The writer recalculates the affected row as records arrive. A rate is conversions divided by exposures. B lift is B's rate divided by A's rate, minus one. A blank rate means no views. Lift stays blank until both variants have views and A has at least one conversion. Negative lift means B is converting at a lower rate. No winner is declared.
- Each new exposure is sent immediately. A later conversion sends the complete state with the same receipt. The writer uses a lock to handle retries, concurrent arrivals and a conversion reaching Google first. A previous conversion is never cleared by an older exposure. The browser retains pending state with the assignment, retries temporary errors up to three times per delivery and resumes on eligible page loads or reconnects until expiry. Revocation clears local assignments and cancels retries. Existing Sheet records remain. A closed browser, ad blocker or expired assignment can leave a result undelivered.
- Use this for modest traffic. Apps Script has quotas, serializes writes and reads the log to refresh the relevant summary. Monitor write latency as the log grows. For higher traffic use a durable server queue and batch reporting. The browser never waits on Sheets before rendering content or following a link.

## Staging checklist

Grant consent in a fresh browser. Look for POST `/api/soundcheck` with status 204 and one new row. Complete the goal, verify the same row gets a conversion time, then refresh and repeat the action to check that counts stay unchanged. Verify both denial and preview exclusion. Check the real GA4 stream separately if enabled.

A `ree:sheets` window event reports `experiment_id` and status `saved`, `retrying` or `pending`. A 400 indicates invalid input or an unlisted experiment. A 403 points to the origin. A 502 suggests a deployment, secret, permissions, lock or sheet layout issue. A 503 indicates a network failure or timeout. Never log secrets or complete request bodies.

[Astro endpoints](https://docs.astro.build/en/guides/endpoints/) · [Apps Script web apps](https://developers.google.com/apps-script/guides/web) · [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas)
