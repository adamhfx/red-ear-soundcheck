# Red Ear Soundcheck for Astro

Run a 50/50 experiment in a static or server-rendered Astro page. The browser chooses the content. The same markup can pass through a CDN. No WordPress installation or UI framework is required. Optional [Google Sheets reporting](sheets/README.md) uses a small server route or serverless function.

## Try the demo

In the source project run `npm ci` and `npm run dev` with Node 24.13 or newer in the Node 24 line. Open the address printed by Astro. The demo uses an isolated local Google tag substitute. Its event panel shows the arguments passed to the tag. No Google account is needed. **New visitor** resets just the current demo. **Preview A** and **Preview B** leave the real assignment alone.

For a local simulation of both GA4 and Google Sheets, run `npm run demo:sheets` in the source project and open http://127.0.0.1:4341/. The Google Sheets preview shows the current experiment and the last ten assignments. Stop the server to discard the simulated sheet. Choose **New visitor** to make another assignment.

## Add it to a site

Copy the supplied package to the site root and run

```sh
npm install ./red-ear-soundcheck-astro-1.1.0.tgz
```

Commit the tarball with the lockfile when another machine builds the site. Alternatively copy `src/soundcheck/` into the client project and change the imports below to relative paths. Keep `server.ts` exclusively in the server route. The package has no runtime npm dependencies beyond Astro.

### 1. Configure the shared layout

Place one Soundcheck component in the document head, including on confirmation pages. The client site in this example already has a Google tag. Put its public web stream ID in `PUBLIC_GA4_ID`. If the existing Google tag has a single default destination, the ID can be omitted.

```astro
---
import Soundcheck from '@red-ear/soundcheck-astro/Soundcheck.astro';
---
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <Soundcheck measurementId={import.meta.env.PUBLIC_GA4_ID} />
  </head>
  <body><slot /></body>
</html>
```

| Site configuration | Layout component |
| --- | --- |
| Existing Google tag | `<Soundcheck measurementId="G-ABC1234567" />` |
| Google Tag Manager | `<Soundcheck mode="gtm" />` |
| No Google tag installed | `<Soundcheck measurementId="G-ABC1234567" loadTag />` |
| Local testing without Google | `<Soundcheck mode="local" consent="granted" previews />` |

Use one route. The default sends events to the existing tag or queues them in the standard data layer for that tag. Optional loading waits for permission and a recordable event, and configures the provided stream with automatic page views disabled. This component does not configure other scripts or a site's general analytics.

### 2. Connect consent

By default, configured tests show A without a new assignment or analytics until the site's consent manager grants permission. Run the following in the browser on initial consent resolution and subsequent changes. Pass the actual stored choice on every visit.

```ts
import { setConsent } from '@red-ear/soundcheck-astro/client';

function onAnalyticsChoice(allowed: boolean) {
  setConsent(allowed);
}
```

Connect that callback to the site's banner. You can also set `window.reeAnalyticsConsent` to a boolean before load and dispatch `new CustomEvent('ree:consent', { detail: allowed })` on window when it changes. Synchronize consent across tabs in your banner. This hook governs Soundcheck only. Keep the site's Google consent configuration in place.

Revocation clears stored Soundcheck assignments on this origin and stops reporting. Already displayed content stays in place. Late consent leaves an in-progress form alone. Use `consent="granted"` only if permission is already established for that visitor, or for a local demo. A standalone ABTest without the layout component makes an untracked, in-memory 50/50 choice for that document only.

### 3. Wrap the content

```astro
---
import ABTest from '@red-ear/soundcheck-astro/ABTest.astro';
---
<ABTest id="home-quote-v1">
  <a slot="a" href="/quote/" data-sc-goal>Get a quote</a>
  <a slot="b" href="/quote/" data-sc-goal>Get my free estimate</a>
</ABTest>
```

Use one distinct ID per experiment. Begin with a letter, then use letters, numbers, underscores or hyphens, up to 64 characters. Start a new ID if the content, goal, audience or reporting destination changes. Keep these labels free of customer data.

**Whole sections and forms** can use Astro components or multiple elements in a Fragment. Set an optional media query to limit enrollment. The original version appears on ineligible screens. The query is checked on entry, so rotating a device does not immediately replace the active form.

```astro
<ABTest id="mobile-lead-v1" goal="custom" media="(max-width: 767px)">
  <Fragment slot="a">
    <h2>Request an estimate</h2>
    <OriginalForm />
  </Fragment>
  <ShortForm slot="b" />
</ABTest>
```

Import OriginalForm and ShortForm from the site. Use `goal="custom"` and call `convert('mobile-lead-v1')` from the confirmed success callback or a same-origin confirmation page. Only call this for the matching form. Ensure the stored consent decision has been applied first.

```ts
import { convert } from '@red-ear/soundcheck-astro/client';

function onBookingConfirmed() {
  convert('mobile-lead-v1');
}
```

| Goal | How to count it |
| --- | --- |
| `click` (default) | Add `data-sc-goal` to a link or button in both slots. For a headline test put `data-sc-goal="home-quote-v1"` on the shared CTA outside the test. |
| `submit` | Counts a native submit event inside the selected form. The server may still reject it. |
| `custom` | Use `convert(id)` after confirmed success. A previous exposure is required. |

For QA enable `previews` in the layout and open `?sc_preview=home-quote-v1:B` or `:A`. For a fixed preview pass `preview="B"` directly to ABTest. The previewed experiment does not record events on that page. Keep QA on staging when testing flows that navigate elsewhere.

## Google Sheets

After [setting up the writer and same-origin endpoint](sheets/README.md), add `sheets` to the existing layout tag. For example, use `<Soundcheck mode="gtm" sheets />` alongside GTM, or `<Soundcheck mode="local" sheets />` for Sheets alone. This is off by default. No ABTest markup changes are needed. For a clean reporting window, start with a new experiment ID.

## Google Analytics 4

The two events match the WordPress plugin. Soundcheck records the first exposure when the selected element comes into view, then at most one goal per assignment. The component sends only the following experiment parameters. Google tags can independently collect standard page and device data. No form values or random browser identifiers are added by Soundcheck.

| Parameter | Example |
| --- | --- |
| `experiment_id` | `home-quote-v1` |
| `experiment_variant` | `A` or `B` |
| `experiment_goal` | `click`, `submit` or `custom` |

1. For GTM, create three Data Layer Variables named like the table above. Trigger a Google Analytics event tag on the custom event regex `^(ree_exposure|ree_conversion)$`. Use the built-in Event variable for the event name and map the three parameters. Preview and publish the container after verification.
2. In GA4 Admin, open **Custom definitions**. Create an event-scoped custom dimension for each parameter before collecting the experiment.
3. Test the real stream with Tag Assistant and DebugView. Grant permission, visit the test page in a fresh browser and complete the goal. Look for one `ree_exposure` followed by one `ree_conversion` with matching parameter values. Preview URLs intentionally send neither event.
4. In Explore, filter to one experiment ID and these two events. Use the variant as rows, event name as columns and event count as values. Divide conversions by exposures separately for A and B. Use a consistent attribution window. A date range can contain conversions from earlier exposures. This is a descriptive comparison and does not declare a winner.

## Behaviour and limits

- Each browser draws independently from an even distribution and keeps its assignment for 30 days in local storage for that origin. Counts can differ at small sample sizes. A new profile, cleared storage or expiry permits a new assignment. If storage is blocked, configured tests show A without reporting.
- Both versions are present in the HTML source as inert templates. Only the selected version is mounted. JavaScript-disabled browsers get A through a noscript fallback. Reserve space for large heroes while the client module loads. Do not put secrets, access checks or private prices in a variant.
- Use normal flow content, including headings, buttons, forms, layout components and fragments. Place the wrapper outside strict table and select structures. Use independent tests alongside one another. Avoid nesting tests. Both slots are built by Astro. Keep build-time work free of side effects. Astro can hoist scripts from either slot, so scope interactive code to the mounted element using custom elements or delegated listeners.
- Browser events are best effort. A blocker, network error or simultaneous tabs can affect counts. Local mode emits `ree:record` on window for diagnostics. Only sites that explicitly enable Sheets send snapshots to their own endpoint. The WordPress dashboard and GA4 property settings are independent.
- Run `npm run check`, `npm test` and `npm pack` in the source folder. The demo and tests stay outside the installable package. Verified with Astro 7.5.2.

[Astro slots](https://docs.astro.build/en/basics/astro-components/#named-slots) · [Google tag routing](https://developers.google.com/tag-platform/gtagjs/routing) · [Data layer](https://developers.google.com/tag-platform/tag-manager/datalayer) · [GA4 dimensions](https://support.google.com/analytics/answer/14239696)

GPL-2.0-or-later. Red Ear Media.
