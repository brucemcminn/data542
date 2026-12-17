/* data542.com/chat
   Sends a question to the data542-chat Lambda and shows the answer as it arrives, one JSON
   object per line. Everything from the server goes in as text (textContent), never as HTML. */

(function () {
  'use strict';

  // Locally, tests/dev_server.py in the data542-chat repo passes questions on to the live chat.
  const ENDPOINT = location.hostname === 'localhost' ? '/ask'
    : 'https://oxnxfifneyi3etobbwxcwjvem40pcpfh.lambda-url.us-west-2.on.aws/ask';
  const PLATFORM_DIAGRAM = '../data542-current-architecture.svg?v=20261215';
  const CONTACT = 'bruce@data542.com';
  const MAX_LENGTH = 500;
  const GIVE_UP_AFTER = 120000;
  const UNREACHABLE = 'The chat is busy or can\'t be reached right now. Please try again in a minute.';
  const CUT_OFF = 'The connection dropped before the answer finished. Please try again.';

  const byId = id => document.getElementById(id);
  const form = byId('form'), box = byId('question'), label = byId('question-label'), ask = byId('ask'),
        fresh = byId('fresh'), left = byId('left'), turns = byId('turns'), examples = byId('examples');

  let conversation = null;   // set by the server after the first answer
  let busy = false;
  let full = false;          // this conversation has no questions left
  let outOfQuestions = false;  // for today, as of the latest reply
  let leftNote = '';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function refresh() {
    const typed = box.value.length;
    ask.disabled = busy || full || !box.value.trim();
    ask.textContent = busy ? 'Answering' : 'Ask';
    fresh.hidden = busy || !turns.childElementCount;
    examples.hidden = turns.childElementCount > 0;
    box.disabled = full;
    label.textContent = conversation ? 'Ask a follow-up' : 'Your question';
    left.textContent = typed > MAX_LENGTH - 100 ? (MAX_LENGTH - typed) + ' characters left' : leftNote;
  }

  /* ── one question and its answer ── */
  function addTurn(question) {
    const turn = el('article', 'turn');
    const status = el('p', 'turn-status');
    const stage = el('span'), clock = el('span');
    stage.setAttribute('role', 'status');
    clock.setAttribute('aria-hidden', 'true');
    status.append(stage, clock);
    const answer = el('p', 'turn-answer');
    const data = el('details', 'turn-data');
    const summary = el('summary');
    data.append(summary);
    turn.append(el('p', 'turn-question', question), status, answer);
    turns.append(turn);

    const started = Date.now();
    const timer = setInterval(() => {
      clock.textContent = ', ' + Math.round((Date.now() - started) / 1000) + ' seconds';
    }, 1000);
    let queries = 0;

    return {
      show() { turn.scrollIntoView({ block: 'start' }); },
      status(text) { stage.textContent = text; },
      text(text) { answer.textContent += text; },
      reset() { answer.textContent = ''; },
      query(event) {
        queries += 1;
        data.append(queryView(event));
        summary.textContent = 'SQL and data' + (queries === 1 ? '' : ' (' + queries + ' queries)');
      },
      picture(event) {
        // A corrected drawing replaces the first one.
        turn.querySelectorAll('figure').forEach(figure => { if (figure.dataset.type === event.type) figure.remove(); });
        turn.insertBefore(pictureView(event), answer);
      },
      finish() {
        clearInterval(timer);
        status.hidden = true;
        if (queries) turn.append(data);
      },
      fail(message) {
        clearInterval(timer);
        status.hidden = true;
        answer.textContent = '';   // an unfinished answer could mislead
        turn.querySelectorAll('figure').forEach(figure => figure.remove());
        const error = el('p', 'turn-error', message);
        error.setAttribute('role', 'alert');
        turn.append(error);
      },
      limit(message) {
        // Out of questions for the day, so offer a way to get more.
        const note = el('p', 'turn-more', message), link = el('a', '', CONTACT);
        link.href = 'mailto:' + CONTACT + '?subject=' + encodeURIComponent('More questions on data542.com/chat');
        note.append('Thank you for being so curious! If you\'d like to ask more today, email Bruce, who runs this site, at ',
          link, '. Extra questions are often possible. A reply may come soon or take a little longer, depending on the day.');
        turn.append(note);
      }
    };
  }

  // A drawing is shown as an image, so the browser won't run or load anything inside it.
  function pictureView(event) {
    const figure = el('figure', 'turn-picture'), frame = el('div', 'diagram'), image = el('img');
    const caption = el('figcaption', 'turn-note');
    figure.dataset.type = event.type;
    frame.tabIndex = 0;
    if (event.type === 'platform_diagram') {
      image.src = PLATFORM_DIAGRAM;
      image.alt = 'The data542 platform: weather, market, and exchange-rate data flow through scheduled AWS jobs ' +
        'into S3, then through CloudFront to Power BI and this site.';
      const link = el('a', '', 'Open it full size');
      link.href = PLATFORM_DIAGRAM;
      link.target = '_blank';
      caption.append('The platform diagram from this site. ', link);
    } else {
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(event.svg);
      image.alt = event.description;
      caption.textContent = event.title.replace(/\.$/, '') + '. Drawn by Claude.';
    }
    frame.append(image);
    figure.append(frame, caption);
    return figure;
  }

  function queryView(event) {
    const view = el('div', 'turn-query');
    view.append(el('pre', '', event.sql));
    if (!event.rows.length) {
      view.append(el('p', 'turn-note', 'No rows matched.'));
      return view;
    }
    const table = el('table'), head = el('tr');
    event.columns.forEach(name => {
      const cell = el('th', '', name);
      cell.scope = 'col';
      head.append(cell);
    });
    const thead = el('thead'), tbody = el('tbody');
    thead.append(head);
    event.rows.forEach(row => {
      const line = el('tr');
      row.forEach(value => line.append(el('td', typeof value === 'number' ? 'number' : '', show(value))));
      tbody.append(line);
    });
    table.append(thead, tbody);
    const scroller = el('div', 'turn-table');
    scroller.tabIndex = 0;
    scroller.setAttribute('role', 'region');
    scroller.setAttribute('aria-label', 'Query result');
    scroller.append(table);
    view.append(scroller);
    if (event.truncated) view.append(el('p', 'turn-note', 'First ' + event.rows.length + ' rows. There are more.'));
    return view;
  }

  function show(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value).replace(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/, '$1 $2');
  }

  function withReset(problem) {
    if (!problem.resets_at) return problem.message;
    const reset = new Date(problem.resets_at);
    const time = reset.getHours() + reset.getMinutes() === 0 ? 'midnight'
      : reset.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return problem.message + ' You can ask again after ' + time + ', your time.';
  }

  /* ── sending a question ── */
  async function* lines(body) {
    const reader = body.getReader(), decoder = new TextDecoder();
    let waiting = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      waiting += decoder.decode(value, { stream: true });
      const parts = waiting.split('\n');
      waiting = parts.pop();
      for (const part of parts) if (part) yield JSON.parse(part);
    }
  }

  // Returns null when the answer is complete, or a message that explains what went wrong.
  async function send(question, turn) {
    // The daily question limit starts over at midnight where the visitor is.
    const body = { question, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone };
    if (conversation) body.conversation_id = conversation;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), GIVE_UP_AFTER);
    let answering = false;
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
        signal: abort.signal, referrerPolicy: 'origin'
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        if (!problem || !problem.message) return UNREACHABLE;
        if (problem.code === 'conversation_gone') conversation = null;
        if (problem.code === 'conversation_full') full = true;
        if (problem.code === 'visitor_limit') outOfQuestions = true;
        return withReset(problem);
      }
      answering = true;
      for await (const event of lines(response.body)) {
        if (event.type === 'status') turn.status(event.text);
        else if (event.type === 'text') turn.text(event.text);
        else if (event.type === 'reset') turn.reset();
        else if (event.type === 'query') turn.query(event);
        else if (event.type === 'drawing' || event.type === 'platform_diagram') turn.picture(event);
        else if (event.type === 'error') return withReset(event);
        else if (event.type === 'done') {
          conversation = event.conversation_id;
          full = event.questions_left_here === 0;
          const today = event.questions_left_today;
          outOfQuestions = today === 0;
          leftNote = full && today ? 'This conversation is full. Start a new one to keep asking.'
            : today + (today === 1 ? ' question' : ' questions') + ' left today';
          return null;
        }
      }
      return CUT_OFF;
    } catch (error) {
      return answering ? CUT_OFF : UNREACHABLE;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function submit() {
    const question = box.value.trim();
    if (busy || full || !question) return;
    busy = true;
    const turn = addTurn(question);
    turn.status('Starting up');
    box.value = '';
    refresh();
    turn.show();
    outOfQuestions = false;
    const problem = await send(question, turn);
    busy = false;
    if (problem) {
      turn.fail(problem);
      if (!box.value) box.value = question;   // ready to try again
    } else {
      turn.finish();
    }
    if (outOfQuestions) {
      turn.limit(problem ? '' : 'That was your last question for today. You can ask again after midnight. ');
    }
    refresh();
    // On a phone, focusing the box would open the keyboard over the answer.
    if (!full && matchMedia('(pointer: fine)').matches) box.focus({ preventScroll: true });
  }

  form.addEventListener('submit', event => { event.preventDefault(); submit(); });
  box.addEventListener('input', refresh);
  box.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); submit(); }
  });
  examples.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
    box.value = button.textContent;
    submit();
  }));
  fresh.addEventListener('click', () => {
    conversation = null;
    full = false;
    turns.replaceChildren();
    if (leftNote.startsWith('This conversation')) leftNote = '';
    refresh();
    box.focus();
  });
  refresh();
})();
