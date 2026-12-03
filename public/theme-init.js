// Runs synchronously in <head> before first paint. Keep in sync with src/lib/theme.ts.
;(function () {
  var mode = 'system'
  try {
    var stored = localStorage.getItem('zat-theme')
    if (stored === 'light' || stored === 'dark') mode = stored
  } catch (e) {
    /* storage blocked: keep "system", as theme.ts does */
  }
  var prefersDark = false
  try {
    prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  } catch (e) {
    /* matchMedia unavailable: light */
  }
  var dark = mode === 'dark' || (mode === 'system' && prefersDark)
  document.documentElement.classList.toggle('dark', dark)
})()
