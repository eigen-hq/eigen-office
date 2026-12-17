// Draws the tabs the main process reports; a click picks a tab, ✕ or a middle click closes it.
// Right: „Nebeneinander“ (Cloud's window).
/* global tabs, document, location, URLSearchParams, setTimeout, clearTimeout */
const nav = document.querySelector('nav');
const actions = document.querySelector('.actions');
// The theme Slider opens in, before the first state arrives.
document.documentElement.dataset.theme =
  new URLSearchParams(location.search).get('theme') === 'light' ? 'light' : 'dark';
// macOS leaves room for the traffic lights; Linux has its own window frame.
document.documentElement.dataset.platform = new URLSearchParams(location.search).get('platform');
/** Whose window this is (`app.name` in ../tabs.mjs): Slider's, Cloud's or Sender's. */
const APP = new URLSearchParams(location.search).get('app');

// Slider's own icons (apps/web/src/ui/icon-paths.ts).
const ICONS = {
  // Two panes beside each other.
  split:
    'M3.5 5h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm0 2v10h6V7h-6zM14.5 5h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm0 2v10h6V7h-6z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  expandMore: 'M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z',
  close:
    'M12 13.4l-4.9 4.9a.95.95 0 0 1-1.4 0 .95.95 0 0 1 0-1.4l4.9-4.9-4.9-4.9a.95.95 0 0 1 0-1.4.95.95 0 0 1 1.4 0l4.9 4.9 4.9-4.9a.95.95 0 0 1 1.4 0 .95.95 0 0 1 0 1.4L13.4 12l4.9 4.9a.95.95 0 0 1 0 1.4.95.95 0 0 1-1.4 0z',
};

/**
 * Slider's mark (LogoMark in apps/web/src/ui/Logo.tsx) in its own colours, for home.
 * Static markup, no input in it.
 */
function mark() {
  // Cloud's window (`../cloud/main.mjs`): its mark, in its own colours. Sender's likewise.
  if (APP === 'cloud' || APP === 'sender') {
    const image = document.createElement('img');
    image.src = `../${APP}/mark.svg`;
    image.width = 18;
    image.height = APP === 'cloud' ? 16 : 16.5;
    image.alt = '';
    return image;
  }
  const template = document.createElement('template');
  template.innerHTML = `<svg width="18" height="16.65" viewBox="0 0 24.05 22.25" fill="none" aria-hidden="true" class="mark">
    <path d="M10.3774 12.6131L6.0917 21.6607M10.3774 12.6131L14.6631 21.6607M10.3774 12.6131L10.3774 20.7083" class="legs" stroke-width=".8333" stroke-linecap="round" />
    <rect x="1.3298" y="1.4226" width="18.0952" height="18.3333" rx="1.1905" class="screen" />
    <path d="M2.5202 4.0417h1.4286" class="title" stroke-width=".7143" stroke-linecap="round" />
    <path d="M2.5202 13.0893h1.9048v5.4762H2.5202ZM5.1393 16.4226h1.9048v2.1429H5.1393ZM7.7583 10.9464h1.9048v7.619H7.7583ZM10.3774 15.2321h1.9048v3.3333h-1.9048ZM12.9964 17.1369h1.9048v1.4286h-1.9048ZM15.6155 9.5179h1.9048v9.0476h-1.9048Z" class="bars" />
    <rect x=".3774" y=".2321" width="20" height="1.6667" rx=".8333" class="roll" />
    <path d="M9.2726 2.6274h10.2857a4.1143 4.1143 0 0 1 4.1143 4.1143v3.3429a4.1143 4.1143 0 0 1-4.1143 4.1143H6.1869a1.0286 1.0286 0 0 1-1.0286-1.0286V6.7417a4.1143 4.1143 0 0 1 4.1143-4.1143Z" class="bubble" />
  </svg>`;
  return template.content.firstElementChild;
}

function icon(name, size) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/** The state last reported (the drag onto a tab asks it). */
let shown = null;

/** „Nebeneinander“ (Cloud's folders: two tabs side by side), once there are two tabs. */
function renderActions(split, beside) {
  actions.replaceChildren();
  actions.hidden = !split;
  if (split) {
    // Cloud's folders: two tabs side by side.
    const button = document.createElement('button');
    button.className = 'action';
    button.type = 'button';
    button.title = beside ? 'Nebeneinander beenden' : 'Nebeneinander';
    button.setAttribute('aria-label', 'Nebeneinander');
    button.setAttribute('aria-pressed', String(beside));
    button.append(icon('split', 18));
    button.addEventListener('click', () => tabs.split());
    actions.append(button);
  }
}

/** What was drawn last: the same state again (each pick reports one) leaves the bar as it is. */
let drawn = '';

function render(state) {
  shown = state;
  const key = JSON.stringify(state);
  if (key === drawn) return;
  drawn = key;
  const { tabs: list, active, beside, split, fresh, freshMenu, theme, fullscreen } = state;
  document.documentElement.dataset.theme = theme;
  document.documentElement.toggleAttribute('data-fullscreen', fullscreen);
  renderActions(split, beside != null);
  nav.replaceChildren();
  for (const tab of list) {
    const button = document.createElement('div');
    button.className = tab.kind === 'home' ? 'tab home' : 'tab';
    button.setAttribute('role', 'tab');
    button.tabIndex = tab.id === active ? 0 : -1;
    button.setAttribute('aria-selected', String(tab.id === active));
    button.toggleAttribute('data-beside', tab.id === beside);
    button.title = tab.title;
    button.dataset.id = String(tab.id);
    button.addEventListener('mousedown', (event) => {
      if (event.button === 1 && tab.kind !== 'home') {
        event.preventDefault();
        tabs.close(tab.id);
      } else if (event.button === 0) tabs.select(tab.id);
    });
    button.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') tabs.select(tab.id);
    });
    if (tab.kind === 'home') {
      button.setAttribute('aria-label', tab.title);
      button.append(mark());
    } else {
      const title = document.createElement('span');
      title.className = 'title';
      title.textContent = tab.title;
      const close = document.createElement('button');
      close.className = 'close';
      close.type = 'button';
      close.setAttribute('aria-label', `${tab.title} schließen`);
      close.append(icon('close', 14));
      close.addEventListener('mousedown', (event) => event.stopPropagation());
      close.addEventListener('click', () => tabs.close(tab.id));
      button.append(title, close);
    }
    nav.append(button);
    if (tab.kind === 'home') {
      const divider = document.createElement('div');
      divider.className = 'divider';
      divider.hidden = list.length < 2;
      nav.append(divider);
    }
  }
  if (fresh) {
    const button = document.createElement('button');
    button.className = 'action';
    button.type = 'button';
    button.title = 'Neuer Tab';
    button.setAttribute('aria-label', 'Neuer Tab');
    button.append(icon('add', 16));
    button.addEventListener('click', () => tabs.fresh());
    nav.append(button);
  }
  if (fresh && freshMenu) {
    // Beside „+“: a new tab on another app of the window's (Sender).
    const button = document.createElement('button');
    button.className = 'action more';
    button.type = 'button';
    button.title = 'Neuer Tab mit …';
    button.setAttribute('aria-label', 'Neuer Tab mit …');
    button.setAttribute('aria-haspopup', 'menu');
    button.append(icon('expandMore', 16));
    button.addEventListener('click', () => {
      const box = button.getBoundingClientRect();
      tabs.freshMenu(box.left, box.bottom + 4);
    });
    nav.append(button);
  }
}

// Files dragged out of a page (apps/web/src/features/cloud/lib/drag.ts): a tab takes them into
// its folder; held over a tab a moment, the tab comes to the front – so files from the desktop
// find their way too.
const NODES_DRAG = 'application/x-cloud-nodes';
let springTab = null;
let springTimer = null;
const spring = (element) => {
  if (element === springTab) return;
  clearTimeout(springTimer);
  springTab?.removeAttribute('data-over');
  springTab = element;
  if (!element) return;
  element.setAttribute('data-over', '');
  const id = Number(element.dataset.id);
  springTimer = setTimeout(() => tabs.select(id), 700);
};
nav.addEventListener('dragover', (event) => {
  const element = event.target.closest?.('.tab') ?? null;
  const types = event.dataTransfer.types;
  if (!shown?.split || !element || !(types.includes(NODES_DRAG) || types.includes('Files'))) {
    return spring(null);
  }
  spring(element);
  if (!types.includes(NODES_DRAG)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
});
nav.addEventListener('dragleave', (event) => {
  if (!nav.contains(event.relatedTarget)) spring(null);
});
nav.addEventListener('drop', (event) => {
  const element = event.target.closest?.('.tab') ?? null;
  spring(null);
  const carried = event.dataTransfer.getData(NODES_DRAG);
  if (!element || !carried) return;
  event.preventDefault();
  tabs.drop(Number(element.dataset.id), carried);
});

// Nothing let go on the bar may open in it (a file from the Finder, a link).
for (const name of ['dragover', 'drop']) {
  document.addEventListener(name, (event) => {
    if (!event.defaultPrevented) event.preventDefault();
  });
}

tabs.onState(render);
