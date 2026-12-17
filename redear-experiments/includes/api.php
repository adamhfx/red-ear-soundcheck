<?php
namespace RedEar\Experiments;
defined('ABSPATH') || exit;

add_action('rest_api_init', function () {
    foreach (['state' => 'GET', 'pages' => 'GET', 'save' => 'POST', 'record' => 'POST'] as $path => $method) {
        register_rest_route(API, '/' . $path, [
            'methods' => $method,
            'permission_callback' => $path === 'record' ? '__return_true' : function () {
                return current_user_can('manage_options');
            },
            'callback' => __NAMESPACE__ . '\\' . $path,
        ]);
    }
});

function pages($request) {
    $search = sanitize_text_field((string)$request->get_param('q'));
    $results = $search === '' ? [page_info('home')] : [];
    $posts = get_posts([
        'post_type' => array_values(array_diff(get_post_types(['public' => true]), ['attachment'])),
        'post_status' => 'publish', 'has_password' => false, 's' => $search,
        'posts_per_page' => 30, 'orderby' => 'title', 'order' => 'ASC', 'suppress_filters' => false
    ]);
    if (ctype_digit($search) && ($by_id = page_info($search))) {
        $results[] = $by_id;
    }
    foreach ($posts as $post) {
        $page = page_info($post->ID);
        if ($page && !in_array($page['url'], array_column($results, 'url'), true)) {
            $results[] = $page;
        }
    }
    return $results;
}

function revision() {
    return md5(serialize([get_option(CONFIG), get_option(TESTS, [])]));
}

function state() {
    $config = get_option(CONFIG, null);
    $data = ['settings' => $config, 'tests' => [], 'revision' => revision(), 'pages' => []];
    try {
        foreach (array_reverse(get_option(TESTS, [])) as $t) {
            $t['totals'] = $t['totals'] ?? summary($t['id']);
            foreach (['page', 'alternate', 'thanks'] as $field) {
                if (!empty($t[$field])) {
                    $data['pages'][$t[$field]] = page_info($t[$field]);
                }
            }
            $data['tests'][] = $t;
        }
    } catch (\RuntimeException $e) {
        return new \WP_Error('ree_db', $e->getMessage(), ['status' => 500]);
    }
    return $data;
}

function check($condition, $message) {
    if (!$condition) {
        throw new \InvalidArgumentException($message);
    }
}

function field($data, $key, $limit = 180, $required = true) {
    $raw = $data[$key] ?? '';
    check(is_string($raw) || is_int($raw), "Invalid $key.");
    $v = trim((string)$raw);
    check(!$required || $v !== '', "Please fill in the $key field.");
    check(strlen($v) <= $limit && !preg_match('/[\x00-\x1F<]/', $v), "Check the length or characters in $key. Use plain text.");
    return $v;
}

function choice($data, $key, $options) {
    $v = field($data, $key);
    check(in_array($v, $options, true), "Choose a valid $key.");
    return $v;
}

// Keep the public prompt plain text, with the same limits as the editor.
function configure_box($input) {
    check(is_array($input), 'Invalid consent box settings.');
    $box = [];
    foreach (['heading' => 80, 'message' => 600, 'decline' => 32, 'allow' => 32, 'reopen' => 48] as $key => $limit) {
        $raw = $input[$key] ?? '';
        check(is_string($raw), 'Use plain text for the consent box.');
        $value = trim(str_replace(["\r\n", "\r"], "\n", $raw));
        $checked = $key === 'message' ? str_replace("\n", ' ', $value) : $value;
        check(!preg_match('/[\x00-\x1F<>]/', $checked) && preg_match('/^.{0,' . $limit . '}$/usD', $value),
            "Use up to $limit characters of plain text for $key.");
        check(!in_array($key, ['decline', 'allow', 'reopen'], true) || $value !== '', 'Fill in all three button labels.');
        $box[$key] = $value;
    }
    check(strcasecmp($box['decline'], $box['allow']) !== 0, 'Give Allow and Decline different labels.');
    $link = field($input, 'privacy', 1000, false);
    if ($link !== '') {
        check(preg_match('~^https?://~i', $link) && filter_var($link, FILTER_VALIDATE_URL)
            && !isset(parse_url($link)['user']) && strpos($link, '\\') === false, 'Enter a complete HTTP or HTTPS privacy policy URL.');
    }
    $box['privacy'] = $link;
    $box['position'] = choice($input, 'position', ['left', 'center', 'right']);
    $box['theme'] = choice($input, 'theme', ['light', 'dark', 'sage', 'auto', 'custom']);
    if ($box['theme'] === 'custom') {
        $colors = $input['colors'] ?? null;
        check(is_array($colors), 'Choose colours for the consent box and buttons.');
        foreach (['paper','text','allowBg','allowText','declineBg','declineText','reopenBg','reopenText'] as $key) {
            $value = $colors[$key] ?? '';
            check(is_string($value) && preg_match('/^#[0-9a-fA-F]{6}$/D', $value), 'Enter six-digit hex colours.');
            $box['colors'][$key] = strtolower($value);
        }
    }
    $days = field($input, 'days', 3);
    check(ctype_digit($days) && (int)$days >= 1 && (int)$days <= 180, 'Remember choices for 1 to 180 days.');
    $box['days'] = (int)$days;
    return $box;
}

function configure($data) {
    $mode = choice($data, 'mode', ['local', 'gtm', 'gtag', 'load']);
    $measurement = '';
    if (in_array($mode, ['gtag', 'load'], true)) {
        $measurement = strtoupper(field($data, 'measurement', 22));
        check(preg_match('/^G-[A-Z0-9]{4,20}$/D', $measurement), 'Enter a GA4 web stream measurement ID starting with G-.');
    }
    $width = field($data, 'width', 4);
    check(ctype_digit($width) && $width >= 320 && $width <= 1600, 'Choose a breakpoint from 320 to 1600 pixels.');
    $config = ['mode' => $mode, 'measurement' => $measurement, 'width' => (int)$width,
        'consent' => choice($data, 'consent', ['prompt', 'wp', 'bridge']), 'origin' => home_url('/')];
    if (array_key_exists('box', $data)) {
        $config['box'] = configure_box($data['box']);
    }
    return $config;
}

function require_page($d, $field) {
    $id = field($d, $field);
    $page = page_info($id);
    check($page, 'Select a published, public page on this site.');
    return $page['id'];
}

function validate_test($d) {
    $t = [
        'name' => field($d, 'name', 150),
        'type' => choice($d, 'type', ['page', 'copy', 'cta', 'form']),
        'page' => require_page($d, 'page'),
        'device' => choice($d, 'device', ['all', 'mobile', 'desktop']),
        'goal' => choice($d, 'goal', ['click', 'submit', 'thanks', 'custom', 'gravity', 'cf7']),
    ];
    $split = field($d, 'split', 2);
    check(ctype_digit($split) && (int)$split >= 10 && (int)$split <= 90, 'Allocate between 10% and 90% to B.');
    $t['split'] = (int)$split;
    if ($t['type'] === 'page') {
        $t['alternate'] = require_page($d, 'alternate');
        check(page_info($t['page'])['url'] !== page_info($t['alternate'])['url'], 'Choose a different page for B.');
    } else {
        $t['target'] = field($d, 'target', 400);
        if ($t['type'] === 'form') {
            $t['second'] = field($d, 'second', 400);
            check($t['target'] !== $t['second'], 'The two forms need separate wrappers.');
        } else {
            $t['text'] = field($d, 'text', 800, $t['type'] === 'copy');
            if ($t['type'] === 'cta') {
                $url = field($d, 'href', 1000, false);
                if ($url !== '') {
                    check(preg_match('~^(?:https?://[^/\s]+|/(?!/)|#|tel:|mailto:)~i', $url)
                        && !preg_match('/[\s\\\\]/', $url), 'Use an HTTPS, HTTP, tel, mailto, # or site-relative link.');
                    $url = esc_url_raw($url, ['https', 'http', 'mailto', 'tel']);
                    check($url, 'Check the link for B.');
                }
                $t['href'] = $url;
                foreach (['bg', 'color'] as $key) {
                    $value = field($d, $key, 7, false);
                    check(!$value || sanitize_hex_color($value), 'Use hex colours, for example #163B50.');
                    $t[$key] = $value;
                }
                check($t['text'] !== '' || $t['href'] || $t['bg'] || $t['color'], 'Change at least one button setting.');
            }
        }
    }
    if ($t['goal'] === 'thanks') {
        $t['thanks'] = require_page($d, 'thanks');
        $url = page_info($t['thanks'])['url'];
        check($url !== page_info($t['page'])['url'] && (!isset($t['alternate']) || $url !== page_info($t['alternate'])['url']),
            'The confirmation page must be separate from A and B.');
    } else {
        $t['goalTarget'] = field($d, 'goalTarget', 400);
        if ($t['goal'] === 'custom') {
            check(preg_match('/^[a-zA-Z][a-zA-Z0-9_:-]{0,79}$/D', $t['goalTarget']), 'Use a short event name like lead_confirmed.');
        }
        if (in_array($t['goal'], ['gravity', 'cf7'], true)) {
            check(preg_match('/^[1-9][0-9]*(?:\s*,\s*[1-9][0-9]*)*$/D', $t['goalTarget']), 'Enter numeric form IDs separated by commas.');
        }
    }
    return $t;
}

function assert_launch($t, $tests) {
    $candidate = public_test($t);
    check($candidate, 'A selected page is no longer available.');
    $pages = array_filter([$candidate['page'], $candidate['alternate'] ?? null]);
    foreach ($tests as $other) {
        if ($other['status'] !== 'running' || !($live = public_test($other))) {
            continue;
        }
        if (array_intersect(array_filter(array_merge($pages, [$candidate['thanks'] ?? ''])),
            [$live['page'], $live['alternate'] ?? '', $live['thanks'] ?? ''])) {
            throw new \InvalidArgumentException('A page or conversion destination overlaps the running test “' . $other['name'] . '”. Pause it first.');
        }
    }
}

function persist($key, $value) {
    if (!update_option($key, $value, false) && get_option($key) !== $value) {
        throw new \RuntimeException('WordPress could not save the changes. Please reload and try again.');
    }
}

function save($request) {
    $d = $request->get_json_params();
    $lock = 'ree_save_lock';
    if ((int)get_option($lock, 0) < time() - 60) {
        delete_option($lock);
    }
    if (!add_option($lock, time(), '', false)) {
        return new \WP_Error('ree_busy', 'Someone else is saving. Reload to see the latest changes.', ['status' => 409]);
    }
    try {
        check(is_array($d) && ($d['revision'] ?? '') === revision(), 'Settings changed in another tab. Reload before saving.');
        $action = choice($d, 'action', ['settings', 'draft', 'start', 'pause', 'finish', 'delete', 'duplicate']);
        $tests = get_option(TESTS, []);
        $id = field($d, 'id', 16, false);
        $old = $tests[$id] ?? null;
        if ($action === 'settings') {
            check(is_array($d['data'] ?? null), 'Missing settings.');
            $config = configure($d['data']);
            $previous = get_option(CONFIG);
            if (!isset($config['box']) && isset($previous['box']) && $previous['origin'] === home_url('/')) {
                $config['box'] = $previous['box'];
            }
            if ($previous && $previous['origin'] !== home_url('/')) {
                foreach ($tests as &$test) {
                    if ($test['status'] === 'running') {
                        $test['status'] = 'paused';
                    }
                }
                unset($test);
                persist(TESTS, $tests);
            }
            persist(CONFIG, $config);
        } else {
            check((get_option(CONFIG)['origin'] ?? '') === home_url('/'), 'Confirm the site settings first.');
            check(($action === 'draft' && $id === '') || $old, 'This test could not be found.');
            switch ($action) {
                case 'draft':
                case 'duplicate':
                    check($action === 'duplicate' || !$old || $old['status'] === 'draft', 'Duplicate this test to edit it.');
                    $input = $action === 'duplicate' ? $old : ($d['data'] ?? null);
                    check(is_array($input), 'Missing test settings.');
                    $t = validate_test($input);
                    if ($action === 'duplicate') {
                        $t['name'] = wp_html_excerpt($t['name'], 35) . ' (copy)';
                        $id = '';
                    }
                    $id = $id ?: 'x' . bin2hex(random_bytes(6));
                    $tests[$id] = $t + ['id' => $id, 'status' => 'draft', 'created' => time()];
                    break;
                case 'start':
                    check(in_array($old['status'], ['draft', 'paused'], true), 'Only draft or paused tests can start.');
                    validate_test($old);
                    assert_launch($old, $tests);
                    $tests[$id]['status'] = 'running';
                    $tests[$id]['started'] = $old['started'] ?? time();
                    break;
                case 'pause':
                    check($old['status'] === 'running', 'Only a running test can be paused.');
                    $tests[$id]['status'] = 'paused';
                    break;
                case 'finish':
                    check($old['status'] === 'paused', 'Pause the test before finishing.');
                    $tests[$id]['totals'] = summary($id);
                    $tests[$id]['status'] = 'finished';
                    $tests[$id]['finished'] = time();
                    break;
                case 'delete':
                    check($old['status'] !== 'running', 'Pause the test before deleting.');
                    unset($tests[$id]);
                    break;
            }
            persist(TESTS, $tests);
            if (in_array($action, ['delete', 'finish'], true)) {
                clear_results($id);
            }
        }
        if (in_array($action, ['settings', 'start', 'pause'], true)) {
            do_action('ree_configuration_changed', $action, $id);
        }
        $result = state();
        if (is_array($result)) {
            $result['changed'] = $id;
        }
        return $result;
    } catch (\InvalidArgumentException $e) {
        return new \WP_Error('ree_validation', $e->getMessage(), ['status' => 400]);
    } catch (\RuntimeException $e) {
        return new \WP_Error('ree_database', $e->getMessage(), ['status' => 500]);
    } finally {
        delete_option($lock);
    }
}
