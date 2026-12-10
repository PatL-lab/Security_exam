import { initThemeToggle } from './theme.js';
import {
  loadProgress,
  setTopicChecked,
  setObjectiveChecked,
  getObjectiveStats,
  getDomainStats
} from './storage.js';
import { renderMarkdown } from './markdown.js';

const DOMAIN_PAGES = [
  {
    id: 1,
    code: '1.0',
    title: 'General Security Concepts',
    weight: 16,
    file: '1-general-security-concepts.html'
  },
  {
    id: 2,
    code: '2.0',
    title: 'Threats, Vulnerabilities, and Attacks',
    weight: 24,
    file: '2-threats-vulnerabilities-attacks.html'
  },
  {
    id: 3,
    code: '3.0',
    title: 'Security Architecture',
    weight: 19,
    file: '3-security-architecture.html'
  },
  {
    id: 4,
    code: '4.0',
    title: 'Security Operations',
    weight: 27,
    file: '4-security-operations.html'
  },
  {
    id: 5,
    code: '5.0',
    title: 'Security Program Management and Oversight',
    weight: 14,
    file: '5-security-program-management.html'
  }
];

const CHEVRON_SVG = `
  <svg class="objective-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6"></path>
  </svg>
`;

function showProtocolNotice(message) {
  const container = document.getElementById('objectives-list');
  if (!container) return;
  container.innerHTML = `
    <div class="notice-banner" role="alert">
      <strong>Unable to load domain objectives.</strong> ${message}
      If you opened this page directly via <code>file://</code>, serve the site over HTTP
      (for example: <code>python3 -m http.server 8000</code> from the repository root) or view it on GitHub Pages.
    </div>
  `;
}

async function fetchJson(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} loading ${path}`);
  }
  return response.json();
}

function getTopicLabel(topic) {
  if (typeof topic === 'string') return topic;
  return topic?.label ?? topic?.title ?? topic?.text ?? '';
}

function getSubItems(node) {
  if (!node || typeof node === 'string') return [];
  const children = node.items ?? node.subitems ?? node.children;
  return Array.isArray(children) ? children : [];
}

function itemMatchesQuery(node, lowerQuery) {
  if (!lowerQuery) return true;
  if (typeof node === 'string') {
    return node.toLowerCase().includes(lowerQuery);
  }
  const label = getTopicLabel(node);
  if (label.toLowerCase().includes(lowerQuery)) {
    return true;
  }
  return getSubItems(node).some((child) => itemMatchesQuery(child, lowerQuery));
}

function objectiveMatchesQuery(objective, query) {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  if (String(objective.id).toLowerCase().includes(trimmed)) return true;
  if (String(objective.title || '').toLowerCase().includes(trimmed)) return true;
  const topics = Array.isArray(objective.topics) ? objective.topics : [];
  return topics.some((topic) => itemMatchesQuery(topic, trimmed));
}

function appendHighlightedText(element, text, query) {
  const str = String(text ?? '');
  const trimmed = query.trim();
  if (!trimmed) {
    element.textContent = str;
    return;
  }

  const lowerStr = str.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  let cursor = 0;

  while (cursor < str.length) {
    const idx = lowerStr.indexOf(lowerQuery, cursor);
    if (idx === -1) {
      element.appendChild(document.createTextNode(str.slice(cursor)));
      break;
    }
    if (idx > cursor) {
      element.appendChild(document.createTextNode(str.slice(cursor, idx)));
    }
    const mark = document.createElement('mark');
    mark.className = 'search-hit';
    mark.textContent = str.slice(idx, idx + trimmed.length);
    element.appendChild(mark);
    cursor = idx + trimmed.length;
  }
}

function buildSubtopicTree(items, query) {
  if (!Array.isArray(items) || items.length === 0) {
    return null;
  }

  const ul = document.createElement('ul');
  ul.className = 'subtopic-tree';

  for (const item of items) {
    const li = document.createElement('li');
    li.className = 'subtopic-node';

    if (typeof item === 'string') {
      appendHighlightedText(li, item, query);
    } else {
      const label = getTopicLabel(item);
      const children = getSubItems(item);
      if (children.length > 0) {
        const span = document.createElement('span');
        span.className = 'subtopic-branch-label';
        appendHighlightedText(span, label, query);
        li.appendChild(span);
        const nested = buildSubtopicTree(children, query);
        if (nested) li.appendChild(nested);
      } else {
        appendHighlightedText(li, label, query);
      }
    }

    ul.appendChild(li);
  }

  return ul;
}

function renderPagination(domainId, examData) {
  const nav = document.getElementById('domain-pagination');
  if (!nav) return;

  const examDomains = Array.isArray(examData?.domains) ? examData.domains : [];
  const merged = DOMAIN_PAGES.map((fallback, idx) => {
    const match =
      examDomains.find((d) => String(d.id) === String(fallback.id)) ||
      examDomains[idx] ||
      {};
    const rawHref = match.slug || match.href || fallback.file;
    const cleanFile = rawHref.replace(/^sections\//, '');
    const file = cleanFile.endsWith('.html') ? cleanFile : `${cleanFile}.html`;
    return {
      id: fallback.id,
      code: match.code || fallback.code,
      title: match.title || fallback.title,
      file
    };
  });

  const currentIdx = merged.findIndex((d) => String(d.id) === String(domainId));
  const prev = currentIdx > 0 ? merged[currentIdx - 1] : null;
  const next =
    currentIdx >= 0 && currentIdx < merged.length - 1
      ? merged[currentIdx + 1]
      : null;

  nav.innerHTML = '';

  if (prev) {
    const prevLink = document.createElement('a');
    prevLink.className = 'pagination-link pagination-link--prev';
    prevLink.href = prev.file;
    prevLink.innerHTML = `
      <span class="pagination-dir">← Previous Domain</span>
      <span class="pagination-title">${prev.code} ${prev.title}</span>
    `;
    nav.appendChild(prevLink);
  } else {
    const spacer = document.createElement('span');
    spacer.className = 'pagination-spacer';
    nav.appendChild(spacer);
  }

  const homeLink = document.createElement('a');
  homeLink.className = 'pagination-link pagination-link--center';
  homeLink.href = '../index.html';
  homeLink.textContent = '← All Domains';
  nav.appendChild(homeLink);

  if (next) {
    const nextLink = document.createElement('a');
    nextLink.className = 'pagination-link pagination-link--next';
    nextLink.href = next.file;
    nextLink.innerHTML = `
      <span class="pagination-dir">Next Domain →</span>
      <span class="pagination-title">${next.code} ${next.title}</span>
    `;
    nav.appendChild(nextLink);
  } else {
    const spacer = document.createElement('span');
    spacer.className = 'pagination-spacer';
    nav.appendChild(spacer);
  }
}

async function initDomainPage() {
  initThemeToggle('theme-toggle');

  const domainId = document.body.dataset.domainId;
  if (!domainId) {
    showProtocolNotice('Missing data-domain-id attribute on document body.');
    return;
  }

  let examData;
  let domainData;
  try {
    [examData, domainData] = await Promise.all([
      fetchJson('../data/exam.json'),
      fetchJson(`../data/domains/domain-${domainId}.json`)
    ]);
  } catch (err) {
    console.error(err);
    showProtocolNotice(`Could not load data/domains/domain-${domainId}.json.`);
    return;
  }

  renderPagination(domainId, examData);

  const objectives = Array.isArray(domainData?.objectives)
    ? domainData.objectives
    : [];

  const listEl = document.getElementById('objectives-list');
  const filterInput = document.getElementById('topic-filter');
  const statusButtons = Array.from(
    document.querySelectorAll('[data-status-filter]')
  );
  const toggleAllBtn = document.getElementById('toggle-all-btn');
  const progressTextEl = document.getElementById('domain-progress-text');
  const progressFillEl = document.getElementById('domain-progress-fill');
  const objStatEl = document.getElementById('domain-objectives-stat');

  const state = {
    query: '',
    statusFilter: 'all',
    expandedIds: new Set(),
    notesCache: new Map()
  };

  function updateDomainProgressBar() {
    const progress = loadProgress();
    const stats = getDomainStats(domainData, progress);
    if (progressTextEl) {
      progressTextEl.textContent = `${stats.completedTopics} / ${stats.totalTopics} topic groups (${stats.percent}%)`;
    }
    if (progressFillEl) {
      progressFillEl.style.width = `${stats.percent}%`;
    }
    if (objStatEl) {
      objStatEl.textContent = `${stats.completedObjectives} / ${stats.totalObjectives} objectives complete`;
    }
  }

  function updateObjectiveHeaderVisuals(article, objective, progress) {
    const stats = getObjectiveStats(objective, progress);
    const checkbox = article.querySelector('.objective-checkbox');
    if (checkbox) {
      checkbox.checked = stats.status === 'complete';
      checkbox.indeterminate = stats.status === 'partial';
    }
    const counter = article.querySelector('.topic-counter');
    if (counter) {
      counter.textContent = `${stats.completedTopics} / ${stats.totalTopics} topics`;
      counter.classList.remove('is-partial', 'is-complete');
      if (stats.status === 'partial') counter.classList.add('is-partial');
      if (stats.status === 'complete') counter.classList.add('is-complete');
    }
    article.dataset.status = stats.status;
  }

  async function ensureNotesLoaded(objective, notesContainer) {
    if (!notesContainer) return;

    if (!objective.hasNotes) {
      const targetPath =
        objective.notesFile || `content/domain-${domainId}/${objective.id}.md`;
      notesContainer.innerHTML = `
        <p class="notes-placeholder">
          Study notes not added yet — future Markdown file: <code>${targetPath}</code>
        </p>
      `;
      return;
    }

    if (state.notesCache.has(objective.id)) {
      notesContainer.innerHTML = `<div class="notes-prose">${state.notesCache.get(objective.id)}</div>`;
      return;
    }

    notesContainer.innerHTML = '<p class="notes-placeholder">Loading study notes…</p>';
    try {
      const notesPath = `../${objective.notesFile}`;
      const res = await fetch(notesPath);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const mdText = await res.text();
      const rendered = renderMarkdown(mdText);
      state.notesCache.set(objective.id, rendered);
      notesContainer.innerHTML = `<div class="notes-prose">${rendered}</div>`;
    } catch {
      notesContainer.innerHTML = `
        <p class="notes-placeholder">
          Could not load Markdown notes from <code>${objective.notesFile}</code>.
        </p>
      `;
    }
  }

  function setExpanded(article, toggleBtn, panel, objective, expanded) {
    const objId = String(objective.id);
    toggleBtn.setAttribute('aria-expanded', String(expanded));
    panel.hidden = !expanded;
    article.classList.toggle('is-expanded', expanded);

    if (expanded) {
      state.expandedIds.add(objId);
      const notesContainer = panel.querySelector('.objective-notes');
      ensureNotesLoaded(objective, notesContainer);
    } else {
      state.expandedIds.delete(objId);
    }
  }

  function getFilteredObjectives() {
    const progress = loadProgress();
    return objectives.filter((obj) => {
      const stats = getObjectiveStats(obj, progress);
      if (state.statusFilter === 'completed' && stats.status !== 'complete') {
        return false;
      }
      if (state.statusFilter === 'remaining' && stats.status === 'complete') {
        return false;
      }
      if (!objectiveMatchesQuery(obj, state.query)) {
        return false;
      }
      return true;
    });
  }

  function updateToggleAllButton(visibleObjectives) {
    if (!toggleAllBtn) return;
    if (visibleObjectives.length === 0) {
      toggleAllBtn.disabled = true;
      toggleAllBtn.textContent = 'Expand all';
      return;
    }
    toggleAllBtn.disabled = false;
    const allExpanded = visibleObjectives.every((obj) =>
      state.expandedIds.has(String(obj.id))
    );
    toggleAllBtn.textContent = allExpanded ? 'Collapse all' : 'Expand all';
  }

  function renderObjectives() {
    if (!listEl) return;
    const progress = loadProgress();
    const visibleObjectives = getFilteredObjectives();
    const hasQuery = state.query.trim().length > 0;

    listEl.innerHTML = '';

    if (visibleObjectives.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <p>No exam objectives match the current filter criteria.</p>
        <button type="button" class="clear-filters-btn" id="clear-filters-btn">Clear filters</button>
      `;
      listEl.appendChild(empty);
      const clearBtn = document.getElementById('clear-filters-btn');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          state.query = '';
          state.statusFilter = 'all';
          if (filterInput) filterInput.value = '';
          for (const btn of statusButtons) {
            const active = btn.dataset.statusFilter === 'all';
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', String(active));
          }
          renderObjectives();
        });
      }
      updateToggleAllButton([]);
      return;
    }

    for (const obj of visibleObjectives) {
      const objId = String(obj.id);
      const domIdSuffix = objId.replace(/\./g, '-');
      const isExpanded = hasQuery || state.expandedIds.has(objId);
      if (isExpanded) {
        state.expandedIds.add(objId);
      }

      const article = document.createElement('article');
      article.className = 'objective-item';
      article.id = `obj-${domIdSuffix}`;
      if (isExpanded) article.classList.add('is-expanded');

      // Header row: checkbox sibling to accordion button
      const header = document.createElement('div');
      header.className = 'objective-header';

      const checkWrap = document.createElement('label');
      checkWrap.className = 'checkbox-wrap';
      checkWrap.setAttribute('for', `obj-check-${objId}`);

      const objCheckbox = document.createElement('input');
      objCheckbox.type = 'checkbox';
      objCheckbox.className = 'objective-checkbox';
      objCheckbox.id = `obj-check-${objId}`;
      objCheckbox.setAttribute('aria-label', `Mark objective ${objId} complete`);
      checkWrap.appendChild(objCheckbox);

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'objective-toggle';
      toggleBtn.id = `obj-toggle-${objId}`;
      toggleBtn.setAttribute('aria-expanded', String(isExpanded));
      toggleBtn.setAttribute('aria-controls', `obj-panel-${objId}`);

      const titleGroup = document.createElement('span');
      titleGroup.className = 'objective-title-group';

      const idSpan = document.createElement('span');
      idSpan.className = 'objective-id';
      appendHighlightedText(idSpan, objId, state.query);

      const titleSpan = document.createElement('span');
      titleSpan.className = 'objective-title';
      appendHighlightedText(titleSpan, obj.title, state.query);

      titleGroup.appendChild(idSpan);
      titleGroup.appendChild(titleSpan);

      const rightGroup = document.createElement('span');
      rightGroup.className = 'objective-right';

      const counterPill = document.createElement('span');
      counterPill.className = 'topic-counter';
      rightGroup.appendChild(counterPill);
      rightGroup.insertAdjacentHTML('beforeend', CHEVRON_SVG);

      toggleBtn.appendChild(titleGroup);
      toggleBtn.appendChild(rightGroup);

      header.appendChild(checkWrap);
      header.appendChild(toggleBtn);
      article.appendChild(header);

      // Collapsible panel
      const panel = document.createElement('div');
      panel.className = 'objective-panel';
      panel.id = `obj-panel-${objId}`;
      panel.hidden = !isExpanded;

      const topicList = document.createElement('ul');
      topicList.className = 'topic-list';

      const topics = Array.isArray(obj.topics) ? obj.topics : [];
      for (const topic of topics) {
        const topicId = String(topic.id);
        const li = document.createElement('li');
        li.className = 'topic-row';

        const checkRow = document.createElement('div');
        checkRow.className = 'topic-check-row';

        const topicCheckbox = document.createElement('input');
        topicCheckbox.type = 'checkbox';
        topicCheckbox.className = 'topic-checkbox';
        topicCheckbox.id = `topic-check-${topicId}`;
        topicCheckbox.checked = progress[topicId] === true;

        const topicLabel = document.createElement('label');
        topicLabel.className = 'topic-label';
        topicLabel.setAttribute('for', `topic-check-${topicId}`);
        appendHighlightedText(topicLabel, getTopicLabel(topic), state.query);

        checkRow.appendChild(topicCheckbox);
        checkRow.appendChild(topicLabel);
        li.appendChild(checkRow);

        const subTree = buildSubtopicTree(getSubItems(topic), state.query);
        if (subTree) {
          li.appendChild(subTree);
        }

        topicCheckbox.addEventListener('change', () => {
          const updated = setTopicChecked(topicId, topicCheckbox.checked);
          updateObjectiveHeaderVisuals(article, obj, updated);
          updateDomainProgressBar();
        });

        topicList.appendChild(li);
      }

      panel.appendChild(topicList);

      // Notes container
      const notesDiv = document.createElement('div');
      notesDiv.className = 'objective-notes';
      panel.appendChild(notesDiv);

      if (isExpanded) {
        ensureNotesLoaded(obj, notesDiv);
      }

      article.appendChild(panel);

      // Set initial checkbox & counter state
      updateObjectiveHeaderVisuals(article, obj, progress);

      // Event listeners
      toggleBtn.addEventListener('click', () => {
        const currentlyExpanded = toggleBtn.getAttribute('aria-expanded') === 'true';
        setExpanded(article, toggleBtn, panel, obj, !currentlyExpanded);
        updateToggleAllButton(visibleObjectives);
      });

      objCheckbox.addEventListener('change', () => {
        const updated = setObjectiveChecked(obj, objCheckbox.checked);
        const topicBoxes = panel.querySelectorAll('.topic-checkbox');
        for (const box of topicBoxes) {
          box.checked = objCheckbox.checked;
        }
        updateObjectiveHeaderVisuals(article, obj, updated);
        updateDomainProgressBar();
      });

      listEl.appendChild(article);
    }

    updateToggleAllButton(visibleObjectives);
  }

  // Handle URL hash like #2.6 or #obj-2-6
  function expandHashTarget() {
    const rawHash = window.location.hash.replace(/^#/, '').trim();
    if (!rawHash) return;

    let targetObj = null;
    for (const obj of objectives) {
      const idStr = String(obj.id);
      const slugId = `obj-${idStr.replace(/\./g, '-')}`;
      if (rawHash === idStr || rawHash === slugId) {
        targetObj = obj;
        break;
      }
    }

    if (!targetObj) return;
    state.expandedIds.add(String(targetObj.id));
    renderObjectives();
    const targetEl = document.getElementById(
      `obj-${String(targetObj.id).replace(/\./g, '-')}`
    );
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // Filter input listener
  if (filterInput) {
    filterInput.addEventListener('input', () => {
      state.query = filterInput.value;
      renderObjectives();
    });
  }

  // Status filter pill buttons
  for (const btn of statusButtons) {
    btn.addEventListener('click', () => {
      state.statusFilter = btn.dataset.statusFilter || 'all';
      for (const b of statusButtons) {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      }
      renderObjectives();
    });
  }

  // Expand all / Collapse all button
  if (toggleAllBtn) {
    toggleAllBtn.addEventListener('click', () => {
      const visibleObjectives = getFilteredObjectives();
      const allExpanded =
        visibleObjectives.length > 0 &&
        visibleObjectives.every((obj) => state.expandedIds.has(String(obj.id)));

      if (allExpanded) {
        for (const obj of visibleObjectives) {
          state.expandedIds.delete(String(obj.id));
        }
      } else {
        for (const obj of visibleObjectives) {
          state.expandedIds.add(String(obj.id));
        }
      }
      renderObjectives();
    });
  }

  updateDomainProgressBar();
  renderObjectives();
  expandHashTarget();

  window.addEventListener('hashchange', expandHashTarget);
  window.addEventListener('pageshow', () => {
    updateDomainProgressBar();
    renderObjectives();
  });
  window.addEventListener('storage', () => {
    updateDomainProgressBar();
    renderObjectives();
  });
}

initDomainPage();
