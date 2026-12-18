// Shared by the Privacy, Support and Delete account pages. It reads no list data: only the look chosen in
// the app, where the reader came from, and what the server says about contact and sign-up (/api/meta).
(() => {
  const root = document.documentElement;
  // Follow the app's theme when it is a light one, before anything is painted. Blossom and Moonstone have their
  // own; Sunset reads as Light. The status bar / toolbar takes the page's ground.
  const GROUNDS = { light: '#f2f1fa', blossom: '#fef4f6', moonstone: '#dde2ee' };
  try {
    const chosen = JSON.parse(localStorage.getItem('quiet-list-ui') || '{}').theme;
    const theme = chosen === 'sunset' || (chosen === 'auto' && matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : chosen;
    if (GROUNDS[theme]) {
      root.dataset.theme = theme;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', GROUNDS[theme]);
    }
  } catch { /* the default look is fine */ }

  addEventListener('DOMContentLoaded', () => {
    // Opened from the app's Settings: the way back returns there, on the Lists screen that Settings belongs to.
    // Every step taken on the way (to another of these pages, or back) replaces this page in the history, so the
    // phone's own back gesture never lands on a page the reader already left.
    const fromSettings = new URLSearchParams(location.search).get('from') === 'settings';
    const replace = link => link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
      event.preventDefault();
      location.replace(link.href);
    });
    for (const link of document.querySelectorAll('[data-back]')) {
      if (fromSettings) link.href = './?settings=about#overview';
      replace(link);
    }
    if (fromSettings) for (const link of document.querySelectorAll('[data-page]')) { link.href += '?from=settings'; replace(link); }

    const slots = document.querySelectorAll('[data-contact]');
    fetch('api/meta', { credentials: 'omit' }).then(response => (response.ok ? response.json() : null)).then(meta => {
      if (meta && meta.signup !== 'open') for (const note of document.querySelectorAll('[data-closed-signup]')) note.hidden = false;
      if (!meta?.contact) return;                    // the page already says that contact details are on their way
      for (const slot of slots) {
        const link = document.createElement('a');
        link.href = 'mailto:' + meta.contact;
        link.textContent = meta.contact;
        slot.replaceChildren('Email ', link, '.');
      }
    }).catch(() => {
      for (const slot of slots) slot.textContent = 'Contact details could not be loaded just now. Check the connection and open this page again.';
    });
  });
})();
