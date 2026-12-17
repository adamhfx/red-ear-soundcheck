<?php
// Standalone tests. No live credentials, WordPress database or network required.
namespace RedEar\Experiments;
if (PHP_SAPI !== 'cli') {
    exit;
}
define('ABSPATH', __DIR__);
define('RED_EAR_SOUNDCHECK_TOKEN', 'synthetic-fixture');
const VERSION = '1.0.1';
const SLUG = 'redear-experiments';
const PLUGIN_FILE = 'redear-experiments/redear-experiments.php';
class WP_Error {}
class_alias(WP_Error::class, 'WP_Error');
function add_filter(...$args) {}
function add_action(...$args) {}
function is_wp_error($value) {return $value instanceof WP_Error;}
function plugin_basename($name) {return $name;}
function wp_parse_url($url, $part) {return parse_url($url, $part);}
function wp_tempnam($hint) {return tempnam(sys_get_temp_dir(), 'ree');}
function wp_remote_retrieve_response_code($r) {return $r['code'];}
function wp_remote_retrieve_body($r) {return $r['body'];}
function wp_remote_retrieve_header($r, $name) {return $r[$name];}
function expect($ok, $msg) {if (!$ok) throw new \RuntimeException($msg);}
function wp_safe_remote_get($url, $args) {
    global $fixture, $redirect, $zip, $direct;
    expect($args['redirection'] === 0, 'Redirects must be explicit');
    if (strpos($url, RELEASES_API . '/') === 0) {
        expect($args['headers']['Authorization'] === 'Bearer synthetic-fixture', 'No API authorization');
        if ($url === RELEASES_API . '/latest') return ['code'=>200, 'body'=>json_encode($fixture)];
        expect($url === RELEASES_API . '/assets/47', 'Wrong asset requested');
        if (!$direct) return ['code'=>302,'location'=>$redirect];
    } else {
        expect($url === 'https://release-assets.githubusercontent.com/release.zip', 'Disallowed redirect');
        expect(!isset($args['headers']['Authorization']), 'Credential sent to CDN');
    }
    return ['code'=>200,'body'=>$zip];
}
require dirname(__DIR__) . '/redear-experiments/includes/updates.php';
$zip = "PK\x03\x04fixture";
$redirect = 'https://release-assets.githubusercontent.com/release.zip';
$direct = false;
$fixture = ['tag_name'=>'v1.1.0','draft'=>false,'prerelease'=>false,'assets'=>[[
    'name'=>RELEASE_FILE, 'state'=>'uploaded', 'id'=>47, 'digest'=>'sha256:' . hash('sha256',$zip),
]]];
$extra = ['plugin'=>PLUGIN_FILE];
expect(check_github_update(false,[], 'other.php') === false, 'Other plugin update intercepted');
$update = check_github_update(false,['UpdateURI'=>REPOSITORY],PLUGIN_FILE);
expect($update['version'] === '1.1.0', 'Wrong release version');
foreach ([true,false] as $direct) {
    $file = download_release(false, $update['package'], null, $extra);
    expect(is_string($file) && file_get_contents($file) === $zip, 'Download failed');
    unlink($file);
}
$redirect = 'https://example.org/fake.zip';
expect(is_wp_error(download_release(false,$update['package'],null,$extra)), 'Untrusted redirect accepted');
$direct = true;
$zip .= 'tampered';
expect(is_wp_error(download_release(false,$update['package'],null,$extra)), 'Digest mismatch accepted');
expect(is_wp_error(download_release(false,'https://example.org/plugin.zip',null,$extra)), 'Invalid package accepted');
$fixture['prerelease']=true;
expect(is_wp_error(release_info()), 'Prerelease accepted');
$fixture['prerelease']=false;
$fixture['draft']=true;
expect(is_wp_error(release_info()), 'Draft accepted');
$fixture['draft']=false;
$fixture['assets']=[];
expect(is_wp_error(release_info()), 'Missing asset accepted');
echo "Soundcheck updater tests passed.\n";
