import { VOICES } from './audio/interactive-music.js?v=16';

export function setupInteractions({ scene, music, sun, moon, phaseDurations, canInteract, durationChanged }) {
  const field = document.querySelector('#star-field');
  const counter = document.querySelector('#star-count');
  const clearButton = document.querySelector('#clear-sky');
  const instrumentSelect = document.querySelector('#star-instrument');
  const status = document.querySelector('#sky-hint');
  let stars = [], nextId = 0, drag = null;
  const horizon = () => innerWidth <= 700 ? .78 : .823913;
  const point = event => {
    const rect = scene.getBoundingClientRect();
    return { x: Math.max(.03, Math.min(.97, (event.clientX - rect.left) / rect.width)), y: Math.max(.15, Math.min(horizon() - .04, (event.clientY - rect.top) / rect.height)) };
  };
  function sync() { music.setStars(stars); counter.textContent = `${stars.length} / 7`; clearButton.disabled = !stars.length; }
  function position(star, element) { element.style.left = `${star.x * 100}%`; element.style.top = `${star.y * 100}%`; }
  function remove(id) { stars = stars.filter(s => s.id !== id); document.getElementById(`star-${id}`)?.remove(); sync(); }
  function clear() { stars = []; field.replaceChildren(); music.clearStars(); sync(); }
  function add(event) {
    if (!canInteract() || event.target !== scene && event.target !== field) return;
    if (event.clientY / scene.clientHeight > horizon() - .025 || event.clientY / scene.clientHeight < .17) return;
    if (stars.length >= 7) { status.textContent = 'Семь звёзд на небе. Передвинь их или очисти небо.'; return; }
    const star = { id: ++nextId, ...point(event), instrument: instrumentSelect.value };
    stars.push(star);
    const el = document.createElement('button');
    el.className = 'music-star'; el.id = `star-${star.id}`; el.type = 'button';
    el.dataset.instrument = star.instrument;
    el.setAttribute('aria-label', `Звезда ${star.id}. Стрелки — переместить, Delete — удалить`);
    el.innerHTML = '<span aria-hidden="true">✦</span>';
    position(star, el); field.append(el);
    el.addEventListener('pointerdown', e => {
      if (!canInteract()) return;
      e.stopPropagation(); el.setPointerCapture(e.pointerId);
      drag = { id: star.id, startX: e.clientX, startY: e.clientY, moved: false };
    });
    el.addEventListener('pointermove', e => {
      if (drag?.id !== star.id || !canInteract()) return;
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 5) drag.moved = true;
      if (drag.moved) { Object.assign(star, point(e)); position(star, el); sync(); }
    });
    el.addEventListener('pointerup', e => {
      if (drag?.id !== star.id) return;
      e.stopPropagation(); const moved = drag.moved; drag = null;
      if (!moved && canInteract()) remove(star.id);
    });
    el.addEventListener('pointercancel', () => { drag = null; });
    el.addEventListener('keydown', e => {
      if (!canInteract()) return;
      if (['Delete', 'Backspace', 'Enter', ' '].includes(e.key)) { e.preventDefault(); remove(star.id); return; }
      if (!e.key.startsWith('Arrow')) return;
      e.preventDefault();
      star.x = Math.max(.03, Math.min(.97, star.x + (e.key === 'ArrowRight' ? .0625 : e.key === 'ArrowLeft' ? -.0625 : 0)));
      star.y = Math.max(.15, Math.min(horizon() - .04, star.y + (e.key === 'ArrowDown' ? .06 : e.key === 'ArrowUp' ? -.06 : 0)));
      position(star, el); sync();
    });
    status.textContent = 'Звёзды звучат по кругу. Повторное нажатие удаляет звезду.';
    sync();
  }
  scene.addEventListener('pointerup', add);
  clearButton.addEventListener('click', () => { if (canInteract()) clear(); });
  music.onStarPulse = id => {
    const el = document.getElementById(`star-${id}`);
    if (el) el.animate([{ transform: 'translate(-50%, -50%) scale(1.7)', filter: 'drop-shadow(0 0 14px currentColor)' }, { transform: 'translate(-50%, -50%) scale(1)', filter: 'drop-shadow(0 0 3px currentColor)' }], { duration: 650 });
  };

  const pinned = new Map();
  const describeSky = (x, y, pending = true) => {
    const rhythm = ['редкий', 'размеренный', 'подвижный'][Math.min(2, Math.floor(x * 3))];
    const register = ['низкий', 'средний', 'высокий'][Math.min(2, Math.floor((1 - y) * 3))];
    status.textContent = `Ритм: ${rhythm} · регистр: ${register}${pending ? ' · с ближайшего такта' : ''}`;
  };
  music.onSkyApplied = sky => describeSky(sky.density, 1 - sky.brightness, false);
  function placeBody(body, position) {
    body.style.left = `${position.x * 100}%`;
    body.style.top = `${position.y * 100}%`;
  }
  function changeBody(body, position) {
    pinned.set(body, position);
    placeBody(body, position);
    const x = Math.max(0, Math.min(1, (position.x - .03) / .94));
    const y = Math.max(0, Math.min(1, (position.y - .15) / (horizon() - .19)));
    music.setSky(x, y);
    body.setAttribute('aria-valuenow', Math.round(x * 100));
    body.setAttribute('aria-valuetext', `Ритм ${Math.round(x * 100)}%, регистр ${Math.round((1 - y) * 100)}%`);
    describeSky(x, y);
  }
  for (const body of [sun, moon]) {
    let moving = false;
    body.addEventListener('pointerdown', event => {
      if (!canInteract()) return;
      event.stopPropagation(); moving = true; body.classList.remove('is-returning'); body.setPointerCapture(event.pointerId);
    });
    body.addEventListener('pointermove', event => {
      if (!moving || !canInteract()) return;
      changeBody(body, point(event));
    });
    function release(event) { event.stopPropagation(); moving = false; }
    body.addEventListener('pointerup', release); body.addEventListener('pointercancel', release);
    body.addEventListener('keydown', event => {
      if (!canInteract() || !event.key.startsWith('Arrow')) return;
      event.preventDefault();
      const position = pinned.get(body) ?? { x: parseFloat(body.style.left) / 100, y: parseFloat(body.style.top) / 100 };
      changeBody(body, {
        x: Math.max(.03, Math.min(.97, position.x + (event.key === 'ArrowRight' ? .08 : event.key === 'ArrowLeft' ? -.08 : 0))),
        y: Math.max(.15, Math.min(horizon() - .04, position.y + (event.key === 'ArrowDown' ? .08 : event.key === 'ArrowUp' ? -.08 : 0))),
      });
    });
  }

  const durationControls = document.querySelector('#duration-controls');
  const names = { evening: 'Вечер', night: 'Ночь', morning: 'Утро', day: 'День' };
  for (const [id, label] of Object.entries(names)) {
    const row = document.createElement('label'); row.className = 'setting';
    row.innerHTML = `${label}<span><input type="number" min="10" max="1800" step="10" value="${phaseDurations[id] / 1000}" aria-label="${label}: длительность в секундах"> сек.</span>`;
    row.querySelector('input').addEventListener('change', e => {
      const seconds = Math.round(Math.max(10, Math.min(1800, Number(e.target.value) || 90)));
      const before = phaseDurations[id]; phaseDurations[id] = seconds * 1000; e.target.value = seconds;
      durationChanged(id, before, phaseDurations[id]);
    }); durationControls.append(row);
  }
  document.querySelector('#star-level').addEventListener('input', e => music.starLevel.volume.rampTo(Number(e.target.value), .15));
  const voiceSelect = document.querySelector('#voice-select');
  for (const [id, label] of Object.entries(VOICES)) voiceSelect.add(new Option(label, id));
  const specifications = [
    ['level', 'Громкость относительно темы', -24, 6, 1, ' дБ'],
    ['cutoff', 'Яркость фильтра', .2, 3, .05, '×'],
    ['reverb', 'Добавить пространства', -.2, .4, .01, ''],
    ['delay', 'Добавить эха', -.1, .4, .01, ''],
    ['attack', 'Длина атаки', .3, 5, .1, '×'],
    ['release', 'Длина затухания', .3, 4, .1, '×'],
  ];
  function renderVoice() {
    const id = voiceSelect.value, values = music.overrides[id], holder = document.querySelector('#voice-controls'); holder.replaceChildren();
    const toggle = document.createElement('label'); toggle.className = 'setting voice-toggle';
    toggle.innerHTML = 'Голос включён<input type="checkbox">'; toggle.querySelector('input').checked = values.enabled;
    toggle.querySelector('input').addEventListener('change', e => music.setVoice(id, 'enabled', e.target.checked)); holder.append(toggle);
    for (const [key,label,min,max,step,unit] of specifications) {
      if (id === 'pulse' && ['delay','attack'].includes(key) || id === 'pad' && key === 'delay') continue;
      const row = document.createElement('label'); row.className = 'setting';
      row.innerHTML = `<span>${label} <output>${values[key]}${unit}</output></span><input type="range" aria-label="${label}" min="${min}" max="${max}" step="${step}" value="${values[key]}">`;
      row.querySelector('input').addEventListener('input', e => { const value = Number(e.target.value); row.querySelector('output').value = `${value}${unit}`; music.setVoice(id, key, value); }); holder.append(row);
    }
  }
  renderVoice(); voiceSelect.addEventListener('change', renderVoice);
  document.querySelector('#reset-voice').addEventListener('click', () => { music.resetVoice(voiceSelect.value); renderVoice(); });
  const tabs = [...document.querySelectorAll('[data-tab]')];
  tabs.forEach(tab => tab.addEventListener('click', () => {
    tabs.forEach(other => other.setAttribute('aria-selected', String(other === tab)));
    document.querySelector('#settings-time').hidden = tab.dataset.tab !== 'time';
    document.querySelector('#settings-voices').hidden = tab.dataset.tab !== 'voices';
  }));
  sync();
  return { clear, resetSky() { pinned.clear(); music.resetSky(); status.textContent = 'Нажми на небо — оставь звезду. Потяни светило — измени музыку.'; }, restorePositions() { for (const [body, position] of pinned) { position.y = Math.min(position.y, horizon() - .04); placeBody(body, position); } }, updateFade(amount) { field.style.opacity = Math.max(.1, amount); } };
}
