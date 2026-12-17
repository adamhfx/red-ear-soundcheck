/* Shared renderer. Both the admin preview and visitor runtime use these checks. */
(() => {
  'use strict';
  function one(doc, selector, description) {
    let nodes;
    try { nodes = doc.querySelectorAll(selector); }
    catch (_) { throw new Error('Check the CSS selector for ' + description + '.'); }
    if (nodes.length !== 1) throw new Error(description + ' matched ' + nodes.length + ' elements. Select exactly one.');
    if (!doc.body.contains(nodes[0]) || nodes[0] === doc.body || nodes[0].matches('script,style,iframe,object,template,noscript')) {
      throw new Error('Select a visible element in the page content.');
    }
    return nodes[0];
  }

  function apply(doc, t, arm) {
    if (t.type === 'page') return doc.body;
    const el = one(doc, t.target, 'Version A');
    if (t.type === 'form') {
      const b = one(doc, t.second, 'Version B');
      if (el.contains(b) || b.contains(el)) throw new Error('Choose separate, non-nested forms or wrappers.');
      if (!b.hasAttribute('hidden')) throw new Error('Give the B wrapper a hidden attribute so it stays hidden outside the test.');
      if (arm === 'B') {
        el.hidden = true;
        el.style.setProperty('display', 'none', 'important');
        b.hidden = false;
        b.style.removeProperty('display');
      }
      return arm === 'B' ? b : el;
    }
    if (t.href && !el.matches('a[href]')) throw new Error('A new link requires an anchor. Select the link itself.');
    const input = el.matches('input[type=button],input[type=submit]');
    let node, before;
    if (t.text) {
      if (input) {
        before = el.value;
      } else {
        const walker = doc.createTreeWalker(el, 4);
        const leaves = [];
        while (walker.nextNode()) {
          const n = walker.currentNode;
          if (n.nodeValue.trim() && !n.parentElement.closest('svg,script,style,noscript,[aria-hidden=true],.screen-reader-text')) leaves.push(n);
        }
        if (leaves.length !== 1) throw new Error('Select a single text label. This element contains ' + leaves.length + ' text fragments.');
        node = leaves[0];
        before = node.nodeValue;
      }
      if (before.trim() === t.text.trim() && !t.href && !t.color && !t.bg) throw new Error('Use different wording for B.');
    }
    if (arm === 'B') {
      if (t.text) {
        if (input) el.value = t.text;
        else node.nodeValue = before.replace(/\S[\s\S]*\S|\S/, () => t.text);
        if (el.getAttribute('aria-label') === before.trim()) el.setAttribute('aria-label', t.text);
      }
      if (t.href) el.setAttribute('href', t.href);
      if (t.bg) el.style.setProperty('background-color', t.bg, 'important');
      if (t.color) el.style.setProperty('color', t.color, 'important');
    }
    return el;
  }

  function visible(el) {
    const styles = el.ownerDocument.defaultView.getComputedStyle(el);
    return !!el.getClientRects().length && styles.visibility !== 'hidden' && styles.display !== 'none';
  }

  function goalNodes(doc, t) {
    if (!['click', 'submit'].includes(t.goal)) return [];
    let nodes;
    try { nodes = Array.from(doc.querySelectorAll(t.goalTarget)); }
    catch (_) { throw new Error('Check the goal selector.'); }
    if (t.goal === 'submit') nodes = nodes.filter(n => n.matches('form'));
    if (!nodes.length) throw new Error('No matching ' + (t.goal === 'submit' ? 'form' : 'click target') + ' found on this page.');
    return nodes;
  }
  window.RedEarVariant = { apply, visible, goalNodes };
})();
