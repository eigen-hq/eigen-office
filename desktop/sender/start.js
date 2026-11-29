/* global document, window, URL */
// The start screen: „Anmelden“ at the server shown small – the one signed in to last, else the
// default (`DEFAULT_SERVER` in main.mjs); „Server ändern“ opens its field, „Abbrechen“ goes back.
const form = document.getElementById('form');
const field = document.getElementById('field');
const server = document.getElementById('server');
const host = document.getElementById('host');
const bar = document.getElementById('bar');
const change = document.getElementById('change');
const back = document.getElementById('back');
const message = document.getElementById('message');
let current = '';

/** The server as it is shown small: its host, the whole origin when it is not https. */
function shown(origin) {
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' ? url.host : url.origin;
  } catch {
    return origin;
  }
}

function choose(choosing) {
  field.hidden = !choosing;
  host.hidden = choosing;
  bar.hidden = choosing;
  change.hidden = choosing;
  back.hidden = !choosing;
  message.textContent = '';
  if (choosing) {
    server.focus();
    server.select();
  } else {
    server.value = current;
  }
}

window.sender.onState((state) => {
  current = state.server;
  host.textContent = shown(current);
  if (field.hidden || !server.value) server.value = current;
  message.textContent =
    state.message ?? (state.waiting ? 'Weiter im Browser. Bestätige dort die Anmeldung.' : '');
});
change.addEventListener('click', () => choose(true));
back.addEventListener('click', () => choose(false));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !field.hidden) choose(false);
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  message.textContent = '';
  void window.sender.signIn(field.hidden ? current : server.value);
});
void window.sender.ready();
