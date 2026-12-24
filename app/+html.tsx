import { ScrollViewStyleReset } from 'expo-router/html';
import { type PropsWithChildren } from 'react';

import { brand } from '@/config/brand';
import en from '@/lib/i18n/locales/en/common.json';
import { colors } from '@/lib/theme/colors';

/**
 * Web-only HTML shell for static rendering. Runs in Node at build time only:
 * no browser APIs here. Not used on native.
 */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en" dir="ltr">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        {/* viewport-fit=cover lets the standalone PWA use env(safe-area-inset-*) like the native app. */}
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover, shrink-to-fit=no"
        />
        <title>{brand.name}</title>
        <meta name="description" content={brand.description} />
        <meta name="theme-color" content={colors.primary} />
        <meta name="application-name" content={brand.name} />

        {/* iOS standalone web app */}
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content={brand.name} />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="format-detection" content="telephone=no" />

        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png" />

        {/* A secret link (#token=...) is moved out of the address bar BEFORE the bundle loads; the app reads it from memory. */}
        <script dangerouslySetInnerHTML={{ __html: stripFragmentScript }} />
        {/* Before the bundle tags, so a file that fails to load is seen. */}
        <script dangerouslySetInnerHTML={{ __html: loadFailureScript }} />

        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: baseCss }} />
      </head>
      <body>
        {/* Shown until the app has drawn something. Fixed, so nothing moves when it goes. */}
        <div id="boot" aria-hidden="true" data-no-print />
        {children}
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </body>
    </html>
  );
}

/**
 * Runs first, in the browser: if the address carries `#token=...` (manage / sign / review / portal / unsubscribe links), keep
 * the fragment in `window.__wapeeFragment` (read by `useTokenFromUrl`, memory only) and take it out of the address bar and
 * history at once. `#access_token=...` (auth redirects) does NOT match: only `token` at the start of a fragment parameter.
 */
const stripFragmentScript = `(function(){try{var h=location.hash;if(h&&/[#&]token=/.test(h)){window.__wapeeFragment=h;history.replaceState(history.state,'',location.pathname+location.search);}}catch(e){}})();`;

/**
 * A script of this build that cannot be fetched (usually: a new deployment replaced it while the
 * page was open): reload once. If it fails again within a minute, or there is no network or no
 * sessionStorage (so a loop could not be detected), show a retry screen instead. A secret
 * fragment taken out of the address above is put back first, or the reload would lose it.
 */
const loadFailureScript = `(function(){
var text=${JSON.stringify({ message: en.app.loadFailed, retry: en.actions.retry })};
function reload(){var f=window.__wapeeFragment;if(f)history.replaceState(history.state,'',location.pathname+location.search+f);location.reload();}
function retryScreen(){
if(document.getElementById('load-failed'))return;
if(!document.body){document.addEventListener('DOMContentLoaded',retryScreen);return;}
var box=document.createElement('div');box.id='load-failed';box.setAttribute('role','alert');
var p=document.createElement('p');p.textContent=text.message;
var b=document.createElement('button');b.type='button';b.textContent=text.retry;b.onclick=reload;
box.appendChild(p);box.appendChild(b);document.body.appendChild(box);
}
window.addEventListener('error',function(e){
var t=e.target;
if(!t||t.tagName!=='SCRIPT'||String(t.src).indexOf('/_expo/static/')<0)return;
var again=false;
try{var last=Number(sessionStorage.getItem('chunk-reload'));if(Date.now()-last>60000){sessionStorage.setItem('chunk-reload',String(Date.now()));again=true;}}catch(x){}
if(again&&navigator.onLine!==false)reload();else retryScreen();
},true);
})();`;

/** Removes the loading ring once the app shows text, a field, a picture or its own spinner. */
const bootScript = `(function(){
var boot=document.getElementById('boot'),root=document.getElementById('root');
if(!boot)return;
var seen;
function done(){if(seen)seen.disconnect();boot.remove();}
function drawn(){return root&&(root.textContent.trim()||root.querySelector('input,img,svg,iframe,[role=progressbar]'));}
if(!root||drawn()){done();return;}
seen=new MutationObserver(function(){if(drawn())done();});
seen.observe(root,{childList:true,subtree:true,characterData:true});
})();`;

const baseCss = `
html, body { background-color: ${colors.background}; }
body {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  -webkit-tap-highlight-color: transparent;
  overscroll-behavior-y: none;
}
#boot {
  position: fixed;
  top: 50%;
  left: 50%;
  width: 24px;
  height: 24px;
  margin: -12px 0 0 -12px;
  box-sizing: border-box;
  border: 3px solid transparent;
  border-top-color: ${colors.primary};
  border-radius: 50%;
  pointer-events: none;
  animation: boot-spin 0.6s linear infinite;
}
@keyframes boot-spin { to { transform: rotate(360deg); } }
#load-failed {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 24px;
  text-align: center;
  font-family: system-ui, sans-serif;
  color: ${colors.textPrimary};
  background: ${colors.background};
}
#load-failed button {
  min-height: 44px;
  padding: 0 24px;
  border: 0;
  border-radius: 8px;
  font: inherit;
  color: ${colors.surface};
  background: ${colors.primary};
}
@page { margin: 14mm; }
@media print {
  /* The app root is a fixed-height, non-scrolling shell; let the invoice flow across pages. */
  html, body, body * {
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
  }
  body, html { background: #fff !important; }
  [data-no-print] { display: none !important; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
`;
