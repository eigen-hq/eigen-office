// The start screen, in the theme the app will open in (`?theme=`).
/* global document, location, URLSearchParams */
const theme = new URLSearchParams(location.search).get('theme');
if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
