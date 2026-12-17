# Red Ear Soundcheck

<img src="docs/soundcheck-header.svg" width="324" alt="Red Ear Soundcheck">

A WordPress A/B testing plugin for Red Ear Media. Each installation has separate settings, tests and results. The ZIP includes the PHP, JavaScript and CSS source. There is no build step or hosted account.

## New in 1.3.2

The Soundcheck header now lists **Tests**, **Consent Box** and **Settings** in the same order as the WordPress sidebar.

Open **Soundcheck → Settings** to review analytics, choose a consent provider or change the mobile breakpoint. Select **Save settings** on the review step to apply changes, or **Cancel** on the first step to return to Tests without saving.

## Consent box colours

Open **Soundcheck → Consent Box → Edit colours** to use your WordPress palette or pick exact brand colours. The [colour guide](#match-a-clients-brand) explains the options. Sites upgrading from an earlier version keep their existing appearance.

## Consent box settings

Use **Soundcheck → Consent Box** to customize the built-in prompt and preview both visitor choices. The wizard and settings use the lighter Soundcheck logo. Updating preserves existing experiments, reporting settings and consent decisions.

## Installing or upgrading from 1.0.x

Use the **red-ear-soundcheck.zip** asset on the [latest release](https://github.com/adamhfx/red-ear-soundcheck/releases/latest). The two source archives on GitHub contain development files. Version 1.1.0 introduces GitHub updates. Older installations need one manual upload.

Upload the new ZIP in WordPress and choose **Replace current with uploaded**. The plugin retains the original folder, settings, tests and GA4 event names. Do not delete the installed plugin first, as deletion removes its local data. Open **Soundcheck** in the WordPress sidebar after updating.

## WordPress updates

An active copy checks the latest stable GitHub release during WordPress update checks. For a private repository, grant a fine-grained GitHub token **Contents → Read-only** for **adamhfx/red-ear-soundcheck** only. Configure it separately on each host in the server environment as `RED_EAR_SOUNDCHECK_TOKEN` or define that constant in wp-config.php before WordPress loads. Keep the token outside the plugin, ZIP and repository. A public repository needs no token. Use a separate revocable token per site where practical.

In **Plugins → Installed Plugins**, click **Check for updates** under Red Ear Soundcheck. When a newer release appears select **Update now**, or opt in to WordPress auto-updates for this plugin. Updates require HTTPS access to api.github.com and GitHub release storage. The updater verifies the release asset against GitHub's SHA-256 digest and skips drafts and prereleases. No token is sent to the download host. The release request sends the plugin version to GitHub.

## Publishing a release

1. Change both the Version header and VERSION constant in `redear-experiments/redear-experiments.php` to a higher three-part version.
2. Push that change to `main`. The Soundcheck release workflow checks syntax and tests, packages only plugin files and the guide, and creates the corresponding GitHub release. Existing releases are never overwritten. A manual workflow run on main can retry a failed build.
3. Confirm the ZIP is attached, then check for updates on staging. Publishing leaves each site's update preferences in place.

To build locally run `php tools/test-updates.php`, `php tools/test-consent.php` and `python tools/package.py` from the repository root. The ZIP appears in `dist`. For the optional browser logic tests, make jsdom 28 available to Node 24 and run `node --test tools/test-prompt.cjs`.

## First installation

1. Start on staging. Use WordPress 6.3 or later, PHP 7.4 or later, a modern browser and a theme that calls `wp_head()`. The REST API must be accessible. Activate separately on each site in a multisite network.
2. Go to **Plugins > Add New Plugin > Upload Plugin**, choose the ZIP, install and activate. If WordPress skips the redirect during a bulk or command-line installation, open **Soundcheck**. Administrators with `manage_options` can manage tests.
3. On staging, choose **WordPress only** to keep experiment events out of the client's analytics. Existing plugins and theme tags still follow their own settings.
4. Select a consent method and confirm the site's mobile breakpoint. The default is 767 CSS pixels. Review and save to open the builder.
5. For an easy first test, choose **Call to action**, name it, choose the original page and use **Pick on page**. Enter a new label. The builder copies the button selector to the click goal. Keep the 50/50 split and save the draft.
6. Check both previews, including mobile, and review **Public page check**. Start only when the page, goal and consent behaviour are correct. Purge the affected page, host and CDN caches after starting, pausing or changing settings. Recheck the public pages.
7. Use a signed-out, ordinary browser window. Grant permission, inspect the version, complete the goal, then refresh results in WordPress. A new clean browser profile gives a new random assignment. Reloading keeps the same version. To discard QA counts, pause the test and duplicate it into a fresh draft.
8. On production, confirm the analytics route and test the consent integration again. A site URL change suspends delivery until settings are confirmed. Copied running tests become paused. Duplicate them to start with clean results.

## Analytics setup

The homepage scan searches public HTML for GA4 and GTM IDs. Review suggestions, especially on sites with several tags or a consent manager. Use the **G-** measurement ID from Google Analytics → Admin → Data streams → the client's web stream. A GTM container ID and a numeric property ID serve different purposes.

| Route | What to configure |
| --- | --- |
| Existing Google tag | Confirm the site's existing tag sends to the selected web stream. The plugin uses `gtag` or the standard dataLayer queue and targets this stream with `send_to`. |
| Google Tag Manager | The plugin pushes named events into `window.dataLayer`. In the site's GTM container, enable the built-in Event variable. Create three Data Layer Variables with the parameter names below. Create a GA4 Event tag for the client's stream, use `{{Event}}` for the name, and map each parameter to its variable. Attach a separate Custom Event trigger for each of the two event names below. Preview and publish. |
| Load a Google tag | Only for sites without a Google tag. Loads Google's library when a permitted experiment event fires and sets `send_page_view` to false. Review enhanced measurement and other settings in that property. This does not install site-wide pageview tracking. |
| WordPress only | Uses the local report and sends no experiment events to Google. |

The two events are **ree_exposure** for the first eligible rendering and **ree_conversion** for the first goal completion in an assignment. Parameters are **experiment_id** (shown in Delivery), **experiment_variant** (A or B) and **experiment_goal** (the goal type). The plugin does not send its browser token, experiment name or form field contents as GA4 parameters. Google's own tags may collect page URLs and other context. Keep sensitive information out of page URLs.

Check the events in GA4 Realtime or use Tag Assistant with DebugView. Register those parameter names as event-scoped custom dimensions for analysis in GA4 Explorations. The plugin sends events in one direction. It does not use OAuth, read Analytics reports, install a GTM container or create custom definitions. Local counts are independent. Ad blockers, network conditions, permission changes and GA4 processing can cause differences. Do not sum the two systems.

## Consent

Choose one method. A visitor without permission sees the original. Do not layer the built-in prompt on top of a client's existing banner.

- **Ask on test pages** presents an opt-in prompt and a small Test preferences button to change the choice. The default choice duration is 180 days. It controls this plugin only. It cannot block tags installed elsewhere or manage other services.
- **WP Consent API** requires a compatible opt-in banner, the API, a defined opt-in consent type and an affirmative `statistics` permission. Verify both accept and decline on the actual site.
- **Custom consent signal** works with an existing consent manager. Set the following variable in the page head using the saved statistics choice, then dispatch the event on each change. Provide an actual boolean. Default to false while unknown.

```js
window.reeAnalyticsConsent = false;

function syncExperimentConsent(allowed) {
  window.reeAnalyticsConsent = allowed === true;
  window.dispatchEvent(new CustomEvent('ree:consent', {
    detail: window.reeAnalyticsConsent
  }));
}
```

Call that function from the banner's initial consent callback and change callback. A withdrawal stops further experiment recording. The displayed content may remain until navigation to avoid interrupting work. Refresh after changing the decision to test a new assignment. Review the site's consent copy, analytics storage and privacy notice before rollout. WordPress's privacy guide contains starter wording.

### Customize the consent box

1. In the setup wizard choose **Consent & devices → Ask on test pages → Customize consent box**. Return to setup and complete the final save. On an existing site go directly to **Soundcheck → Consent Box** in the WordPress sidebar.
2. Add an optional heading, edit the message and label the decline, allow and reopen buttons. A blank message uses the default explanation for the current reporting mode. If you write your own, describe browser storage and measurement, including any use of Google Analytics.
3. Add a privacy policy link if desired. Choose a bottom position, colour scheme and how long to remember a new choice (1–180 days). Existing choices keep their original expiry. Test assignments still last up to 30 days.
4. Try the buttons in **Live preview**. Preview actions never enroll visitors. **Restore defaults** changes the draft. Select **Save consent box** to apply the settings, clear page and CDN caches, then check a running test while signed out in a fresh browser.

Saving the box does not switch consent sources. When the site already uses WP Consent API or a custom consent signal, that integration remains in control and Soundcheck keeps its own prompt hidden.

### Match a client's brand

Choose **Colour scheme** on the consent box page or in the setup wizard under **Customize consent box**.

| Scheme | How it works |
| --- | --- |
| Follow theme | Uses the site’s page and button colours from Global Styles, with named palette colours and defaults as fallbacks. It checks text contrast and uses black or white if needed. Both decisions get equal styling. |
| Custom | Choose the background and text for the box, Decline, Allow and the reopen button separately. Use a picker, type a six-digit hex value or select a theme swatch with the arrow next to the field. |
| Light, Dark or Sage | Keeps the original Soundcheck preset, independent of WordPress theme changes. |

**Follow theme** is the starting point on new installations with an available theme or editor palette. It resolves colours when the page is generated. Clear page and CDN caches after updating the site’s palette. Solid hex and RGB colours are supported. Gradients, translucent colours and unresolved CSS expressions fall back to solid colours.

Select **Customize these colours** to start with the current theme values. **Custom** saves a fixed copy. Use **Copy theme colours** to refresh that draft. **Improve text contrast** changes only low-contrast text to black or white. Review the live preview and keep both choices easy to read. Save the consent box or complete the wizard to publish your changes.

## What to test

| Type | Setup and limits |
| --- | --- |
| Full page | Publish A and B on the same site. Choose the desired template in the WordPress editor for each page. Send campaigns to A. B uses a browser redirect to its own URL. The redirect retains UTM parameters, common ad click IDs and the fragment. Other request parameters are dropped. Direct B visits from unassigned browsers do not enrol. Keep B out of menus and review indexing. |
| Wording | Select one element with a single non-empty text fragment. Only its visible text node changes. Avoid dynamic IDs and deeply nested formatting. |
| Call to action | Select a unique link, button or submit input. Change the label, link on an anchor, or hex colours. Blank settings retain the existing values. Check hover, focus, contrast and accessible labels in both versions. |
| Form layout | Put both versions on the page. Wrap A in a stable container and B in a separate wrapper with a hidden attribute. Use distinct form IDs. The builder defaults to mobile only. No field data is copied. |

For example, target `#quote-a` and `#quote-b` on a page where the two placeholders below are replaced with the actual rendered form blocks.

```html
<div id="quote-a">Original form</div>
<div id="quote-b" hidden>Shorter form</div>
```

For shortcode-based forms, the plugin can wrap B using `[ree_alternative id="quote-b"][your_form_shortcode][/ree_alternative]`. Use a native hidden wrapper if possible. Remove plugin-specific shortcodes before deactivating the plugin. Confirm both forms work when one is initially hidden. Some embeds require their own initialization or a separate page. Cross-origin iframe content cannot be edited by the picker.

## Choose one primary goal

- **Element click** counts clicks on elements matching the selector, including clicks on child icons. For different buttons on two pages, use a common class or a comma-separated CSS selector.
- **Confirmation page** counts an arrival after an exposure within the assignment period. Use a dedicated thank-you page. Opening that page manually after exposure can also count.
- **Gravity Forms** listens for the jQuery `gform_confirmation_loaded` AJAX confirmation. **Contact Form 7** listens for `wpcf7mailsent`. Use **Find form IDs** and include both versions. Confirm on staging with the actual plugin version. For redirect confirmations, use the destination goal.
- **Form submission attempt** listens to the browser submit event. A server-side error can follow. For a form layout test it counts attempts inside the active wrapper.
- **Custom success event** listens on the tested page. From a successful AJAX callback, use `window.dispatchEvent(new Event('lead_confirmed'))` and enter `lead_confirmed`. Never include personal information.

## Reading results

A visitor is one random browser assignment per test, valid for 30 days. It is not a cross-device person count. Storage clearing, private browsing and expiry can create new assignments. The split is random and will vary in small samples. Logged-in users, embedded previews and common automated browser sessions are excluded. No experiment runs when browser storage is unavailable.

The rate divides converted assignments by exposed assignments. Relative lift compares B with A and is undefined when A has no conversions. The approximate 95% interval for the rate difference uses independent Wilson score intervals combined by the Newcombe method. It is descriptive at a fixed endpoint. Choose a sample size, minimum useful effect and end date before starting. Check for tracking problems or unusual imbalances. Avoid selecting a winner just because a running result briefly looks promising.

**Pause** stops new counts and allows a later resume. **Duplicate** creates an editable draft with a new ID. **Finish** permanently retains aggregate counts and removes individual rows. To deploy a winning change, edit the source page or template, retire any unused version and clear caches. Finishing never edits the site content for you.

## Operations and troubleshooting

- Public checks fetch signed-out HTML without running scripts. JavaScript-rendered elements can be absent from the check. Previews use the signed-in theme in a same-origin frame. Frame policies, page builders and security plugins can affect previews. Verify the real page signed out.
- Delivery uses JavaScript on the tested pages and their conversion destination. Cached HTML is shared across arms. Permission arriving late can briefly show A before B. After a visitor begins typing before permission, form swaps and split-page redirects wait for a later visit. Delay or optimization tools must preserve the order of `reeConfig`, `variant.js` and `visitor.js`.
- The plugin uses WordPress REST routes under `redear/v1`. Admin routes require `manage_options` and WordPress authentication. The public recording route accepts JSON POSTs. Keep it out of caches. Use normal traffic filtering and rate limits for busy sites. As with client-side analytics, events can be simulated. Do not use these counts for payments or identity verification.
- Site integrations can listen to `ree_configuration_changed` with the action and test ID to purge caches. The plugin does not purge hosting or CDN caches by itself. The public check is a diagnostic, not proof of every cached response.
- Per-site options store settings and test definitions. The results table stores a keyed hash of the per-test random token, the test ID, the arm and a conversion flag. The plugin does not store raw IPs or form answers in this table. Server access logs and third-party tools have their own retention. Finish stale tests to remove individual rows. Browser keys use the `ree:` prefix. Expired assignments are discarded on subsequent permitted visits.
- Deactivation keeps results. Deleting the plugin in WordPress removes settings, tests and local results, including across a multisite network. Export CSV first. Google data and existing browser storage are separate. Purge cached pages after removal.

### Integration references

[Google Analytics event parameters](https://developers.google.com/analytics/devguides/collection/ga4/event-parameters) · [Google tag API](https://developers.google.com/tag-platform/gtagjs/reference) · [GTM data layer](https://developers.google.com/tag-platform/tag-manager/datalayer) · [WP Consent API](https://wordpress.org/plugins/wp-consent-api/) · [Gravity Forms AJAX confirmation](https://docs.gravityforms.com/gform_confirmation_loaded/) · [Contact Form 7 events](https://contactform7.com/dom-events/)

Licensed under [GPL-2.0-or-later](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html).
