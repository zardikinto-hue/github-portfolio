(() => {
  'use strict';
  const initialState = () => ({ tick: 0, nextDue: 0, paused: false, remaining: null, health: 'unknown', failures: 0, observation: null, lastSuccess: null, history: [] });
  let state = initialState();
  const maxHistory = 12;
  const byId = (id) => document.querySelector(`#${id}`);
  const due = () => !state.paused && state.nextDue !== null && state.tick >= state.nextDue;
  const addHistory = (message, tick = state.tick) => { state.history.unshift({ message, tick }); state.history = state.history.slice(0, maxHistory); };
  const setStatus = (message) => { byId('policy-status').textContent = message; };
  function render() {
    byId('tick').textContent = state.tick;
    byId('next-due').textContent = state.nextDue === null ? 'paused' : state.nextDue;
    byId('health').textContent = state.health;
    byId('failures').textContent = state.failures;
    byId('observation').textContent = state.observation ?? '—';
    byId('last-success').textContent = state.lastSuccess ?? '—';
    byId('schedule').textContent = state.paused ? 'paused' : due() ? 'due now' : 'waiting';
    byId('event-count').textContent = `${state.history.length} ${state.history.length === 1 ? 'event' : 'events'}`;
    const list = byId('event-list');
    list.replaceChildren();
    if (!state.history.length) {
      const empty = document.createElement('li');
      empty.className = 'empty-event';
      empty.textContent = 'No transitions yet. Try a failure at tick 0.';
      list.append(empty);
    } else state.history.forEach((entry) => {
      const item = document.createElement('li');
      const tick = document.createElement('span');
      tick.textContent = `t${entry.tick}`;
      item.append(tick, document.createTextNode(entry.message));
      list.append(item);
    });
    byId('pause').disabled = state.paused || state.nextDue === null;
    byId('resume').disabled = !state.paused;
    byId('success-ready').disabled = !due();
    byId('success-changed').disabled = !due();
    byId('failure').disabled = !due();
  }
  function advance(amount = 1) {
    state.tick += amount;
    addHistory(`clock advanced to ${state.tick}`);
    setStatus(state.paused ? `Paused at tick ${state.tick}.` : due() ? `Due at tick ${state.tick}.` : `Waiting for tick ${state.nextDue}.`);
    render();
  }
  function recordFailure() {
    if (!due()) { setStatus(`Attempt rejected: next due at tick ${state.nextDue ?? 'resume'}.`); return; }
    state.failures = Math.min(state.failures + 1, 32);
    state.health = 'unhealthy';
    const delay = Math.min(3 * (2 ** Math.min(state.failures - 1, 3)), 24);
    state.nextDue = state.tick + delay;
    addHistory(`failure recorded; next due at ${state.nextDue}`);
    setStatus(`Failure recorded. Backoff is ${delay} ticks.`);
    render();
  }
  function recordSuccess(value) {
    if (!due()) { setStatus(`Attempt rejected: next due at tick ${state.nextDue ?? 'resume'}.`); return; }
    const changed = state.observation !== value;
    state.observation = value;
    state.lastSuccess = state.tick;
    state.health = 'healthy';
    state.failures = 0;
    state.nextDue = state.tick + 3;
    addHistory(changed ? `observation changed to ${value}` : `repeated observation: ${value}`);
    setStatus(changed ? 'Success recorded and change event emitted.' : 'Success recorded without a duplicate change event.');
    render();
  }
  function pause() {
    if (state.paused || state.nextDue === null) return;
    state.remaining = Math.max(0, state.nextDue - state.tick);
    state.nextDue = null;
    state.paused = true;
    addHistory(`paused with ${state.remaining} ticks remaining`);
    setStatus('Schedule paused. The clock can still move without attempts.');
    render();
  }
  function resume() {
    if (!state.paused) return;
    state.nextDue = state.tick + state.remaining;
    state.remaining = null;
    state.paused = false;
    addHistory(`resumed; next due at ${state.nextDue}`);
    setStatus(`Schedule resumed. Next due at tick ${state.nextDue}.`);
    render();
  }
  byId('advance').addEventListener('click', () => advance());
  byId('advance-due').addEventListener('click', () => advance(Math.max(0, (state.nextDue ?? state.tick) - state.tick)));
  byId('failure').addEventListener('click', recordFailure);
  byId('success-ready').addEventListener('click', () => recordSuccess('ready'));
  byId('success-changed').addEventListener('click', () => recordSuccess('changed'));
  byId('pause').addEventListener('click', pause);
  byId('resume').addEventListener('click', resume);
  byId('reset').addEventListener('click', () => { state = initialState(); setStatus('Ready at tick 0.'); render(); });
  render();
})();
