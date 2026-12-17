<?php
// Run with PHP CLI. No site, browser or Google connection required.
namespace RedEar\Experiments;
if (PHP_SAPI !== 'cli') exit;
define('ABSPATH', __DIR__);
function add_action(...$args) {}
function home_url($path) { return 'https://example.test' . $path; }
require __DIR__ . '/../redear-experiments/includes/api.php';
function expect($ok, $message) {
    if (!$ok) throw new \RuntimeException($message);
}
$old = ['mode'=>'gtag', 'measurement'=>'G-TEST01', 'width'=>767, 'consent'=>'wp', 'origin'=>home_url('/')];
expect(configure($old) == $old, 'A pre-1.2 installation must work without box settings.');
$box = ['message'=>"We’ll compare two pages.\nMay we measure your visit?", 'heading'=>'Site preferences',
    'allow'=>'Yes', 'decline'=>'No', 'reopen'=>'Edit preferences', 'theme'=>'dark',
    'position'=>'center', 'privacy'=>'https://example.test/privacy/', 'days'=>30];
foreach (['prompt','wp','bridge'] as $source) {
    $input = array_merge($old, ['box'=>$box, 'consent'=>$source]);
    expect(configure($input) == $input, 'Reporting, policy or consent source changed.');
}
foreach ([1, 180] as $days) {
    $valid = array_merge($box, ['days'=>(string)$days,'heading'=>'','message'=>'','privacy'=>'']);
    expect(configure_box($valid)['days'] === $days, 'Invalid boundary or empty optional field.');
}
$cases = [
    ['days'=>0], ['days'=>181], ['days'=>'1e2'], ['position'=>'top'], ['theme'=>'custom'],
    ['decline'=>'yes'], ['allow'=>' '], ['reopen'=>''], ['message'=>'<script>'],
    ['message'=>str_repeat('a',601)], ['heading'=>"a\nb"], ['allow'=>['yes']],
    ['privacy'=>'javascript:alert(1)'], ['privacy'=>'//example.test'],
    ['privacy'=>'https://user:pass@example.test'], ['privacy'=>"https://foo.test\\@example.test/"]
];
foreach ($cases as $i=>$case) {
    try { configure_box(array_merge($box, $case)); }
    catch (\InvalidArgumentException $e) { continue; }
    throw new \RuntimeException("Invalid consent box case $i was accepted.");
}
echo "Consent validation passed for existing settings, all three sources, duration limits and " . count($cases) . " invalid inputs.\n";
