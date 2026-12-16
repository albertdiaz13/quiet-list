// Runs before the first paint, ahead of the stylesheet and the app. It puts the look that was on screen last
// time straight back on the page (theme, text size, card style, surface, the open list's colour and the room's
// own colour), so nothing is ever drawn in another one; and it holds the half-built shell back until the app
// has drawn the real first screen (data-boot, lifted by app.js). The app writes what this reads: rememberLook().
(function () {
  var root = document.documentElement, look = null;
  try { look = JSON.parse(localStorage.getItem('quiet-list-look')); } catch (error) { look = null; }
  if (look && typeof look === 'object') {
    var theme = look.auto ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'jewel') : look.theme;
    if (theme) root.dataset.theme = theme;
    if (look.size) root.dataset.size = look.size;
    if (look.cards) root.dataset.cards = look.cards;
    if (look.surface) root.dataset.surface = look.surface;
    if (look.glass != null) root.style.setProperty('--glass', String(look.glass));
    if (look.tint && look.tint.length === 4) ['--cl', '--cc', '--h', '--h2'].forEach(function (name, i) { root.style.setProperty(name, String(look.tint[i])); });
    // the room's colour as it was: on the page before the stylesheet has arrived, and on the phone's status bar
    if (!look.auto && /^#[0-9a-f]{6}$/.test(look.room || '')) {
      root.style.backgroundColor = look.room;
      var bar = document.querySelector('meta[name="theme-color"]');
      if (bar) bar.content = look.room;
    }
  }
  root.setAttribute('data-boot', '');
  setTimeout(function () { root.removeAttribute('data-boot'); }, 5000);      // whatever goes wrong, the app is never left hidden
})();
