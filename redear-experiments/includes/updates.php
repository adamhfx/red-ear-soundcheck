<?php
namespace RedEar\Experiments;

defined('ABSPATH') || exit;

const REPOSITORY = 'https://github.com/adamhfx/red-ear-soundcheck';
const RELEASES_API = 'https://api.github.com/repos/adamhfx/red-ear-soundcheck/releases';
const RELEASE_FILE = 'red-ear-soundcheck.zip';

function release_headers($download = false) {
    $headers = [
        'Accept' => $download ? 'application/octet-stream' : 'application/vnd.github+json',
        'User-Agent' => 'Red-Ear-Soundcheck/' . VERSION,
    ];
    $token = defined('RED_EAR_SOUNDCHECK_TOKEN') ? RED_EAR_SOUNDCHECK_TOKEN : getenv('RED_EAR_SOUNDCHECK_TOKEN');
    if (is_string($token) && trim($token) !== '') {
        $headers['Authorization'] = 'Bearer ' . trim($token);
    }
    return $headers;
}

function release_error($reason = '') {
    return new \WP_Error('soundcheck_release', $reason ?: 'Soundcheck could not verify the GitHub release. Try again later.');
}

// Offer only versioned, published releases with a purpose-built ZIP and GitHub's digest.
function release_info() {
    $response = wp_safe_remote_get(RELEASES_API . '/latest', [
        'timeout' => 8, 'redirection' => 0, 'headers' => release_headers(), 'limit_response_size' => 524288,
    ]);
    if (is_wp_error($response)) {
        return release_error('Could not reach GitHub. Check outbound HTTPS access to api.github.com.');
    }
    $status = wp_remote_retrieve_response_code($response);
    if ($status !== 200) {
        return release_error(in_array($status, [401, 403, 404], true)
            ? 'Release unavailable. Check for a published release, GitHub rate limits and read access to the repository.'
            : 'GitHub did not return a release. Try again later.');
    }
    $info = json_decode(wp_remote_retrieve_body($response), true);
    if (!is_array($info) || ($info['draft'] ?? true) || ($info['prerelease'] ?? true)
        || !preg_match('/^v(\d+\.\d+\.\d+)$/D', $info['tag_name'] ?? '', $matches)) {
        return release_error();
    }
    $version = $matches[1];
    foreach (($info['assets'] ?? []) as $asset) {
        if (($asset['name'] ?? '') !== RELEASE_FILE || ($asset['state'] ?? '') !== 'uploaded') {
            continue;
        }
        if (!is_int($asset['id'] ?? null) || $asset['id'] < 1
            || !preg_match('/^sha256:([0-9a-f]{64})$/D', $asset['digest'] ?? '', $digest)) {
            return release_error('The release has no verifiable SHA-256 digest.');
        }
        return [
            'version' => $version, 'slug' => SLUG,
            'url' => REPOSITORY . '/releases/tag/v' . $version,
            'package' => REPOSITORY . '/releases/download/v' . $version . '/' . RELEASE_FILE,
            'asset_id' => $asset['id'], 'sha256' => $digest[1],
            'requires' => '6.3', 'requires_php' => '7.4',
        ];
    }
    return release_error('No installable Soundcheck ZIP was found in the latest release.');
}

function check_github_update($update, $data, $file) {
    if ($file !== plugin_basename(PLUGIN_FILE) || ($data['UpdateURI'] ?? '') !== REPOSITORY) {
        return $update;
    }
    $info = release_info();
    return is_wp_error($info) ? false : $info;
}
add_filter('update_plugins_github.com', __NAMESPACE__ . '\check_github_update', 10, 3);

function download_release($reply, $package, $upgrader, $extra) {
    if ($reply !== false || ($extra['plugin'] ?? '') !== plugin_basename(PLUGIN_FILE)) {
        return $reply;
    }
    // Verify against fresh release metadata before handing any ZIP to WordPress.
    $info = release_info();
    if (is_wp_error($info)) {
        return $info;
    }
    if ($package !== $info['package'] || !version_compare($info['version'], VERSION, '>')) {
        return release_error('The available release changed. Check for updates again.');
    }
    // Never follow an API redirect with the Authorization header attached.
    $r = wp_safe_remote_get(RELEASES_API . '/assets/' . $info['asset_id'], [
        'headers' => release_headers(true), 'timeout' => 30, 'redirection' => 0, 'limit_response_size' => 16777216,
    ]);
    if (is_wp_error($r)) {
        return release_error();
    }
    if (wp_remote_retrieve_response_code($r) === 302) {
        $location = wp_remote_retrieve_header($r, 'location');
        $host = is_string($location) ? wp_parse_url($location, PHP_URL_HOST) : '';
        if (!in_array($host, ['release-assets.githubusercontent.com', 'objects.githubusercontent.com', 'github-releases.githubusercontent.com'], true)
            || wp_parse_url($location, PHP_URL_SCHEME) !== 'https') {
            return release_error();
        }
        $r = wp_safe_remote_get($location, [
            'timeout' => 45, 'redirection' => 0, 'limit_response_size' => 16777216,
            'user-agent' => 'Red-Ear-Soundcheck/' . VERSION,
        ]);
    }
    if (is_wp_error($r) || wp_remote_retrieve_response_code($r) !== 200) {
        return release_error('Could not download the Soundcheck ZIP from GitHub.');
    }
    $bytes = wp_remote_retrieve_body($r);
    if (substr($bytes, 0, 4) !== "PK\x03\x04" || !hash_equals($info['sha256'], hash('sha256', $bytes))) {
        return release_error('The downloaded ZIP failed verification. The installed plugin has been kept.');
    }
    $file = wp_tempnam(RELEASE_FILE);
    if (!$file || file_put_contents($file, $bytes) !== strlen($bytes)) {
        if ($file) {
            wp_delete_file($file);
        }
        return release_error('Could not write the update to the WordPress temporary folder.');
    }
    return $file;
}
add_filter('upgrader_pre_download', __NAMESPACE__ . '\download_release', 10, 4);

add_filter('plugin_action_links_' . plugin_basename(PLUGIN_FILE), function ($links) {
    if (current_user_can('update_plugins')) {
        $url = wp_nonce_url(admin_url('admin-post.php?action=ree_check_update'), 'ree_check_update');
        $links[] = '<a href="' . esc_url($url) . '">Check for updates</a>';
    }
    return $links;
});

add_action('admin_post_ree_check_update', function () {
    if (!current_user_can('update_plugins')) {
        wp_die('You do not have permission to check plugin updates.');
    }
    check_admin_referer('ree_check_update');
    $info = release_info();
    if (is_wp_error($info)) {
        wp_die(esc_html($info->get_error_message()), 'Soundcheck', ['back_link' => true]);
    }
    $key = plugin_basename(PLUGIN_FILE);
    $updates = get_site_transient('update_plugins');
    if (!is_object($updates)) {
        $updates = new \stdClass();
    }
    unset($updates->response[$key], $updates->no_update[$key]);
    $new = version_compare($info['version'], VERSION, '>');
    $group = $new ? 'response' : 'no_update';
    $updates->{$group}[$key] = (object)($info + [
        'id' => REPOSITORY, 'plugin' => $key, 'new_version' => $info['version'],
    ]);
    $updates->checked[$key] = VERSION;
    set_site_transient('update_plugins', $updates);
    wp_safe_redirect(add_query_arg('soundcheck_checked', $new ? 'available' : 'current', network_admin_url('plugins.php')));
    exit;
});

function update_notice() {
    if (!current_user_can('update_plugins') || !isset($_GET['soundcheck_checked']) || $GLOBALS['pagenow'] !== 'plugins.php') {
        return;
    }
    $message = $_GET['soundcheck_checked'] === 'available'
        ? 'A Red Ear Soundcheck update is available below.'
        : 'Red Ear Soundcheck is up to date.';
    echo '<div class="notice notice-success is-dismissible"><p>' . esc_html($message) . '</p></div>';
}
add_action('admin_notices', __NAMESPACE__ . '\update_notice');
add_action('network_admin_notices', __NAMESPACE__ . '\update_notice');
