/* Wearly shell: navigation and start-up. */
(function () {
  'use strict';
  const W = window.W, h = W.ui.h;
  const NAV = [['home','Home','home'],['closet','Closet','hanger'],['add','Add','plus'],['wear','Wear log','check'],['tryon','Try-on','body'],['planner','Planner','cal'],['stylist','Stylist','spark'],['trips','Friends','users'],['settings','Privacy','lock']];
  const LONG = { closet:'My closet', add:'Add item', wear:'Wear log and laundry', tryon:'Try-on', planner:'Planner and goals', stylist:'AI stylist', trips:'Trips and friends', settings:'Privacy and data' };
  const fill = (el, long) => NAV.forEach((n) => el.appendChild(h('a', { href: '#' + n[0] }, W.ui.icon(n[2], long ? 20 : 22), h('span', {}, long ? (LONG[n[0]] || n[1]) : n[1]))));
  fill(document.getElementById('nav'), true);
  /* phone: five main tabs plus a More menu for the rest */
  const tabs = document.getElementById('tabs'); const MAIN = ['home','closet','add','wear','stylist'];
  NAV.filter((n) => MAIN.includes(n[0])).forEach((n) => tabs.appendChild(h('a', { href: '#' + n[0] }, W.ui.icon(n[2], 22), h('span', {}, n[1]))));
  tabs.appendChild(h('button', { type: 'button', 'aria-haspopup': 'dialog', onclick: () => { const m = W.ui.modal({ title: 'More', body: h('div', { class: 'col' }, NAV.filter((n) => !MAIN.includes(n[0])).map((n) => h('a', { class: 'btn', href: '#' + n[0], style: { justifyContent: 'flex-start' }, onclick: () => m.close() }, W.ui.icon(n[2], 20), LONG[n[0]] || n[1]))) }); } }, W.ui.icon('next', 22), h('span', {}, 'More')));
  window.addEventListener('hashchange', W.render);
  document.addEventListener('click', (e) => { const l = e.target.closest && e.target.closest('#nav a, #tabs a'); if (l && l.getAttribute('href') === (location.hash || '#home')) W.render(); });
  W.boot().catch((e) => console.error('boot', e)).then(() => {
    const p = W.store.profile(); document.getElementById('whoami').textContent = (p.name || W.userName || 'My wardrobe') + (W.caps.db ? '' : ' · saved on this device');
    W.render();
    if (W.store.loadFailed().length) { const main = document.getElementById('main'); main.insertBefore(h('div', { class: 'card', role: 'alert' }, h('h2', {}, 'Some of your data did not load'), h('p', { class: 'muted' }, 'Nothing is lost, but changes are paused so nothing gets overwritten. Check your connection and reload.'), h('div', {}, W.ui.btn('Reload', () => location.reload(), { primary: true }))), main.firstChild); }
  });
})();
