(() => {
  'use strict';
  // The preview and public page use one renderer. Only the visitor script stores a choice.
  const defaults = Object.freeze({
    heading:'', message:'', privacy:'', decline:'Decline', allow:'Allow',
    reopen:'Test preferences', theme:'light', position:'left', days:180
  });
  const message = mode => 'May we try different page versions and measure what works? We’ll store your version in this browser for 30 days and count visits and goal completions' +
    (mode === 'local' ? '.' : ' using Google Analytics and this website.') + ' You can change your choice anytime.';
  function validPolicy(href) {
    try {
      const url = new URL(href);
      return /^https?:\/\//i.test(href) && !url.username && !url.password && !/[\\\s]/.test(href);
    } catch (_) { return false; }
  }
  const pairs = [
    ['paper','text','Consent box'], ['declineBg','declineText','Decline button'],
    ['allowBg','allowText','Allow button'], ['reopenBg','reopenText','Reopen button']
  ];
  const validHex = value => typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value);
  function luminance(hex) {
    const parts = hex.slice(1).match(/../g).map(n => parseInt(n,16) / 255)
      .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
    return parts[0] * 0.2126 + parts[1] * 0.7152 + parts[2] * 0.0722;
  }
  function contrast(a,b) {
    const l1 = luminance(a), l2 = luminance(b);
    return (Math.max(l1,l2) + 0.05) / (Math.min(l1,l2) + 0.05);
  }
  function readable(colors) {
    const result = {...colors};
    for (const [bg,fg] of pairs) {
      if (contrast(colors[bg],colors[fg]) < 4.5) {
        result[fg] = contrast(colors[bg],'#ffffff') > contrast(colors[bg],'#000000') ? '#ffffff' : '#000000';
      }
    }
    return result;
  }
  function render(settings, expanded, choose, reopen) {
    const config = {...defaults, ...settings.box};
    const box = document.createElement('aside');
    box.id = 'ree-consent';
    box.dataset.theme = config.theme;
    box.dataset.position = config.position;
    const branded = ['auto','custom'].includes(config.theme) &&
      pairs.every(([bg,fg]) => validHex(config.colors?.[bg]) && validHex(config.colors?.[fg]));
    const colors = branded && (config.theme === 'auto' ? readable(config.colors) : config.colors);
    if (colors) {
      box.style.setProperty('--ree-paper',expanded ? colors.paper : colors.reopenBg);
      box.style.setProperty('--ree-text',expanded ? colors.text : colors.reopenText);
      box.style.setProperty('--ree-focus','var(--ree-text)');
      box.style.setProperty('--ree-line','color-mix(in srgb, var(--ree-text) 25%, var(--ree-paper))');
    }
    box.setAttribute('aria-label', config.heading || 'Website testing preferences');
    function element(tag, text, parent = box) {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    }
    function button(key, action, parent) {
      const b = element('button',config[key] || defaults[key],parent);
      if (colors) {
        b.style.setProperty('--ree-fill', colors[key + 'Bg']);
        b.style.setProperty('--ree-label', colors[key + 'Text']);
        b.style.setProperty('--ree-edge', contrast(colors.paper,colors[key + 'Bg']) < 3 ? colors.text : colors[key + 'Bg']);
        b.dataset.branded = 'true';
      }
      b.type = 'button';
      b.addEventListener('click',action);
    }
    if (!expanded) {
      box.className = 'ree-min';
      button('reopen', reopen);
      return box;
    }
    if (config.heading) element('strong',config.heading);
    element('p',config.message || message(settings.mode));
    if (config.privacy && validPolicy(config.privacy)) {
      const link = element('a','Privacy policy');
      link.href = config.privacy;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    const buttons = element('div','');
    button('decline', () => choose(false), buttons);
    button('allow', () => choose(true), buttons);
    return box;
  }
  window.RedEarPrompt = {defaults, message, validPolicy, render, pairs, contrast, readable, validHex};
})();
