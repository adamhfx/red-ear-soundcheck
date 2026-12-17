<?php
defined('WP_UNINSTALL_PLUGIN') || exit;
function ree_uninstall_site() {
    global $wpdb;
    $wpdb->query("DROP TABLE IF EXISTS {$wpdb->prefix}ree_results");
    foreach (['ree_config', 'ree_tests', 'ree_save_lock'] as $option) {
        delete_option($option);
    }
}
if (is_multisite()) {
    foreach (get_sites(['fields' => 'ids', 'number' => 0]) as $site_id) {
        switch_to_blog($site_id);
        ree_uninstall_site();
        restore_current_blog();
    }
} else {
    ree_uninstall_site();
}
