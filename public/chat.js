/*
 * The booking chat on a business's own website:
 *   <script src="https://<app>/chat.js" data-business="SLUG" async></script>
 * Optional: data-position="left"; data-api="https://<ref>.supabase.co" (local testing).
 * No cookies, no tracking. Must never throw on the host page.
 */
(function () {
  'use strict';
  try {
    let script = document.currentScript;
    if (!script || window.__wapeeChat) return;
    let slug = (script.getAttribute('data-business') || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) return;
    window.__wapeeChat = true;

    const BUILT_API = '__SUPABASE_URL__'; // written by the web build
    let api = script.getAttribute('data-api') || (BUILT_API.indexOf('__') === 0 ? '' : BUILT_API);
    if (!api) return;
    api = api.replace(/\/+$/, '').replace(/\/functions\/v1$/, '') + '/functions/v1';
    let app = new URL(script.src, location.href).origin;
    let bookOrigins = [app, 'https://wapee.online', 'https://www.wapee.online'];
    let left = script.getAttribute('data-position') === 'left';
    let mobile = window.matchMedia('(max-width: 767px)');

    let name = '';
    let root, launcher, panel, frame, cover, note, fallback, timer, opener, saved;
    let isOpen = false;
    let ready = false;
    let wantsBooking = false;

    let safe = function (fn) {
      return function (e) {
        try {
          fn(e);
        } catch (_) {
          /* the host page must not notice */
        }
      };
    };

    let el = function (tag, className, parent) {
      let node = document.createElement(tag);
      if (className) node.className = className;
      if (parent) parent.appendChild(node);
      return node;
    };

    let icon = function (d, parent) {
      let ns = 'http://www.w3.org/2000/svg';
      let svg = document.createElementNS(ns, 'svg');
      let path = document.createElementNS(ns, 'path');
      let attrs = { viewBox: '0 0 24 24', width: '24', height: '24', fill: 'none', 'aria-hidden': 'true' };
      for (let key in attrs) svg.setAttribute(key, attrs[key]);
      path.setAttribute('d', d);
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.75');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
      parent.appendChild(svg);
    };

    let css = function (color, onColor) {
      let safeArea = function (side) {
        return 'env(safe-area-inset-' + side + ',0px)';
      };
      let corner = function (side) {
        return 'calc(16px + ' + safeArea(side) + ')';
      };
      return (
        '*{box-sizing:border-box;margin:0;padding:0}' +
        'button{border:0;cursor:pointer;display:flex;align-items:center;justify-content:center}' +
        'button:focus-visible,a:focus-visible{outline:3px solid ' + color + ';outline-offset:2px}' +
        '.launch,.panel{position:fixed;z-index:2147483647;bottom:' + corner('bottom') +
        ';right:' + corner('right') + '}' +
        '.launch{width:56px;height:56px;border-radius:50%;background:' + color + ';color:' + onColor +
        ';box-shadow:0 6px 20px rgba(0,0,0,.25);transition:transform .15s}' +
        '.launch:hover{transform:scale(1.06)}' +
        '.panel{width:400px;height:640px;max-width:calc(100% - 32px);max-height:calc(100% - 32px);' +
        'background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 12px 40px rgba(0,0,0,.28);' +
        'animation:in .18s ease-out}' +
        '@keyframes in{from{opacity:0;transform:translateY(12px)}}' +
        '.left .launch,.left .panel{right:auto;left:' + corner('left') + '}' +
        '.inner{position:relative;width:100%;height:100%}' +
        'iframe,.cover{position:absolute;top:0;left:0;width:100%;height:100%;border:0}' +
        '.cover{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;' +
        'padding:24px;background:#fff;color:#374151;font:16px/1.5 system-ui,sans-serif;text-align:center}' +
        '.cover a{color:#111827;font-weight:600;padding:12px}' +
        '.x{position:absolute;top:8px;right:8px;width:44px;height:44px;border-radius:50%;' +
        'background:transparent;color:#374151}' +
        '@media (max-width:767px){.root .panel{top:0;left:0;right:0;bottom:0;width:100%;height:100%;' +
        'max-width:none;max-height:none;border-radius:0;padding:' + safeArea('top') + ' ' +
        safeArea('right') + ' ' + safeArea('bottom') + ' ' + safeArea('left') + '}}' +
        '@media (prefers-reduced-motion:reduce){.launch,.panel{transition:none;animation:none}}' +
        '[hidden]{display:none!important}'
      );
    };

    let send = function (type) {
      if (ready) frame.contentWindow.postMessage({ wapee: type }, app);
    };

    // Stops the page behind a full-screen panel from scrolling (iOS ignores overflow alone).
    let lock = function (on) {
      let body = document.body;
      let html = document.documentElement;
      if (on && !saved) {
        saved = { y: window.pageYOffset, body: body.style.cssText, html: html.style.cssText };
        html.style.overflow = 'hidden';
        body.style.overflow = 'hidden';
        body.style.position = 'fixed';
        body.style.top = -saved.y + 'px';
        body.style.left = body.style.right = '0';
      } else if (!on && saved) {
        body.style.cssText = saved.body;
        html.style.scrollBehavior = 'auto';
        window.scrollTo(0, saved.y);
        html.style.cssText = saved.html;
        saved = null;
      }
    };

    // Full screen follows the visible area, so the keyboard does not cover the text box.
    let fit = safe(function () {
      if (!panel) return;
      let full = isOpen && mobile.matches;
      lock(full);
      panel.setAttribute('aria-modal', String(full));
      let view = window.visualViewport;
      panel.style.top = full && view ? view.offsetTop + 'px' : '';
      panel.style.height = full && view ? view.height + 'px' : '';
    });

    let close = function () {
      if (!isOpen) return;
      isOpen = false;
      panel.hidden = true;
      launcher.hidden = false;
      fit();
      let back = opener && opener.isConnected ? opener : launcher;
      back.focus({ preventScroll: true });
    };

    let closeButton = function (parent) {
      let button = el('button', 'x', parent);
      button.type = 'button';
      button.setAttribute('aria-label', 'Close chat');
      icon('M18 6 6 18M6 6l12 12', button);
      button.addEventListener('click', safe(close));
      return button;
    };

    let build = function () {
      panel = el('div', 'panel', root);
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', name);
      let inner = el('div', 'inner', panel);
      frame = el('iframe', '', inner);
      frame.title = name;
      frame.setAttribute('allow', 'clipboard-write');
      frame.src =
        app + '/' + slug + '/embed?host=' + encodeURIComponent(location.origin) +
        (wantsBooking ? '&start=book' : '');
      wantsBooking = false;
      cover = el('div', 'cover', inner);
      note = el('p', '', cover);
      note.setAttribute('role', 'status');
      note.textContent = 'Loading…';
      fallback = el('a', '', cover);
      fallback.href = app + '/' + slug + '/book';
      fallback.target = '_blank';
      fallback.rel = 'noopener';
      fallback.textContent = 'Open the booking page';
      fallback.hidden = true;
      closeButton(cover);
      timer = setTimeout(
        safe(function () {
          note.textContent = 'This is taking longer than usual.';
          fallback.hidden = false;
        }),
        15000,
      );
    };

    let open = function (from, booking) {
      opener = from;
      wantsBooking = wantsBooking || booking;
      if (!panel) build();
      isOpen = true;
      panel.hidden = false;
      launcher.hidden = true;
      fit();
      if (!ready) return cover.lastChild.focus();
      frame.focus();
      if (wantsBooking) send('startBooking');
      wantsBooking = false;
      send('open');
    };

    let isBookingLink = function (node) {
      if (node.tagName !== 'A' || !node.href) return false;
      let url = new URL(node.href, location.href);
      return (
        bookOrigins.indexOf(url.origin) > -1 &&
        url.pathname.replace(/\/+$/, '').toLowerCase() === '/' + slug + '/book'
      );
    };

    let onClick = safe(function (e) {
      // New tab and new window clicks keep their normal behaviour.
      if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      let path = e.composedPath();
      for (let i = 0; i < path.length; i++) {
        let node = path[i];
        if (node.nodeType !== 1 || node === fallback) continue;
        if (node.hasAttribute('data-wapee-book') || isBookingLink(node)) {
          // Opened first: if it throws, the link still works.
          open(node, true);
          e.preventDefault();
          return;
        }
      }
    });

    let onMessage = safe(function (e) {
      if (!frame || e.source !== frame.contentWindow || e.origin !== app || !e.data) return;
      if (e.data.wapee === 'close') close();
      if (e.data.wapee !== 'ready') return;
      ready = true;
      clearTimeout(timer);
      cover.hidden = true;
      if (isOpen) open(opener, false);
    });

    let mount = safe(function (data) {
      name = data.business_name || 'Chat';
      let color = /^#[0-9a-f]{6}$/i.test(data.brand_color) ? data.brand_color : '#111827';
      let n = parseInt(color.slice(1), 16);
      let light = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 160;

      let host = document.createElement('div');
      // Inline and important: the site's own `div` or `*` rules cannot move or hide it.
      host.style.cssText = 'all:initial!important;display:block!important';
      let shadow = host.attachShadow({ mode: 'open' });
      el('style', '', shadow).textContent = css(color, light ? '#111827' : '#fff');
      root = el('div', left ? 'root left' : 'root', shadow);
      launcher = el('button', 'launch', root);
      launcher.type = 'button';
      launcher.setAttribute('aria-label', 'Chat with ' + name);
      launcher.setAttribute('aria-haspopup', 'dialog');
      icon('M7.9 20A9 9 0 1 0 4 16.1L2 22Z', launcher);
      launcher.addEventListener('click', safe(function () {
        open(launcher, false);
      }));
      document.documentElement.appendChild(host);

      document.addEventListener('click', onClick, true);
      document.addEventListener('keydown', safe(function (e) {
        if (e.key === 'Escape' && isOpen) close();
      }));
      window.addEventListener('message', onMessage);
      if (mobile.addEventListener) mobile.addEventListener('change', fit);
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', fit);
        window.visualViewport.addEventListener('scroll', fit);
      }
    });

    // text/plain keeps this a simple request: one round trip, no preflight.
    fetch(api + '/booking_chat?action=launcher', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ action: 'launcher', slug: slug }),
      credentials: 'omit',
    })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (body) {
        if (body && body.ok && body.data && body.data.enabled === true) mount(body.data);
      })
      .catch(function () {});
  } catch (_) {
    /* never break the host page */
  }
})();
