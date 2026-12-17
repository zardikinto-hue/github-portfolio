(() => {
  'use strict';
  const tracks = [
    { id: 101, title: 'Soft Signal', artist: 'Northbound' },
    { id: 102, title: 'Blue Hour', artist: 'Daylight Club' },
    { id: 103, title: 'Open Road', artist: 'Low Tide' },
    { id: 104, title: 'Small Satellites', artist: 'Northbound' },
    { id: 105, title: 'Quiet Rooms', artist: 'Field Notes' },
  ];
  let order = tracks.map((_, index) => index);
  let cursor = null;
  let repeat = 'off';
  let shuffled = false;
  let imported = new Set([101, 103]);
  const local = new Set();
  const excluded = new Set();
  const byId = (id) => document.querySelector(`#${id}`);
  const currentTrack = () => cursor === null ? null : tracks[order[cursor]];
  const favorites = () => new Set([...new Set([...imported, ...local])].filter((id) => !excluded.has(id)));
  const setMessage = (message) => { byId('queue-message').textContent = message; };
  function randomBelow(seed) {
    let state = BigInt(seed);
    return (length) => {
      const bound = BigInt(length);
      const threshold = BigInt.asUintN(64, -bound) % bound;
      for (;;) {
        state = BigInt.asUintN(64, state + 0x9e3779b97f4a7c15n);
        let value = state;
        value = BigInt.asUintN(64, (value ^ (value >> 30n)) * 0xbf58476d1ce4e5b9n);
        value = BigInt.asUintN(64, (value ^ (value >> 27n)) * 0x94d049bb133111ebn);
        value ^= value >> 31n;
        if (value >= threshold) return Number(value % bound);
      }
    };
  }
  function shuffle(seed) {
    const playedEnd = cursor === null ? 0 : cursor + 1;
    const played = new Set(order.slice(0, playedEnd));
    const next = tracks.map((_, index) => index).filter((index) => !played.has(index));
    const below = randomBelow(seed);
    for (let index = next.length - 1; index > 0; index -= 1) {
      const other = below(index + 1);
      [next[index], next[other]] = [next[other], next[index]];
    }
    order = order.slice(0, playedEnd).concat(next);
    shuffled = true;
  }
  function render() {
    const focusedTrack = document.activeElement?.dataset.trackId;
    const current = currentTrack();
    byId('current-label').textContent = current ? current.title : 'Nothing selected';
    byId('queue-status').textContent = current ? `${current.artist} · ${repeat} · ${shuffled ? 'shuffled' : 'in order'}` : 'ready for a first track';
    const list = byId('track-list');
    list.replaceChildren();
    order.forEach((trackIndex, position) => {
      const track = tracks[trackIndex];
      const item = document.createElement('li');
      item.classList.toggle('is-current', position === cursor);
      const number = document.createElement('span'); number.className = 'track-number'; number.textContent = String(position + 1).padStart(2, '0');
      const button = document.createElement('button'); button.type = 'button'; button.dataset.trackId = String(track.id); button.setAttribute('aria-label', `Select ${track.title}`);
      if (position === cursor) button.setAttribute('aria-current', 'true');
      const name = document.createElement('span'); name.className = 'track-name';
      const title = document.createElement('strong'); title.textContent = track.title;
      const artist = document.createElement('small'); artist.textContent = track.artist;
      name.append(title, artist); button.append(name); button.addEventListener('click', () => { cursor = position; setMessage(`Selected ${track.title}.`); render(); });
      const state = document.createElement('span'); state.className = 'track-state'; state.textContent = position === cursor ? 'current' : '';
      item.append(number, button, state); list.append(item);
    });
    if (focusedTrack) list.querySelector(`[data-track-id="${focusedTrack}"]`)?.focus({ preventScroll: true });
    const saved = [...favorites()].sort((a, b) => a - b).map((id) => tracks.find((track) => track.id === id)?.title).filter(Boolean);
    byId('favorite-count').textContent = `${saved.length} saved`;
    byId('favorite-list').textContent = saved.length ? saved.join(' · ') : 'No favorites in this session.';
    byId('toggle-favorite').disabled = !current;
    byId('toggle-favorite').setAttribute('aria-pressed', String(!!current && favorites().has(current.id)));
  }
  function next() {
    const length = order.length;
    if (!length) return;
    if (cursor === null) cursor = 0;
    else if (repeat !== 'one') {
      if (cursor + 1 < length) cursor += 1;
      else if (repeat === 'all') cursor = 0;
      else { setMessage('Reached the end. Enable Repeat all to wrap.'); render(); return; }
    }
    setMessage(`Now selected: ${currentTrack().title}.`); render();
  }
  function previous() {
    if (cursor === null || cursor === 0 && repeat === 'off') { setMessage('There is no previous track in this mode.'); return; }
    if (repeat !== 'one') cursor = cursor === 0 ? order.length - 1 : cursor - 1;
    setMessage(`Now selected: ${currentTrack().title}.`); render();
  }
  byId('next').addEventListener('click', next);
  byId('previous').addEventListener('click', previous);
  byId('repeat-mode').addEventListener('change', (event) => { repeat = event.target.value; setMessage(`Repeat mode: ${repeat}.`); render(); });
  byId('shuffle').addEventListener('click', () => {
    const input = byId('shuffle-seed');
    if (!input.value || !input.checkValidity() || !Number.isInteger(input.valueAsNumber)) {
      setMessage('Enter a whole-number seed from 0 to 4294967295.');
      return;
    }
    shuffle(input.valueAsNumber); setMessage('Upcoming tracks shuffled deterministically.'); render();
  });
  byId('clear-shuffle').addEventListener('click', () => { const id = currentTrack()?.id; order = tracks.map((_, index) => index); cursor = id === undefined ? null : order.findIndex((index) => tracks[index].id === id); shuffled = false; setMessage('Insertion order restored.'); render(); });
  byId('toggle-favorite').addEventListener('click', () => { const current = currentTrack(); if (!current) return; const saved = favorites().has(current.id); if (saved) { local.delete(current.id); excluded.add(current.id); } else { local.add(current.id); excluded.delete(current.id); } setMessage(saved ? `${current.title} removed locally.` : `${current.title} saved locally.`); render(); });
  byId('import-favorites').addEventListener('click', () => { imported = new Set([101, 103, 105]); setMessage('Imported snapshot refreshed. Local additions and exclusions remain.'); render(); });
  render();
})();
