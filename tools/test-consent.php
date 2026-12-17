<?php
// Run with PHP CLI. No site, browser or Google connection required.
namespace RedEar\Experiments;
if (PHP_SAPI !== 'cli') exit;
define('ABSPATH', __DIR__);
function add_action(...$args) {}
function home_url($path) { return 'https://example.test' . $path; }
require __DIR__ . '/../redear-experiments/includes/api.php';
require __DIR__ . '/../redear-experiments/includes/palette.php';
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

function wp_get_global_settings($path) {return $GLOBALS['palettes'];}
function get_theme_support($name) {return $GLOBALS['classic'] ?? false;}
function wp_get_global_styles() {return $GLOBALS['styles'];}
function sanitize_text_field($value) {return strip_tags($value);}
$palettes = [
    'default'=>[['slug'=>'vivid-red','name'=>'Red','color'=>'#ff0011']],
    'theme'=>[['slug'=>'base','name'=>'Paper','color'=>'#ABC'],['slug'=>'primary','color'=>'#102030']],
    'custom'=>[['slug'=>'primary','name'=>'Site blue','color'=>'#0636aa'],['slug'=>'bad','color'=>'url(abc)']]
];
$styles = ['color'=>['text'=>'#222222','background'=>'var(--wp--preset--color--base)'],
    'elements'=>['button'=>['color'=>['background'=>'var:preset|color|primary','text'=>'rgb(255, 255, 255)']]]];
$theme = consent_palette();
expect(count($theme['swatches'])===2 && $theme['swatches'][1]['name']==='Site blue','Palette source priority.');
expect($theme['colors']['paper']==='#aabbcc' && $theme['colors']['allowBg']==='#0636aa'
    && $theme['colors']['allowText']==='#ffffff', 'Global styles were not resolved.');
$palettes['custom'][0]['color']='#bb2200';
expect(consent_palette()['colors']['declineBg']==='#bb2200','Auto did not follow a changed site colour.');
$styles = $palettes = [];
$classic = [[['slug'=>'primary','color'=>'#442255']]];
expect(consent_palette()['colors']['allowBg']==='#442255','Classic editor palette support.');
$classic=false;
expect(consent_palette()['colors']['allowBg']==='#075f59','Missing palette fallback.');
expect(solid_hex('rgba(20,10,0,0.3)')==='' && solid_hex('#ffff00;position:fixed')==='', 'Unsafe colour accepted.');
$manual = array_merge($box,['theme'=>'custom','colors'=>$theme['colors']]);
$saved = configure_box($manual);
ksort($manual);
ksort($saved);
expect($saved===$manual, 'Custom box did not round trip.');
expect(!isset(configure_box(array_merge($manual,['theme'=>'auto']))['colors']), 'Stored stale theme values.');
foreach (['red','bad','#12zz00','#122334;top:0', ['green'], null] as $bad) {
    $manual['colors']['text']=$bad;
    try { configure_box($manual); }
    catch (\InvalidArgumentException $e) { continue; }
    throw new \RuntimeException('Invalid manual colour accepted.');
}
echo "Theme, classic and custom palette tests passed.\n";
