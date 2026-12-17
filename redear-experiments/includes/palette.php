<?php
namespace RedEar\Experiments;
defined('ABSPATH') || exit;

// Only pass opaque colours to the editor or visitor. Do not forward theme CSS.
function solid_hex($raw, $presets = []) {
    if (!is_string($raw)) return '';
    $raw = strtolower(trim($raw));
    if (preg_match('/^#[a-f0-9]{6}$/D', $raw)) return $raw;
    if (preg_match('/^#([a-f0-9])([a-f0-9])([a-f0-9])$/D', $raw, $m)) {
        return '#' . $m[1] . $m[1] . $m[2] . $m[2] . $m[3] . $m[3];
    }
    if (preg_match('/^rgba?\(\s*(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})(?:\s*[,\/]\s*1(?:\.0+)?)?\s*\)$/D', $raw, $m)
        && max((int)$m[1], (int)$m[2], (int)$m[3]) <= 255) {
        return sprintf('#%02x%02x%02x', $m[1], $m[2], $m[3]);
    }
    if (preg_match('/^var\(--wp--preset--color--([a-z0-9_-]+)\)$/D', $raw, $m)
        || preg_match('/^var:preset\|color\|([a-z0-9_-]+)$/D', $raw, $m)) {
        return $presets[$m[1]] ?? '';
    }
    return '';
}

function consent_palette() {
    $groups = wp_get_global_settings(['color', 'palette']);
    $groups = is_array($groups) ? $groups : [];
    $classic = get_theme_support('editor-color-palette');
    $presets = $swatches = $brand = [];
    // Resolve default references but only offer colours selected by the site or its theme.
    foreach ([$groups['default'] ?? [], $classic[0] ?? [], $groups['theme'] ?? [], $groups['custom'] ?? []] as $i => $group) {
        if (!is_array($group)) continue;
        foreach ($group as $entry) {
            if (!is_array($entry) || !is_string($entry['slug'] ?? null)) continue;
            $slug = strtolower($entry['slug']);
            $hex = solid_hex($entry['color'] ?? '', $presets);
            if (!$hex || !$slug) continue;
            $presets[$slug] = $hex;
            if (!$i) continue;
            $brand[$slug] = $hex;
            $name = is_string($entry['name'] ?? null) ? sanitize_text_field($entry['name']) : $slug;
            $swatches[$slug] = ['name' => $name, 'hex' => $hex];
        }
    }
    $styles = wp_get_global_styles();
    $page = $styles['color'] ?? [];
    $buttons = $styles['elements']['button']['color'] ?? [];
    $block = $styles['blocks']['core/button']['elements']['button']['color'] ?? [];
    $pick = static function ($style, $names, $fallback) use ($presets, $brand) {
        $hex = solid_hex($style, $presets);
        if ($hex) return $hex;
        foreach ($names as $name) {
            if (isset($brand[$name])) return $brand[$name];
        }
        return $fallback;
    };
    $paper = $pick($page['background'] ?? '', ['base','background','surface','white'], '#ffffff');
    $text = $pick($page['text'] ?? '', ['contrast','foreground','text','black'], '#162438');
    $accent = $pick($block['background'] ?? $buttons['background'] ?? '',
        ['primary','brand','accent','accent-1','contrast'], reset($brand) ?: '#075f59');
    $label = $pick($block['text'] ?? $buttons['text'] ?? '', ['base','background'], $paper);
    return [
        'swatches' => array_values($swatches),
        'colors' => ['paper'=>$paper, 'text'=>$text, 'allowBg'=>$accent, 'allowText'=>$label,
            'declineBg'=>$accent, 'declineText'=>$label, 'reopenBg'=>$accent, 'reopenText'=>$label]
    ];
}
