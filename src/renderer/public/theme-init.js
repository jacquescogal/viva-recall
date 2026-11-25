// Applies the saved Light/Dark theme before first paint (see src/renderer/src/theme.ts).
// A classic blocking script because the CSP forbids inline scripts and module scripts are deferred.
;(function () {
  try {
    var choice = localStorage.getItem('viva-recall.theme')
    if (choice === 'light' || choice === 'dark') document.documentElement.setAttribute('data-theme', choice)
  } catch (e) {
    // Storage unavailable: stay on System.
  }
})()
