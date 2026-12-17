<?php
/**
 * Plugin Name: Red Ear Soundcheck
 * Description: Run two-variant page, copy, button and form tests. Compare results in WordPress and send events to GA4.
 * Version: 1.3.2
 * Requires at least: 6.3
 * Requires PHP: 7.4
 * Author: Red Ear Media
 * License: GPL-2.0-or-later
 * Text Domain: redear-experiments
 * Update URI: https://github.com/adamhfx/red-ear-soundcheck
 */

namespace RedEar\Experiments;

defined('ABSPATH') || exit;

const VERSION = '1.3.2';
const SLUG = 'redear-experiments';
const API = 'redear/v1';
const PLUGIN_FILE = __FILE__;
const CONFIG = 'ree_config';
const TESTS = 'ree_tests';

require __DIR__ . '/includes/storage.php';
require __DIR__ . '/includes/palette.php';
require __DIR__ . '/includes/api.php';
require __DIR__ . '/includes/updates.php';

register_activation_hook(__FILE__, __NAMESPACE__ . '\activate');

function activate($network) {
    if ($network && is_multisite()) {
        wp_die('Activate Red Ear Soundcheck on each site separately so its analytics settings and results stay separate.');
    }
    install_table();
    if (!get_option(CONFIG) && !wp_doing_ajax() && !isset($_REQUEST['activate-multi']) && !(defined('WP_CLI') && WP_CLI)) {
        set_transient('ree_start_' . get_current_user_id(), 1, MINUTE_IN_SECONDS);
    }
}

function dashboard_url() {
    return admin_url('admin.php?page=' . SLUG);
}

add_action('admin_init', function () {
    if (wp_doing_ajax() || !current_user_can('manage_options') || is_network_admin()) {
        return;
    }
    $key = 'ree_start_' . get_current_user_id();
    if (get_transient($key)) {
        delete_transient($key);
        if (!isset($_GET['activate-multi']) && !get_option(CONFIG) && ($GLOBALS['pagenow'] ?? '') === 'plugins.php') {
            wp_safe_redirect(dashboard_url());
            exit;
        }
    }
    if (function_exists('wp_add_privacy_policy_content')) {
        wp_add_privacy_policy_content('Red Ear Soundcheck', '<p>When you agree to website experiments, we use browser storage to keep your page version consistent for up to 30 days. We record a pseudonymous identifier per test, the version shown and whether the selected goal was reached. Individual records are removed when we finish or delete a test. If Google Analytics is enabled, we also send the experiment ID, variant and goal type to Google Analytics. The experiment plugin does not send form field values.</p>');
    }
});

add_filter('plugin_action_links_' . plugin_basename(__FILE__), function ($links) {
    array_unshift($links, '<a href="' . esc_url(dashboard_url()) . '">Soundcheck</a>');
    return $links;
});

add_action('admin_menu', function () {
    $render = function () {
        echo '<div class="wrap" id="ree-app"><h1>Red Ear Soundcheck</h1><p role="status">Opening your workspace…</p></div>';
    };
    $screen = add_menu_page('Red Ear Soundcheck', 'Soundcheck', 'manage_options', SLUG, $render, 'dashicons-chart-area', 58);
    add_submenu_page(SLUG, 'Red Ear Soundcheck', 'Tests', 'manage_options', SLUG);
    $box = add_submenu_page(SLUG, 'Soundcheck consent box', 'Consent Box', 'manage_options', SLUG . '-consent', $render);
    $settings = add_submenu_page(SLUG, 'Soundcheck settings', 'Settings', 'manage_options', SLUG . '-settings', $render);
    add_action('admin_enqueue_scripts', function ($hook) use ($screen, $box, $settings) {
        if (in_array($hook, [$screen, $box, $settings], true)) {
            asset('variant');
            asset('prompt');
            asset('admin', ['ree-variant', 'ree-prompt']);
            wp_enqueue_style('ree-admin', plugins_url('assets/admin.css', PLUGIN_FILE), [], VERSION);
            wp_enqueue_style('ree-prompt', plugins_url('assets/prompt.css', PLUGIN_FILE), ['ree-admin'], VERSION);
            $boot = [
                'boxPage' => $hook === $box,
                'settingsPage' => $hook === $settings,
                'dashboard' => dashboard_url(),
                'boxUrl' => dashboard_url() . '-consent',
                'settingsUrl' => dashboard_url() . '-settings',
                'privacy' => get_privacy_policy_url(),
                'palette' => consent_palette(),
                'api' => rest_url(API . '/'),
                'nonce' => wp_create_nonce('wp_rest'),
                'home' => home_url('/'),
                'site' => html_entity_decode(get_bloginfo('name'), ENT_QUOTES, 'UTF-8'),
                'consentAPI' => function_exists('wp_has_consent'),
                'newPage' => admin_url('post-new.php?post_type=page'),
                'logo' => plugins_url('assets/soundcheck.png', PLUGIN_FILE) . '?ver=' . VERSION,
                'version' => VERSION,
            ];
            inject('admin', $boot);
        }
    });
});

function asset($name, $deps = []) {
    wp_enqueue_script("ree-$name", plugins_url("assets/$name.js", PLUGIN_FILE), $deps, VERSION, $name === 'admin');
}

function inject($name, $data) {
    wp_add_inline_script("ree-$name", 'window.reeConfig=' . wp_json_encode($data, JSON_HEX_TAG | JSON_HEX_QUOT | JSON_HEX_AMP | JSON_HEX_APOS) . ';', 'before');
}

add_filter('wp_consent_api_registered_' . plugin_basename(__FILE__), '__return_true');

add_action('wp_enqueue_scripts', function () {
    if (is_user_logged_in() || is_preview() || is_customize_preview() || is_feed() || is_404() || post_password_required()) {
        return;
    }
    $settings = get_option(CONFIG);
    if (!$settings || $settings['origin'] !== home_url('/')) {
        return; // A clone must confirm its analytics destination.
    }
    $live = [];
    $current = (is_singular() || is_home()) ? (string)get_queried_object_id() : '';
    foreach (get_option(TESTS, []) as $t) {
        if ($t['status'] !== 'running') {
            continue;
        }
        $ids = array_filter([$t['page'], $t['alternate'] ?? '', $t['thanks'] ?? '']);
        if (!in_array($current, $ids, true) && !(is_front_page() && in_array('home', $ids, true))) {
            continue;
        }
        $test = public_test($t);
        if ($test) {
            $live[] = $test;
        }
    }
    if (!$live) {
        return;
    }
    asset('variant');
    $dependencies = ['ree-variant'];
    if ($settings['consent'] === 'prompt') {
        if (($settings['box']['theme'] ?? '') === 'auto') {
            // Resolve the current palette at render time, without changing saved preferences.
            $settings['box']['colors'] = consent_palette()['colors'];
        }
        asset('prompt');
        $dependencies[] = 'ree-prompt';
        wp_enqueue_style('ree-prompt', plugins_url('assets/prompt.css', PLUGIN_FILE), [], VERSION);
    } else {
        unset($settings['box']);
    }
    asset('visitor', $dependencies);
    inject('visitor', [
        'tests' => $live, 'settings' => $settings, 'endpoint' => rest_url(API . '/record'),
        'store' => 'ree:' . get_current_blog_id() . ':' . substr(md5(home_url('/')), 0, 8) . ':'
    ]);
}, 1);

// Keep B out of the normal layout even before launch and after a pause.
add_shortcode('ree_alternative', function ($atts, $content = '') {
    $id = sanitize_html_class(shortcode_atts(['id' => 'form-b'], $atts)['id']);
    return '<div id="' . esc_attr($id) . '" data-ree-alt hidden>' . do_shortcode($content) . '</div>';
});
