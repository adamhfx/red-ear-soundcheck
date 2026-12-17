<?php
namespace RedEar\Experiments;
defined('ABSPATH') || exit;

function results_table() {
    global $wpdb;
    return $wpdb->prefix . 'ree_results';
}

function install_table() {
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    $table = results_table();
    dbDelta("CREATE TABLE $table (
        test_id varchar(16) NOT NULL,
        visitor char(64) NOT NULL,
        variant char(1) NOT NULL,
        converted tinyint(1) unsigned NOT NULL DEFAULT 0,
        PRIMARY KEY  (test_id,visitor),
        KEY report (test_id,variant,converted)
    ) " . $wpdb->get_charset_collate() . ';');
    if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($table))) !== $table) {
        wp_die('Red Ear Soundcheck could not create its results table. Check the database permissions.');
    }
}

function summary($id) {
    global $wpdb;
    $table = results_table();
    $counts = ['A' => [0, 0], 'B' => [0, 0]];
    $rows = $wpdb->get_results($wpdb->prepare(
        "SELECT variant, COUNT(*) AS visitors, SUM(converted) AS goals FROM $table WHERE test_id = %s GROUP BY variant", $id
    ));
    if ($wpdb->last_error) {
        throw new \RuntimeException('Could not read the results table. Check database access.');
    }
    foreach ($rows as $row) {
        $counts[$row->variant] = [(int)$row->visitors, (int)$row->goals];
    }
    return $counts;
}

function clear_results($id) {
    global $wpdb;
    if (false === $wpdb->delete(results_table(), ['test_id' => $id], ['%s'])) {
        throw new \RuntimeException('Unable to clear individual results. Check database access.');
    }
}

function key_for($id) {
    return substr(wp_hash(home_url('/') . '|ree|' . $id), 0, 24);
}

function record($request) {
    global $wpdb;
    $data = $request->get_json_params();
    if (!is_array($data) || !is_string($data['id'] ?? null) || !is_string($data['visitor'] ?? null)
        || !preg_match('/^[a-f0-9]{32}$/D', $data['visitor']) || !is_string($data['key'] ?? null)
        || !in_array($data['event'] ?? '', ['view', 'goal'], true)) {
        return new \WP_Error('ree_invalid', 'Invalid event.', ['status' => 400]);
    }
    $origin = $request->get_header('origin');
    if ($origin && !same_origin($origin)) {
        return new \WP_Error('ree_origin', 'Use the site origin.', ['status' => 403]);
    }
    $id = $data['id'];
    $t = get_option(TESTS, [])[$id] ?? null;
    if (!$t || $t['status'] !== 'running' || (get_option(CONFIG)['origin'] ?? '') !== home_url('/')
        || !hash_equals(key_for($id), $data['key'])) {
        return new \WP_Error('ree_inactive', 'Test unavailable.', ['status' => 403]);
    }
    $hash = hash_hmac('sha256', $id . ':' . $data['visitor'], wp_salt('auth'));
    // Use the same 24-bit bucket as the browser, also on 32-bit PHP.
    $arm = hexdec(substr($data['visitor'], 0, 6)) * 100 / 16777216 < $t['split'] ? 'B' : 'A';
    $table = results_table();
    // A goal includes its exposure. Requests may arrive out of order on navigation.
    $goal = (int)($data['event'] === 'goal');
    $sql = $wpdb->prepare(
        "INSERT INTO $table (test_id,visitor,variant,converted) VALUES (%s,%s,%s,%d)
        ON DUPLICATE KEY UPDATE converted = GREATEST(converted,%d)", $id, $hash, $arm, $goal, $goal
    );
    if (false === $wpdb->query($sql)) {
        return new \WP_Error('ree_write', 'Unable to record event.', ['status' => 503]);
    }
    return new \WP_REST_Response(null, 204);
}

function same_origin($url) {
    $parts = wp_parse_url($url);
    $home = wp_parse_url(home_url('/'));
    foreach (['scheme', 'host', 'port'] as $part) {
        if (($parts[$part] ?? '') !== ($home[$part] ?? '')) {
            return false;
        }
    }
    return !isset($parts['user']) && !isset($parts['pass']);
}

function page_info($id) {
    if ($id === 'home') {
        return ['id' => 'home', 'url' => home_url('/'), 'title' => 'Homepage'];
    }
    $post = is_numeric($id) && $id > 0 ? get_post((int)$id) : null;
    if (!$post || $post->post_status !== 'publish' || $post->post_password !== '' || !is_post_type_viewable($post->post_type)) {
        return null;
    }
    $url = get_permalink($post);
    if (!$url || !same_origin($url)) {
        return null;
    }
    return ['id' => (string)$post->ID, 'url' => $url, 'title' => wp_specialchars_decode($post->post_title, ENT_QUOTES) ?: 'Untitled'];
}

function public_test($t) {
    $public = array_diff_key($t, array_flip(['name', 'status', 'created', 'started', 'finished', 'totals']));
    foreach (['page', 'alternate', 'thanks'] as $field) {
        if (!empty($t[$field])) {
            $page = page_info($t[$field]);
            if (!$page) {
                return null;
            }
            $public[$field] = $page['url'];
        }
    }
    $public['key'] = key_for($t['id']);
    return $public;
}
