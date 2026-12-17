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
  function render(settings, expanded, choose, reopen) {
    const config = {...defaults, ...settings.box};
    const box = document.createElement('aside');
    box.id = 'ree-consent';
    box.dataset.theme = config.theme;
    box.dataset.position = config.position;
    box.setAttribute('aria-label', config.heading || 'Website testing preferences');
    function element(tag, text, parent = box) {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    }
    function button(text, action, parent) {
      const b = element('button',text,parent);
      b.type = 'button';
      b.addEventListener('click',action);
    }
    if (!expanded) {
      box.className = 'ree-min';
      button(config.reopen || defaults.reopen, reopen);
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
    button(config.decline || defaults.decline, () => choose(false), buttons);
    button(config.allow || defaults.allow, () => choose(true), buttons);
    return box;
  }
  window.RedEarPrompt = {defaults, message, validPolicy, render};
})();
