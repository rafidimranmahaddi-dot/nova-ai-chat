/* ============================================================
   Nova AI — application logic (vanilla JavaScript)
   No keys are hardcoded. Everything is stored in localStorage.
   ============================================================ */

(function () {
  'use strict';

  /* ------------------------- Constants ------------------------- */

  const STORAGE = {
    settings: 'nova.settings.v1',
    sessions: 'nova.sessions.v1',
    active: 'nova.activeSession.v1'
  };

  const DEFAULTS = {
    provider: 'gemini',
    geminiKey: '',
    geminiModel: 'gemini-3.8-flash',
    openaiKey: '',
    openaiModel: 'gpt-5.4-mini',
    baseUrl: 'https://api.openai.com/v1',
    systemPrompt: 'You are Nova, a helpful, accurate, and friendly AI assistant. Be concise but thorough, and format answers with Markdown when it improves clarity.',
    theme: 'dark'
  };

  const COPY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>';
  const WARN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>';
  const TRASH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/></svg>';

  /* ------------------------- Utilities ------------------------- */

  const $ = (id) => document.getElementById(id);

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      console.warn('Could not read localStorage key: ' + key, err);
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.warn('Could not write localStorage key: ' + key, err);
    }
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let toastTimer = null;
  function showToast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function formatDate(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const sameDay = (a, b) => a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (sameDay(date, now)) return 'Today';
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (sameDay(date, yesterday)) return 'Yesterday';
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric'
    });
  }

  function scrollToBottom() {
    const area = $('chatArea');
    requestAnimationFrame(() => { area.scrollTop = area.scrollHeight; });
  }

  /* ------------------------- State ------------------------- */

  let settings = Object.assign({}, DEFAULTS, loadJSON(STORAGE.settings, {}));
  let sessions = loadJSON(STORAGE.sessions, []);
  if (!Array.isArray(sessions)) sessions = [];
  sessions = sessions.filter((s) => s && typeof s.id === 'string' && Array.isArray(s.messages));

  let activeSessionId = null;
  let isBusy = false;
  let sidebarOpen = true;

  /* ------------------------- Settings ------------------------- */

  function currentKey() {
    return settings.provider === 'gemini'
      ? String(settings.geminiKey || '').trim()
      : String(settings.openaiKey || '').trim();
  }

  function currentModel() {
    return settings.provider === 'gemini'
      ? String(settings.geminiModel || '').trim()
      : String(settings.openaiModel || '').trim();
  }

  function applyTheme(theme) {
    const isLight = theme === 'light';
    document.documentElement.setAttribute('data-theme', isLight ? 'light' : 'dark');
    $('hljs-dark').disabled = isLight;
    $('hljs-light').disabled = !isLight;
    $('themeToggle').setAttribute('aria-label', isLight ? 'Switch to dark theme' : 'Switch to light theme');
    settings.theme = isLight ? 'light' : 'dark';
    saveJSON(STORAGE.settings, settings);
  }

  function updateProviderPill() {
    const isGemini = settings.provider === 'gemini';
    $('providerName').textContent = isGemini ? 'Gemini' : 'OpenAI-compatible';
  }

  function updateProviderFields() {
    const provider = $('providerSelect').value;
    document.querySelectorAll('.provider-fields').forEach((group) => {
      group.hidden = group.dataset.provider !== provider;
    });
  }

  function fillSettingsForm() {
    $('providerSelect').value = settings.provider;
    $('geminiKey').value = settings.geminiKey || '';
    $('geminiModel').value = settings.geminiModel || DEFAULTS.geminiModel;
    $('openaiKey').value = settings.openaiKey || '';
    $('openaiModel').value = settings.openaiModel || DEFAULTS.openaiModel;
    $('baseUrl').value = settings.baseUrl || DEFAULTS.baseUrl;
    $('systemPrompt').value = settings.systemPrompt || '';
    [$('geminiKey'), $('openaiKey')].forEach((input) => {
      input.type = 'password';
    });
    document.querySelectorAll('.reveal-btn').forEach((btn) => { btn.textContent = 'Show'; });
    updateProviderFields();
  }

  function openSettings() {
    fillSettingsForm();
    $('settingsModal').hidden = false;
    setTimeout(() => $('providerSelect').focus(), 20);
  }

  function closeSettings() {
    $('settingsModal').hidden = true;
  }

  function resetEverything() {
    const confirmed = window.confirm(
      'Reset Nova?\n\nThis clears your saved API keys, settings, and every chat session. This cannot be undone.'
    );
    if (!confirmed) return;
    try {
      localStorage.removeItem(STORAGE.settings);
      localStorage.removeItem(STORAGE.sessions);
      localStorage.removeItem(STORAGE.active);
    } catch (err) {
      console.warn('Could not clear localStorage', err);
    }
    settings = Object.assign({}, DEFAULTS);
    sessions = [];
    activeSessionId = null;
    applyTheme('dark');
    createSession(true);
    renderSessions();
    renderMessages();
    updateProviderPill();
    closeSettings();
    showToast('Settings and chats cleared');
  }

  /* ------------------------- Sessions ------------------------- */

  function newSessionId() {
    return 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function createSession(silent) {
    const session = {
      id: newSessionId(),
      title: 'New chat',
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    sessions.unshift(session);
    activeSessionId = session.id;
    persistSessions();
    if (!silent) {
      renderSessions();
      renderMessages();
      closeMobileSidebar();
      $('messageInput').focus();
    }
    return session;
  }

  function ensureActiveSession() {
    let session = sessions.find((s) => s.id === activeSessionId);
    if (!session) session = sessions[0];
    if (!session) session = createSession(true);
    activeSessionId = session.id;
    return session;
  }

  function persistSessions() {
    saveJSON(STORAGE.sessions, sessions);
    saveJSON(STORAGE.active, activeSessionId);
  }

  function deleteSession(id) {
    const confirmed = window.confirm('Delete this conversation? This cannot be undone.');
    if (!confirmed) return;
    const index = sessions.findIndex((s) => s.id === id);
    if (index === -1) return;
    sessions.splice(index, 1);
    if (activeSessionId === id) {
      activeSessionId = sessions.length ? sessions[0].id : null;
      if (!activeSessionId) createSession(true);
    }
    persistSessions();
    renderSessions();
    renderMessages();
    showToast('Conversation deleted');
  }

  function clearAllChats() {
    if (!sessions.length) {
      showToast('There are no chats to clear');
      return;
    }
    const confirmed = window.confirm('Delete all conversations? This cannot be undone.');
    if (!confirmed) return;
    sessions = [];
    activeSessionId = null;
    createSession(true);
    renderSessions();
    renderMessages();
    showToast('All conversations cleared');
  }

  function renderSessions() {
    const list = $('sessionList');
    list.replaceChildren();

    if (!sessions.length) {
      list.appendChild(createEl('p', 'empty-sessions', 'No conversations yet. Start a new chat to begin.'));
      return;
    }

    sessions.forEach((session) => {
      const item = createEl('div', 'session-item' + (session.id === activeSessionId ? ' active' : ''));

      const select = createEl('button', 'session-select');
      select.type = 'button';
      select.appendChild(createEl('span', 'session-title', session.title || 'New chat'));
      select.appendChild(createEl('span', 'session-date', formatDate(session.updatedAt || session.createdAt)));
      select.addEventListener('click', () => {
        activeSessionId = session.id;
        persistSessions();
        renderSessions();
        renderMessages();
        closeMobileSidebar();
      });

      const remove = createEl('button', 'session-delete');
      remove.type = 'button';
      remove.innerHTML = TRASH_ICON;
      remove.setAttribute('aria-label', 'Delete conversation: ' + (session.title || 'New chat'));
      remove.addEventListener('click', (event) => {
        event.stopPropagation();
        deleteSession(session.id);
      });

      item.append(select, remove);
      list.appendChild(item);
    });
  }

  /* ------------------------- Markdown rendering ------------------------- */

  function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch (err) { copied = false; }
    document.body.removeChild(area);
    return copied;
  }

  function enhanceCodeBlock(pre) {
    const code = pre.querySelector('code');
    if (!code) return;

    const languageClass = Array.from(code.classList).find((name) => name.indexOf('language-') === 0);
    const language = languageClass ? languageClass.slice('language-'.length).toLowerCase() : '';

    if (language) {
      const label = createEl('span', 'code-lang', language);
      pre.appendChild(label);
    }

    const copyButton = createEl('button', 'copy-btn');
    copyButton.type = 'button';
    copyButton.innerHTML = COPY_ICON + '<span>Copy</span>';
    copyButton.addEventListener('click', async () => {
      const snippet = code.textContent;
      let copied = false;
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(snippet);
          copied = true;
        }
      } catch (err) {
        copied = false;
      }
      if (!copied) copied = fallbackCopy(snippet);

      const labelSpan = copyButton.querySelector('span');
      labelSpan.textContent = copied ? 'Copied!' : 'Failed';
      copyButton.classList.toggle('copied', copied);
      clearTimeout(copyButton._resetTimer);
      copyButton._resetTimer = setTimeout(() => {
        labelSpan.textContent = 'Copy';
        copyButton.classList.remove('copied');
      }, 1600);
    });
    pre.appendChild(copyButton);

    if (typeof hljs === 'undefined') return;
    try {
      const source = code.textContent;
      if (language && hljs.getLanguage(language)) {
        code.innerHTML = hljs.highlight(source, { language: language, ignoreIllegals: true }).value;
      } else if (!language && typeof hljs.highlightAuto === 'function') {
        code.innerHTML = hljs.highlightAuto(source).value;
      }
    } catch (err) {
      console.warn('Syntax highlighting skipped:', err);
    }
  }

  function renderMarkdown(text) {
    let html;
    if (typeof marked !== 'undefined' && typeof marked.parse === 'function') {
      html = marked.parse(String(text), { gfm: true, breaks: true });
    } else {
      html = '<p>' + escapeHtml(text).replace(/\n/g, '<br>') + '</p>';
    }

    if (typeof DOMPurify !== 'undefined') {
      html = DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
    }

    const container = document.createElement('div');
    container.className = 'md';
    container.innerHTML = html;

    container.querySelectorAll('a').forEach((anchor) => {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    });
    container.querySelectorAll('pre').forEach(enhanceCodeBlock);
    return container;
  }

  /* ------------------------- Message rendering ------------------------- */

  function buildMessageNode(message) {
    const isUser = message.role === 'user';
    const isError = message.role === 'error';
    const row = createEl('div', 'message ' + (isUser ? 'user' : isError ? 'error' : 'assistant'));

    const avatar = createEl('div', 'avatar ' + (isUser ? 'user-avatar' : 'assistant-avatar'));
    if (isUser) {
      avatar.textContent = 'You';
    } else if (isError) {
      avatar.textContent = '!';
    } else {
      avatar.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5l2.06 5.66L19.7 10.2l-5.64 2.04L12 17.9l-2.06-5.66L4.3 10.2l5.64-2.04L12 2.5z"/></svg>';
    }

    const body = createEl('div', 'message-body');

    if (isError) {
      const card = createEl('div', 'error-card');
      const heading = createEl('div', 'error-heading');
      heading.innerHTML = WARN_ICON;
      heading.appendChild(document.createTextNode(message.errorTitle || 'Something went wrong'));
      card.appendChild(heading);
      card.appendChild(createEl('p', 'error-detail', message.content || 'An unknown error occurred.'));

      const actions = createEl('div', 'error-actions');
      if (message.showSettings) {
        const settingsButton = createEl('button', 'primary-mini', 'Open settings');
        settingsButton.type = 'button';
        settingsButton.addEventListener('click', openSettings);
        actions.appendChild(settingsButton);
      }
      if (message.retry) {
        const retryButton = createEl('button', '', 'Try again');
        retryButton.type = 'button';
        retryButton.addEventListener('click', () => retryLastMessage());
        actions.appendChild(retryButton);
      }
      if (actions.childElementCount) card.appendChild(actions);
      body.appendChild(card);
    } else {
      const bubble = createEl('div', 'bubble');
      const content = isUser
        ? (() => {
            const fragment = document.createDocumentFragment();
            String(message.content).split(/\n{2,}/).forEach((paragraph, index, all) => {
              const p = createEl('p');
              paragraph.split('\n').forEach((line, lineIndex) => {
                if (lineIndex) p.appendChild(document.createElement('br'));
                p.appendChild(document.createTextNode(line));
              });
              fragment.appendChild(p);
              if (index < all.length - 1) fragment.appendChild(document.createElement('br'));
            });
            return fragment;
          })()
        : renderMarkdown(message.content);
      bubble.appendChild(content);
      body.appendChild(bubble);
    }

    row.append(avatar, body);
    return row;
  }

  function renderMessages() {
    const container = $('messages');
    container.replaceChildren();

    const session = ensureActiveSession();
    session.messages.forEach((message) => container.appendChild(buildMessageNode(message)));

    $('welcome').hidden = session.messages.length > 0 || isBusy;
    $('chatTitle').textContent = session.title || 'New chat';
    scrollToBottom();
  }

  /* ------------------------- API layer ------------------------- */

  function makeError(title, detail, code, showSettings, canRetry) {
    const error = new Error(detail);
    error.errorTitle = title;
    error.detail = detail;
    error.code = code;
    error.showSettings = Boolean(showSettings);
    error.canRetry = canRetry !== false;
    return error;
  }

  function errorFromResponse(status, data, provider) {
    let raw = '';
    if (provider === 'gemini') {
      raw = (data && data.error && (data.error.message || data.error.status)) || '';
      if (!raw && data && data.error) {
        try { raw = JSON.stringify(data.error); } catch (err) { raw = ''; }
      }
    } else {
      raw = (data && data.error && data.error.message) || (data && data.message) || '';
      if (!raw && data) {
        try { raw = JSON.stringify(data); } catch (err) { raw = ''; }
      }
    }
    raw = String(raw || '').trim();
    const lower = raw.toLowerCase();

    if (status === 400 || status === 401 || status === 403 ||
        lower.includes('api key') || lower.includes('api_key') ||
        lower.includes('unauthorized') || lower.includes('permission denied') ||
        lower.includes('authentication')) {
      return makeError(
        'API key problem',
        raw ? 'The provider rejected the request: ' + raw + ' Check the key in Settings.' : 'The API key is missing, invalid, or lacks permission for this model. Check it in Settings.',
        'INVALID_KEY', true, false
      );
    }
    if (status === 404 || lower.includes('not found') || lower.includes('model') && lower.includes('does not exist')) {
      return makeError(
        'Model not found',
        'The model "' + currentModel() + '" was not found. Check the model name in Settings.' + (raw ? ' Provider said: ' + raw : ''),
        'MODEL_NOT_FOUND', true, false
      );
    }
    if (status === 429 || lower.includes('quota') || lower.includes('rate limit') ||
        lower.includes('resource_exhausted') || lower.includes('too many requests')) {
      return makeError(
        'Quota or rate limit reached',
        raw || 'You have hit a usage limit or sent requests too quickly. Wait a moment and try again, or check your provider billing.',
        'QUOTA', false, true
      );
    }
    if (status >= 500) {
      return makeError('Provider server error', raw || 'The AI provider is temporarily unavailable (HTTP ' + status + '). Try again shortly.', 'SERVER', false, true);
    }
    return makeError('Request failed', raw || 'The provider returned HTTP ' + status + '.', 'API_ERROR', false, true);
  }

  function extractGeminiText(data) {
    if (data && data.promptFeedback && data.promptFeedback.blockReason) {
      throw makeError('Message blocked', 'The provider blocked this prompt (' + data.promptFeedback.blockReason + '). Try rephrasing your message.', 'BLOCKED', false, false);
    }
    const candidate = data && data.candidates && data.candidates[0];
    if (!candidate) {
      throw makeError('Empty response', 'The provider did not return an answer.', 'EMPTY', false, true);
    }
    if (candidate.finishReason === 'SAFETY' || (candidate.safetyRatings || []).some((r) => r.blocked)) {
      throw makeError('Response blocked', 'The response was stopped by the provider\'s safety filters. Try rephrasing your message.', 'SAFETY', false, false);
    }
    const parts = (candidate.content && candidate.content.parts) || [];
    const text = parts.map((part) => part && typeof part.text === 'string' ? part.text : '').join('').trim();
    if (!text) throw makeError('Empty response', 'The provider returned an empty answer.', 'EMPTY', false, true);
    return text;
  }

  function extractOpenAIText(data) {
    const choice = data && data.choices && data.choices[0];
    const content = choice && choice.message && choice.message.content;
    let text = '';
    if (typeof content === 'string') {
      text = content.trim();
    } else if (Array.isArray(content)) {
      text = content.map((part) => (part && part.text) || '').join('').trim();
    }
    if (!text) throw makeError('Empty response', 'The provider returned an empty answer.', 'EMPTY', false, true);
    return text;
  }

  function buildRequest(messages) {
    const key = currentKey();
    const model = currentModel();
    const systemPrompt = String(settings.systemPrompt || '').trim();

    if (settings.provider === 'gemini') {
      const contents = messages.map((message) => ({
        role: message.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: message.content }]
      }));
      const body = { contents: contents };
      if (systemPrompt) body.systemInstruction = { parts: [{ text: systemPrompt }] };
      return {
        url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key),
        options: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }
      };
    }

    const chatMessages = [];
    if (systemPrompt) chatMessages.push({ role: 'system', content: systemPrompt });
    messages.forEach((message) => chatMessages.push({ role: message.role, content: message.content }));

    let base = String(settings.baseUrl || DEFAULTS.baseUrl).trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) {
      throw makeError('Invalid base URL', 'The base URL must start with http:// or https://. Check it in Settings.', 'BAD_URL', true, false);
    }
    const endpoint = /\/chat\/completions$/i.test(base) ? base : base + '/chat/completions';

    return {
      url: endpoint,
      options: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + key,
          'HTTP-Referer': window.location.origin || '',
          'X-Title': 'Nova AI Chat'
        },
        body: JSON.stringify({ model: model, messages: chatMessages })
      }
    };
  }

  async function callAPI(messages) {
    const key = currentKey();
    if (!key) {
      throw makeError(
        'API key required',
        'Add your own API key in Settings to start chatting. Your key stays in this browser and is never stored on a server.',
        'NO_KEY', true, false
      );
    }

    let request;
    try {
      request = buildRequest(messages);
    } catch (err) {
      if (err.code) throw err;
      throw makeError('Request error', err.message || 'Could not prepare the request.', 'BUILD', true, false);
    }

    let response;
    try {
      response = await fetch(request.url, request.options);
    } catch (err) {
      throw makeError(
        'Network error',
        'Could not reach the AI provider. Check your internet connection, browser extensions, or firewall, then try again. ' + (err && err.message ? '(' + err.message + ')' : ''),
        'NETWORK', false, true
      );
    }

    let data = null;
    try {
      data = await response.json();
    } catch (err) {
      data = null;
    }

    if (!response.ok) throw errorFromResponse(response.status, data, settings.provider);

    return settings.provider === 'gemini' ? extractGeminiText(data) : extractOpenAIText(data);
  }

  /* ------------------------- Sending messages ------------------------- */

  function updateSendState() {
    $('sendBtn').disabled = isBusy || !$('messageInput').value.trim();
  }

  function setBusy(busy) {
    isBusy = busy;
    $('typingIndicator').hidden = !busy;
    $('sendBtn').title = busy ? 'Waiting for a response…' : 'Send message';
    updateSendState();
    if (busy) scrollToBottom();
  }

  function autoResize() {
    const input = $('messageInput');
    input.style.height = 'auto';
    const nextHeight = Math.min(input.scrollHeight, 210);
    input.style.height = nextHeight + 'px';
    input.style.overflowY = input.scrollHeight > 210 ? 'auto' : 'hidden';
  }

  function retryLastMessage() {
    const session = ensureActiveSession();
    let lastUser = null;
    for (let i = session.messages.length - 1; i >= 0; i -= 1) {
      if (session.messages[i].role === 'user') { lastUser = session.messages[i].content; break; }
    }
    while (session.messages.length && session.messages[session.messages.length - 1].role === 'error') {
      session.messages.pop();
    }
    renderMessages();
    if (lastUser) sendMessage(lastUser, false);
    else $('messageInput').focus();
  }

  async function sendMessage(text, addUserMessage) {
    const content = String(text || '').trim();
    if (!content || isBusy) return;

    const session = ensureActiveSession();

    if (addUserMessage !== false) {
      session.messages.push({ role: 'user', content: content });
      if (session.messages.filter((m) => m.role === 'user').length === 1) {
        session.title = content.length > 42 ? content.slice(0, 42).trimEnd() + '…' : content;
      }
      $('messageInput').value = '';
      autoResize();
    }

    session.updatedAt = Date.now();
    persistSessions();
    renderSessions();
    renderMessages();

    setBusy(true);

    const history = session.messages
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const reply = await callAPI(history);
      if (sessions.indexOf(session) !== -1) {
        session.messages.push({ role: 'assistant', content: reply });
        session.updatedAt = Date.now();
        persistSessions();
        renderSessions();
        renderMessages();
      }
    } catch (err) {
      if (sessions.indexOf(session) !== -1) {
        session.messages.push({
          role: 'error',
          content: err.detail || err.message || 'An unknown error occurred.',
          errorTitle: err.errorTitle || 'Something went wrong',
          showSettings: Boolean(err.showSettings),
          retry: err.canRetry !== false
        });
        session.updatedAt = Date.now();
        persistSessions();
        renderMessages();
      }
    } finally {
      setBusy(false);
      updateSendState();
      $('messageInput').focus();
    }
  }

  /* ------------------------- Sidebar behavior ------------------------- */

  function isMobile() {
    return window.matchMedia('(max-width: 768px)').matches;
  }

  function updateSidebarState() {
    const app = $('app');
    const mobile = isMobile();
    app.classList.toggle('sidebar-collapsed', !mobile && !sidebarOpen);
    app.classList.toggle('sidebar-open', mobile && sidebarOpen);
    $('sidebarToggle').setAttribute('aria-expanded', String(sidebarOpen));
  }

  function closeMobileSidebar() {
    if (isMobile()) {
      sidebarOpen = false;
      updateSidebarState();
    }
  }

  /* ------------------------- Event bindings ------------------------- */

  function bindEvents() {
    $('composerForm').addEventListener('submit', (event) => {
      event.preventDefault();
      sendMessage($('messageInput').value, true);
    });

    $('messageInput').addEventListener('input', () => {
      autoResize();
      updateSendState();
    });

    $('messageInput').addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        sendMessage($('messageInput').value, true);
      }
    });

    document.querySelectorAll('.suggestion').forEach((button) => {
      button.addEventListener('click', () => {
        $('messageInput').value = button.dataset.prompt || '';
        autoResize();
        updateSendState();
        $('messageInput').focus();
      });
    });

    $('newChatBtn').addEventListener('click', () => createSession(false));
    $('clearChatsBtn').addEventListener('click', clearAllChats);

    $('sidebarToggle').addEventListener('click', () => {
      sidebarOpen = !sidebarOpen;
      updateSidebarState();
    });
    $('sidebarCloseBtn').addEventListener('click', () => {
      sidebarOpen = false;
      updateSidebarState();
    });
    $('sidebarBackdrop').addEventListener('click', () => {
      sidebarOpen = false;
      updateSidebarState();
    });

    $('themeToggle').addEventListener('click', () => {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
    });

    $('settingsBtn').addEventListener('click', openSettings);
    $('closeSettingsBtn').addEventListener('click', closeSettings);
    $('cancelSettingsBtn').addEventListener('click', closeSettings);
    $('settingsModal').addEventListener('mousedown', (event) => {
      if (event.target === $('settingsModal')) closeSettings();
    });

    $('providerSelect').addEventListener('change', updateProviderFields);

    document.querySelectorAll('.reveal-btn').forEach((button) => {
      button.addEventListener('click', () => {
        const input = $(button.dataset.target);
        const showing = input.type === 'password';
        input.type = showing ? 'text' : 'password';
        button.textContent = showing ? 'Hide' : 'Show';
        button.setAttribute('aria-label', (showing ? 'Hide' : 'Show') + ' API key');
      });
    });

    $('settingsForm').addEventListener('submit', (event) => {
      event.preventDefault();
      settings.provider = $('providerSelect').value === 'openai' ? 'openai' : 'gemini';
      settings.geminiKey = $('geminiKey').value.trim();
      settings.geminiModel = $('geminiModel').value.trim() || DEFAULTS.geminiModel;
      settings.openaiKey = $('openaiKey').value.trim();
      settings.openaiModel = $('openaiModel').value.trim() || DEFAULTS.openaiModel;
      settings.baseUrl = $('baseUrl').value.trim() || DEFAULTS.baseUrl;
      settings.systemPrompt = $('systemPrompt').value.trim();
      saveJSON(STORAGE.settings, settings);
      updateProviderPill();
      closeSettings();
      showToast('Settings saved');
    });

    $('resetSettingsBtn').addEventListener('click', resetEverything);

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (!$('settingsModal').hidden) closeSettings();
      else if (isMobile() && sidebarOpen) {
        sidebarOpen = false;
        updateSidebarState();
      }
    });

    window.addEventListener('resize', () => {
      autoResize();
      updateSidebarState();
    });
  }

  /* ------------------------- Initialization ------------------------- */

  function init() {
    settings.provider = settings.provider === 'openai' ? 'openai' : 'gemini';
    if (!settings.geminiModel) settings.geminiModel = DEFAULTS.geminiModel;
    if (!settings.openaiModel) settings.openaiModel = DEFAULTS.openaiModel;
    if (!settings.baseUrl) settings.baseUrl = DEFAULTS.baseUrl;
    if (typeof settings.systemPrompt !== 'string') settings.systemPrompt = DEFAULTS.systemPrompt;

    applyTheme(settings.theme === 'light' ? 'light' : 'dark');
    updateProviderPill();

    const savedActive = loadJSON(STORAGE.active, null);
    if (typeof savedActive === 'string' && sessions.some((s) => s.id === savedActive)) {
      activeSessionId = savedActive;
    } else if (sessions.length) {
      activeSessionId = sessions[0].id;
    } else {
      createSession(true);
    }

    sidebarOpen = !isMobile();
    bindEvents();
    updateSidebarState();
    renderSessions();
    renderMessages();
    autoResize();
    updateSendState();
    $('messageInput').focus();
  }

  init();
})();
