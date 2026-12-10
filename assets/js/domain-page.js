import { initThemeToggle } from './theme.js';
import {
  initGlobalSearch,
  textMatches,
  appendHighlightedText
} from './global-search.js';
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

const DEFAULT_PLAYLIST_ID = 'PLG49S3nxzAnl4QDVqK-hOnoqcSKEIDDuv';

const CHEVRON_SVG = `
  <svg class="objective-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6"></path>
  </svg>
`;

const PLAY_ICON_SVG = `
  <svg class="video-play-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.14-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z"></path>
  </svg>
`;

const CARDS_ICON_SVG = `
  <svg class="cards-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3" y="7" width="13" height="14" rx="2"></rect>
    <path d="M7 7V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-3"></path>
  </svg>
`;

function buildVideoUrl(videoId, playlistId) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&list=${encodeURIComponent(playlistId)}`;
}

function formatTotalDuration(videos) {
  if (!Array.isArray(videos) || videos.length === 0) return '';
  let totalSeconds = 0;
  for (const video of videos) {
    const parts = String(video?.duration || '')
      .trim()
      .split(':')
      .map(Number);
    if (parts.some((n) => Number.isNaN(n))) continue;
    if (parts.length === 2) {
      totalSeconds += parts[0] * 60 + parts[1];
    } else if (parts.length === 3) {
      totalSeconds += parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
  }
  if (totalSeconds <= 0) return '';
  const totalMinutes = Math.max(1, Math.round(totalSeconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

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

async function fetchOptionalJson(path) {
  try {
    const response = await fetch(path);
    if (!response.ok) return { objectives: {} };
    const data = await response.json();
    return data && typeof data === 'object' ? data : { objectives: {} };
  } catch {
    return { objectives: {} };
  }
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

function itemMatchesQuery(node, query) {
  if (!query || !query.trim()) return true;
  if (typeof node === 'string') {
    return textMatches(node, query);
  }
  const label = getTopicLabel(node);
  if (textMatches(label, query)) {
    return true;
  }
  return getSubItems(node).some((child) => itemMatchesQuery(child, query));
}

function summaryMatchesQuery(studyCard, query) {
  if (!studyCard || !query || !query.trim()) return false;
  if (textMatches(studyCard.summary, query)) return true;
  if (textMatches(studyCard.examTip, query)) return true;
  const takeaways = Array.isArray(studyCard.keyTakeaways) ? studyCard.keyTakeaways : [];
  if (takeaways.some((t) => textMatches(t, query))) {
    return true;
  }
  const acronyms = Array.isArray(studyCard.acronyms) ? studyCard.acronyms : [];
  return acronyms.some(
    (a) =>
      textMatches(a?.term, query) ||
      textMatches(a?.expansion, query) ||
      textMatches(a?.note, query)
  );
}

function acronymMatchesDirectly(studyCard, query) {
  if (!studyCard || !query || !query.trim()) return false;
  const acronyms = Array.isArray(studyCard.acronyms) ? studyCard.acronyms : [];
  return acronyms.some(
    (a) => textMatches(a?.term, query) || textMatches(a?.expansion, query)
  );
}

function flashcardsMatchQuery(studyCard, query) {
  if (!studyCard || !query || !query.trim()) return false;
  const flashcards = Array.isArray(studyCard.flashcards) ? studyCard.flashcards : [];
  return flashcards.some(
    (card) => textMatches(card?.front, query) || textMatches(card?.back, query)
  );
}

function videosMatchQuery(objective, query) {
  if (!query || !query.trim()) return false;
  const videos = Array.isArray(objective?.videos) ? objective.videos : [];
  return videos.some(
    (video) =>
      textMatches(video?.title, query) ||
      textMatches(video?.sourceObjective, query)
  );
}

function getTabMatches(objective, studyCard, query) {
  const trimmed = String(query ?? '').trim();
  if (!trimmed) {
    return { topics: false, summary: false, flashcards: false, videos: false };
  }
  const topics = Array.isArray(objective?.topics) ? objective.topics : [];
  return {
    topics: topics.some((topic) => itemMatchesQuery(topic, trimmed)),
    summary: summaryMatchesQuery(studyCard, trimmed),
    flashcards: flashcardsMatchQuery(studyCard, trimmed),
    videos: videosMatchQuery(objective, trimmed)
  };
}

function selectBestTabForQuery(
  objective,
  studyCard,
  query,
  preferSummaryForAcronym = false
) {
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return null;
  if (preferSummaryForAcronym && acronymMatchesDirectly(studyCard, trimmed)) {
    return 'summary';
  }
  const matches = getTabMatches(objective, studyCard, trimmed);
  const tabOrder = ['topics', 'summary', 'flashcards', 'videos'];
  return tabOrder.find((key) => matches[key]) || null;
}

function objectiveMatchesQuery(objective, studyCard, query) {
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return true;
  if (textMatches(objective.id, trimmed)) return true;
  if (textMatches(objective.title, trimmed)) return true;
  const matches = getTabMatches(objective, studyCard, trimmed);
  return matches.topics || matches.summary || matches.flashcards || matches.videos;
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
  let studyData;
  try {
    [examData, domainData, studyData] = await Promise.all([
      fetchJson('../data/exam.json'),
      fetchJson(`../data/domains/domain-${domainId}.json`),
      fetchOptionalJson(`../data/study/domain-${domainId}-cards.json`)
    ]);
  } catch (err) {
    console.error(err);
    showProtocolNotice(`Could not load data/domains/domain-${domainId}.json.`);
    return;
  }

  renderPagination(domainId, examData);

  const playlistId = examData?.videoCourse?.playlistId || DEFAULT_PLAYLIST_ID;
  const studyObjectives =
    studyData?.objectives && typeof studyData.objectives === 'object'
      ? studyData.objectives
      : {};

  function getStudyCard(objId) {
    return studyObjectives[String(objId)] || null;
  }

  const objectives = Array.isArray(domainData?.objectives)
    ? domainData.objectives
    : [];
  const totalDomainVideos = objectives.reduce(
    (sum, obj) => sum + (Array.isArray(obj.videos) ? obj.videos.length : 0),
    0
  );
  const totalDomainFlashcards = objectives.reduce((sum, obj) => {
    const cards = getStudyCard(obj.id)?.flashcards;
    return sum + (Array.isArray(cards) ? cards.length : 0);
  }, 0);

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
    highlightQuery: new URLSearchParams(window.location.search).get('q') || '',
    statusFilter: 'all',
    expandedIds: new Set(),
    notesCache: new Map(),
    activeTabs: new Map(),
    deckState: new Map(),
    hideAcronymDefs: new Map(),
    revealedAcronyms: new Map()
  };

  function getObjectiveHighlightQuery(obj, studyCard) {
    if (state.query.trim()) {
      return state.query;
    }
    if (
      state.highlightQuery.trim() &&
      objectiveMatchesQuery(obj, studyCard, state.highlightQuery)
    ) {
      return state.highlightQuery;
    }
    return '';
  }

  function renderHighlightBanner() {
    if (!listEl || !listEl.parentNode) return;
    const existing = document.getElementById('search-highlight-banner');
    const trimmedHighlight = state.highlightQuery.trim();
    const hasLocalQuery = state.query.trim().length > 0;

    if (!trimmedHighlight || hasLocalQuery) {
      if (existing) existing.remove();
      return;
    }

    const banner = existing || document.createElement('div');
    banner.id = 'search-highlight-banner';
    banner.className = 'search-highlight-banner';
    banner.setAttribute('role', 'status');
    banner.innerHTML = '';

    const textSpan = document.createElement('span');
    textSpan.className = 'search-highlight-text';
    textSpan.appendChild(
      document.createTextNode('Highlighted from global search: ')
    );
    const quoteStrong = document.createElement('strong');
    quoteStrong.textContent = `"${trimmedHighlight}"`;
    textSpan.appendChild(quoteStrong);

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.id = 'clear-highlight-btn';
    clearBtn.className = 'search-highlight-clear';
    clearBtn.textContent = 'Clear highlight';
    clearBtn.addEventListener('click', () => {
      state.highlightQuery = '';
      window.history.replaceState(
        null,
        '',
        window.location.pathname + window.location.hash
      );
      renderObjectives(false);
    });

    banner.appendChild(textSpan);
    banner.appendChild(clearBtn);

    if (!existing) {
      listEl.parentNode.insertBefore(banner, listEl);
    }
  }

  function getDeckState(objId, cardCount) {
    const existing = state.deckState.get(objId);
    if (
      existing &&
      Array.isArray(existing.order) &&
      existing.order.length === cardCount
    ) {
      if (existing.cursor < 0 || existing.cursor >= cardCount) {
        existing.cursor = 0;
      }
      return existing;
    }
    const fresh = {
      order: Array.from({ length: cardCount }, (_, idx) => idx),
      cursor: 0,
      flipped: false,
      showAll: false
    };
    state.deckState.set(objId, fresh);
    return fresh;
  }

  function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function getRevealedSet(objId) {
    let set = state.revealedAcronyms.get(objId);
    if (!set) {
      set = new Set();
      state.revealedAcronyms.set(objId, set);
    }
    return set;
  }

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
      const parts = [
        `${stats.completedObjectives} / ${stats.totalObjectives} objectives complete`
      ];
      if (totalDomainFlashcards > 0) {
        parts.push(
          `${totalDomainFlashcards} ${totalDomainFlashcards === 1 ? 'flashcard' : 'flashcards'}`
        );
      }
      if (totalDomainVideos > 0) {
        parts.push(
          `${totalDomainVideos} ${totalDomainVideos === 1 ? 'video' : 'videos'}`
        );
      }
      objStatEl.textContent = parts.join(' · ');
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
    if (!notesContainer || !objective.hasNotes) return;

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
      if (notesContainer) {
        ensureNotesLoaded(objective, notesContainer);
      }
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
      if (!objectiveMatchesQuery(obj, getStudyCard(obj.id), state.query)) {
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

  function buildTopicsTabPanel(article, obj, highlightQuery = state.query) {
    const currentProgress = loadProgress();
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
      topicCheckbox.checked = currentProgress[topicId] === true;

      const topicLabel = document.createElement('label');
      topicLabel.className = 'topic-label';
      topicLabel.setAttribute('for', `topic-check-${topicId}`);
      appendHighlightedText(topicLabel, getTopicLabel(topic), highlightQuery);

      checkRow.appendChild(topicCheckbox);
      checkRow.appendChild(topicLabel);
      li.appendChild(checkRow);

      const subTree = buildSubtopicTree(getSubItems(topic), highlightQuery);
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

    return topicList;
  }

  function buildSummaryTabPanel(
    obj,
    studyCard,
    rerenderTabPanel,
    highlightQuery = state.query
  ) {
    const objId = String(obj.id);
    const wrap = document.createElement('div');
    wrap.className = 'study-summary-panel';

    if (studyCard) {
      if (studyCard.summary) {
        const lead = document.createElement('p');
        lead.className = 'study-summary-lead';
        appendHighlightedText(lead, studyCard.summary, highlightQuery);
        wrap.appendChild(lead);
      }

      const takeaways = Array.isArray(studyCard.keyTakeaways)
        ? studyCard.keyTakeaways
        : [];
      if (takeaways.length > 0) {
        const takeawaysSection = document.createElement('div');
        const heading = document.createElement('h4');
        heading.className = 'study-section-heading';
        heading.textContent = 'Key Concepts to Know';
        takeawaysSection.appendChild(heading);

        const ul = document.createElement('ul');
        ul.className = 'study-takeaways';
        for (const point of takeaways) {
          const li = document.createElement('li');
          appendHighlightedText(li, point, highlightQuery);
          ul.appendChild(li);
        }
        takeawaysSection.appendChild(ul);
        wrap.appendChild(takeawaysSection);
      }

      if (studyCard.examTip) {
        const tipBox = document.createElement('div');
        tipBox.className = 'study-exam-tip';

        const tipLabel = document.createElement('span');
        tipLabel.className = 'study-exam-tip-label';
        tipLabel.textContent = 'Exam Tip';

        const tipText = document.createElement('span');
        appendHighlightedText(tipText, studyCard.examTip, highlightQuery);

        tipBox.appendChild(tipLabel);
        tipBox.appendChild(tipText);
        wrap.appendChild(tipBox);
      }

      const acronyms = Array.isArray(studyCard.acronyms)
        ? studyCard.acronyms
        : [];
      if (acronyms.length > 0) {
        const hideDefs = state.hideAcronymDefs.get(objId) === true;
        const revealedSet = getRevealedSet(objId);

        const acrSection = document.createElement('div');
        const acrHeader = document.createElement('div');
        acrHeader.className = 'acronym-header';

        const acrHeading = document.createElement('h4');
        acrHeading.className = 'study-section-heading';
        acrHeading.textContent = `Key Acronyms (${acronyms.length})`;

        const quizBtn = document.createElement('button');
        quizBtn.type = 'button';
        quizBtn.className = 'acronym-quiz-btn';
        quizBtn.setAttribute('aria-pressed', String(hideDefs));
        quizBtn.textContent = hideDefs ? 'Show definitions' : 'Hide definitions';
        quizBtn.addEventListener('click', () => {
          const nextHide = !hideDefs;
          state.hideAcronymDefs.set(objId, nextHide);
          revealedSet.clear();
          rerenderTabPanel('.acronym-quiz-btn');
        });

        acrHeader.appendChild(acrHeading);
        acrHeader.appendChild(quizBtn);
        acrSection.appendChild(acrHeader);

        const acrList = document.createElement('ul');
        acrList.className = 'acronym-list';

        for (const acr of acronyms) {
          const termText = String(acr?.term || '');
          const expansionText = String(acr?.expansion || '');
          const noteText = String(acr?.note || '');
          const isMasked = hideDefs && !revealedSet.has(termText);

          const row = document.createElement('li');
          row.className = 'acronym-row';
          if (isMasked) {
            row.classList.add('is-masked');
          }

          const termEl = document.createElement('span');
          termEl.className = 'acronym-term';
          appendHighlightedText(termEl, termText, highlightQuery);

          const defEl = document.createElement('div');
          defEl.className = 'acronym-def';

          const defTextEl = document.createElement('span');
          defTextEl.className = 'acronym-def-text';

          if (expansionText) {
            const strong = document.createElement('strong');
            appendHighlightedText(strong, expansionText, highlightQuery);
            defTextEl.appendChild(strong);
          }
          if (noteText) {
            if (expansionText) {
              defTextEl.appendChild(document.createTextNode(' — '));
            }
            appendHighlightedText(defTextEl, noteText, highlightQuery);
          }

          defEl.appendChild(defTextEl);

          if (isMasked) {
            const peekBtn = document.createElement('button');
            peekBtn.type = 'button';
            peekBtn.className = 'acronym-peek-hint';
            peekBtn.textContent = 'Click to reveal';
            peekBtn.setAttribute(
              'aria-label',
              `Reveal definition for ${termText}`
            );

            const revealThis = () => {
              revealedSet.add(termText);
              rerenderTabPanel();
            };

            peekBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              revealThis();
            });
            row.addEventListener('click', revealThis);
            defEl.appendChild(peekBtn);
          }

          row.appendChild(termEl);
          row.appendChild(defEl);
          acrList.appendChild(row);
        }

        acrSection.appendChild(acrList);
        wrap.appendChild(acrSection);
      }
    } else {
      const emptyMsg = document.createElement('p');
      emptyMsg.className = 'study-empty-msg';
      emptyMsg.textContent =
        'No concept summary or acronym study card is available for this objective yet.';
      wrap.appendChild(emptyMsg);
    }

    if (obj.hasNotes === true) {
      const notesDiv = document.createElement('div');
      notesDiv.className = 'objective-notes';
      wrap.appendChild(notesDiv);
      ensureNotesLoaded(obj, notesDiv);
    } else {
      const targetPath =
        obj.notesFile || `content/domain-${domainId}/${objId}.md`;
      const hint = document.createElement('p');
      hint.className = 'study-notes-hint';
      hint.innerHTML = `Custom Markdown notes: <code>${targetPath}</code>`;
      wrap.appendChild(hint);
    }

    return wrap;
  }

  function buildFlashcardsTabPanel(
    obj,
    studyCard,
    rerenderTabPanel,
    highlightQuery = state.query
  ) {
    const objId = String(obj.id);
    const flashcards = Array.isArray(studyCard?.flashcards)
      ? studyCard.flashcards
      : [];

    if (flashcards.length === 0) {
      const emptyMsg = document.createElement('p');
      emptyMsg.className = 'study-empty-msg';
      emptyMsg.textContent = 'No flashcards available for this objective yet.';
      return emptyMsg;
    }

    const deck = getDeckState(objId, flashcards.length);
    const container = document.createElement('div');
    container.className = 'flashcard-deck';

    // Top toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'flashcard-toolbar';

    const counter = document.createElement('span');
    counter.className = 'flashcard-counter';
    counter.textContent = deck.showAll
      ? `${deck.order.length} ${deck.order.length === 1 ? 'card' : 'cards'}`
      : `Card ${deck.cursor + 1} of ${deck.order.length}`;

    const actions = document.createElement('div');
    actions.className = 'flashcard-toolbar-actions';

    const shuffleBtn = document.createElement('button');
    shuffleBtn.type = 'button';
    shuffleBtn.className = 'flashcard-action-btn flashcard-shuffle-btn';
    shuffleBtn.textContent = 'Shuffle';
    shuffleBtn.addEventListener('click', () => {
      shuffleArray(deck.order);
      deck.cursor = 0;
      deck.flipped = false;
      rerenderTabPanel('.flashcard-shuffle-btn');
    });

    const showAllBtn = document.createElement('button');
    showAllBtn.type = 'button';
    showAllBtn.className = 'flashcard-action-btn flashcard-showall-btn';
    showAllBtn.setAttribute('aria-pressed', String(deck.showAll));
    showAllBtn.textContent = deck.showAll ? 'Deck view' : 'Show all';
    showAllBtn.addEventListener('click', () => {
      deck.showAll = !deck.showAll;
      rerenderTabPanel('.flashcard-showall-btn');
    });

    actions.appendChild(shuffleBtn);
    actions.appendChild(showAllBtn);
    toolbar.appendChild(counter);
    toolbar.appendChild(actions);
    container.appendChild(toolbar);

    if (!deck.showAll) {
      const card = flashcards[deck.order[deck.cursor]] || { front: '', back: '' };

      const cardBtn = document.createElement('button');
      cardBtn.type = 'button';
      cardBtn.className = `flashcard ${deck.flipped ? 'is-flipped' : ''}`;
      cardBtn.setAttribute('aria-pressed', String(deck.flipped));

      const topRow = document.createElement('span');
      topRow.className = 'flashcard-top';

      const faceLabel = document.createElement('span');
      faceLabel.className = 'flashcard-face-label';
      faceLabel.textContent = deck.flipped ? 'ANSWER' : 'QUESTION';

      const hint = document.createElement('span');
      hint.className = 'flashcard-hint';
      hint.textContent = 'Click or press Space to flip';

      topRow.appendChild(faceLabel);
      topRow.appendChild(hint);

      const body = document.createElement('span');
      body.className = 'flashcard-body';
      appendHighlightedText(
        body,
        deck.flipped ? card.back : card.front,
        highlightQuery
      );

      cardBtn.appendChild(topRow);
      cardBtn.appendChild(body);
      cardBtn.addEventListener('click', () => {
        deck.flipped = !deck.flipped;
        rerenderTabPanel('.flashcard');
      });
      container.appendChild(cardBtn);

      const controls = document.createElement('div');
      controls.className = 'flashcard-controls';

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'flashcard-nav-btn flashcard-prev-btn';
      prevBtn.textContent = '← Previous';
      prevBtn.addEventListener('click', () => {
        deck.cursor = (deck.cursor - 1 + deck.order.length) % deck.order.length;
        deck.flipped = false;
        rerenderTabPanel('.flashcard-prev-btn');
      });

      const flipBtn = document.createElement('button');
      flipBtn.type = 'button';
      flipBtn.className = 'flashcard-nav-btn flashcard-nav-btn--flip';
      flipBtn.textContent = 'Flip card';
      flipBtn.addEventListener('click', () => {
        deck.flipped = !deck.flipped;
        rerenderTabPanel('.flashcard-nav-btn--flip');
      });

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'flashcard-nav-btn flashcard-next-btn';
      nextBtn.textContent = 'Next →';
      nextBtn.addEventListener('click', () => {
        deck.cursor = (deck.cursor + 1) % deck.order.length;
        deck.flipped = false;
        rerenderTabPanel('.flashcard-next-btn');
      });

      controls.appendChild(prevBtn);
      controls.appendChild(flipBtn);
      controls.appendChild(nextBtn);
      container.appendChild(controls);
    } else {
      const list = document.createElement('ul');
      list.className = 'flashcard-all-list';

      deck.order.forEach((cardIndex, pos) => {
        const card = flashcards[cardIndex] || { front: '', back: '' };
        const li = document.createElement('li');
        li.className = 'flashcard-all-item';

        const qRow = document.createElement('div');
        qRow.className = 'flashcard-all-q';
        const qTag = document.createElement('span');
        qTag.className = 'flashcard-all-tag';
        qTag.textContent = `Q${pos + 1}`;
        const qText = document.createElement('span');
        appendHighlightedText(qText, card.front || '', highlightQuery);
        qRow.appendChild(qTag);
        qRow.appendChild(qText);

        const aRow = document.createElement('div');
        aRow.className = 'flashcard-all-a';
        const aTag = document.createElement('span');
        aTag.className = 'flashcard-all-tag';
        aTag.textContent = 'A';
        const aText = document.createElement('span');
        appendHighlightedText(aText, card.back || '', highlightQuery);
        aRow.appendChild(aTag);
        aRow.appendChild(aText);

        li.appendChild(qRow);
        li.appendChild(aRow);
        list.appendChild(li);
      });

      container.appendChild(list);
    }

    return container;
  }

  function buildObjectiveVideosSection(obj, highlightQuery = state.query) {
    const videos = Array.isArray(obj.videos) ? obj.videos : [];
    const videoNote = obj.videoNote ? String(obj.videoNote) : '';
    if (videos.length === 0 && !videoNote) {
      return null;
    }

    const section = document.createElement('div');
    section.className = 'objective-videos';

    const headerRow = document.createElement('div');
    headerRow.className = 'objective-videos-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'objective-videos-title-wrap';

    const heading = document.createElement('span');
    heading.className = 'objective-videos-title';
    heading.textContent = 'Video Lessons';

    const badge = document.createElement('span');
    badge.className = 'video-course-badge';
    badge.textContent = 'Professor Messer · SY0-701';

    titleWrap.appendChild(heading);
    titleWrap.appendChild(badge);
    headerRow.appendChild(titleWrap);

    if (videos.length > 0) {
      const totalDuration = formatTotalDuration(videos);
      const countText = `${videos.length} ${videos.length === 1 ? 'video' : 'videos'}`;
      const metaEl = document.createElement('span');
      metaEl.className = 'objective-videos-meta';
      metaEl.textContent = totalDuration ? `${countText} · ${totalDuration}` : countText;
      headerRow.appendChild(metaEl);
    }

    section.appendChild(headerRow);

    if (videoNote) {
      const noteEl = document.createElement('p');
      noteEl.className = 'video-note';
      noteEl.textContent = videoNote;
      section.appendChild(noteEl);
    }

    if (videos.length > 0) {
      const list = document.createElement('ul');
      list.className = 'video-list';

      for (const video of videos) {
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.className = 'video-link';
        link.href = video.videoId
          ? buildVideoUrl(video.videoId, playlistId)
          : video.url || '#';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';

        const mainSpan = document.createElement('span');
        mainSpan.className = 'video-link-main';
        mainSpan.insertAdjacentHTML('beforeend', PLAY_ICON_SVG);

        const titleSpan = document.createElement('span');
        titleSpan.className = 'video-title';
        appendHighlightedText(titleSpan, video.title || '', highlightQuery);
        mainSpan.appendChild(titleSpan);

        const metaSpan = document.createElement('span');
        metaSpan.className = 'video-meta';

        const sourceLabel = [video.sourceExam, video.sourceObjective]
          .filter(Boolean)
          .join(' ')
          .trim();
        if (sourceLabel) {
          const sourceBadge = document.createElement('span');
          sourceBadge.className = 'video-source-badge';
          appendHighlightedText(sourceBadge, sourceLabel, highlightQuery);
          metaSpan.appendChild(sourceBadge);
        }

        if (video.duration) {
          const durationSpan = document.createElement('span');
          durationSpan.className = 'video-duration';
          durationSpan.textContent = video.duration;
          metaSpan.appendChild(durationSpan);
        }

        const extSpan = document.createElement('span');
        extSpan.className = 'video-ext';
        extSpan.setAttribute('aria-hidden', 'true');
        extSpan.textContent = '↗';
        metaSpan.appendChild(extSpan);

        link.appendChild(mainSpan);
        link.appendChild(metaSpan);
        li.appendChild(link);
        list.appendChild(li);
      }

      section.appendChild(list);
    }

    return section;
  }

  function renderObjectiveWorkspace(
    panel,
    article,
    obj,
    studyCard,
    autoSwitchOnSearch,
    objHighlightQuery = ''
  ) {
    const objId = String(obj.id);
    const domIdSuffix = objId.replace(/\./g, '-');
    const hasLocalQuery = state.query.trim().length > 0;
    const hasHighlight = objHighlightQuery.trim().length > 0;
    const tabMatches = getTabMatches(obj, studyCard, objHighlightQuery);

    const topics = Array.isArray(obj.topics) ? obj.topics : [];
    const acronyms = Array.isArray(studyCard?.acronyms) ? studyCard.acronyms : [];
    const flashcards = Array.isArray(studyCard?.flashcards)
      ? studyCard.flashcards
      : [];
    const videos = Array.isArray(obj.videos) ? obj.videos : [];
    const hasVideoNote = Boolean(obj.videoNote);

    const tabOrder = ['topics', 'summary', 'flashcards', 'videos'];
    let activeTab = state.activeTabs.get(objId) || 'topics';
    if (!tabOrder.includes(activeTab)) {
      activeTab = 'topics';
    }

    if (autoSwitchOnSearch && hasLocalQuery && !tabMatches[activeTab]) {
      const firstMatch = tabOrder.find((key) => tabMatches[key]);
      if (firstMatch) {
        activeTab = firstMatch;
        state.activeTabs.set(objId, firstMatch);
      }
    }

    panel.innerHTML = '';

    const tablist = document.createElement('div');
    tablist.className = 'obj-tabs';
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute('aria-label', `Study sections for objective ${objId}`);

    const tabDefs = [
      {
        key: 'topics',
        label: `Topics (${topics.length})`,
        badge: null
      },
      {
        key: 'summary',
        label: 'Summary & Acronyms',
        badge: acronyms.length > 0 ? String(acronyms.length) : null
      },
      {
        key: 'flashcards',
        label: `Flashcards (${flashcards.length})`,
        badge: null
      },
      {
        key: 'videos',
        label:
          videos.length === 0 && hasVideoNote
            ? 'Videos'
            : `Videos (${videos.length})`,
        badge: null
      }
    ];

    const tabPanel = document.createElement('div');
    tabPanel.className = 'obj-tabpanel';
    tabPanel.setAttribute('role', 'tabpanel');
    tabPanel.id = `tabpanel-${domIdSuffix}`;

    function renderActiveTabContent(focusSelector) {
      const currentTab = state.activeTabs.get(objId) || activeTab;
      tabPanel.setAttribute('aria-labelledby', `tab-${domIdSuffix}-${currentTab}`);
      tabPanel.innerHTML = '';

      if (currentTab === 'topics') {
        tabPanel.appendChild(
          buildTopicsTabPanel(article, obj, objHighlightQuery)
        );
      } else if (currentTab === 'summary') {
        tabPanel.appendChild(
          buildSummaryTabPanel(
            obj,
            studyCard,
            (sel) => renderActiveTabContent(sel),
            objHighlightQuery
          )
        );
      } else if (currentTab === 'flashcards') {
        tabPanel.appendChild(
          buildFlashcardsTabPanel(
            obj,
            studyCard,
            (sel) => renderActiveTabContent(sel),
            objHighlightQuery
          )
        );
      } else if (currentTab === 'videos') {
        const videosSection = buildObjectiveVideosSection(
          obj,
          objHighlightQuery
        );
        if (videosSection) {
          tabPanel.appendChild(videosSection);
        } else {
          const emptyVideos = document.createElement('p');
          emptyVideos.className = 'study-empty-msg';
          emptyVideos.textContent = 'No mapped video lessons for this objective.';
          tabPanel.appendChild(emptyVideos);
        }
      }

      if (focusSelector) {
        const target = tabPanel.querySelector(focusSelector);
        if (target && typeof target.focus === 'function') {
          target.focus();
        }
      }
    }

    function activateTab(nextKey, focusTabButton) {
      state.activeTabs.set(objId, nextKey);
      const buttons = tablist.querySelectorAll('[role="tab"]');
      for (const btn of buttons) {
        const selected = btn.dataset.tab === nextKey;
        btn.classList.toggle('is-active', selected);
        btn.setAttribute('aria-selected', String(selected));
        btn.setAttribute('tabindex', selected ? '0' : '-1');
        if (selected && focusTabButton) {
          btn.focus();
        }
      }
      renderActiveTabContent();
    }

    tabDefs.forEach((def, index) => {
      const isActive = def.key === activeTab;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.className = 'obj-tab';
      btn.id = `tab-${domIdSuffix}-${def.key}`;
      btn.dataset.tab = def.key;
      btn.setAttribute('aria-selected', String(isActive));
      btn.setAttribute('aria-controls', tabPanel.id);
      btn.setAttribute('tabindex', isActive ? '0' : '-1');

      if (isActive) {
        btn.classList.add('is-active');
      }
      if (hasHighlight && tabMatches[def.key]) {
        btn.classList.add('has-search-hit');
      }

      const labelSpan = document.createElement('span');
      labelSpan.textContent = def.label;
      btn.appendChild(labelSpan);

      if (def.badge !== null) {
        const badgeSpan = document.createElement('span');
        badgeSpan.className = 'obj-tab-badge';
        badgeSpan.textContent = def.badge;
        btn.appendChild(badgeSpan);
      }

      btn.addEventListener('click', () => {
        activateTab(def.key, false);
      });

      btn.addEventListener('keydown', (e) => {
        let nextIndex = null;
        if (e.key === 'ArrowRight') {
          nextIndex = (index + 1) % tabDefs.length;
        } else if (e.key === 'ArrowLeft') {
          nextIndex = (index - 1 + tabDefs.length) % tabDefs.length;
        } else if (e.key === 'Home') {
          nextIndex = 0;
        } else if (e.key === 'End') {
          nextIndex = tabDefs.length - 1;
        }
        if (nextIndex !== null) {
          e.preventDefault();
          activateTab(tabDefs[nextIndex].key, true);
        }
      });

      tablist.appendChild(btn);
    });

    state.activeTabs.set(objId, activeTab);
    panel.appendChild(tablist);
    panel.appendChild(tabPanel);
    renderActiveTabContent();
  }

  function renderObjectives(autoSwitchOnSearch = true) {
    if (!listEl) return;
    renderHighlightBanner();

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
          renderObjectives(false);
        });
      }
      updateToggleAllButton([]);
      return;
    }

    for (const obj of visibleObjectives) {
      const objId = String(obj.id);
      const domIdSuffix = objId.replace(/\./g, '-');
      const studyCard = getStudyCard(objId);
      const objHighlightQuery = getObjectiveHighlightQuery(obj, studyCard);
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
      appendHighlightedText(idSpan, objId, objHighlightQuery);

      const titleSpan = document.createElement('span');
      titleSpan.className = 'objective-title';
      appendHighlightedText(titleSpan, obj.title, objHighlightQuery);

      titleGroup.appendChild(idSpan);
      titleGroup.appendChild(titleSpan);

      const rightGroup = document.createElement('span');
      rightGroup.className = 'objective-right';

      const flashcards = Array.isArray(studyCard?.flashcards)
        ? studyCard.flashcards
        : [];
      if (flashcards.length > 0) {
        const cardsPill = document.createElement('span');
        cardsPill.className = 'cards-count-pill';
        cardsPill.innerHTML = `${CARDS_ICON_SVG}<span>${flashcards.length} ${flashcards.length === 1 ? 'card' : 'cards'}</span>`;
        rightGroup.appendChild(cardsPill);
      }

      const videos = Array.isArray(obj.videos) ? obj.videos : [];
      if (videos.length > 0) {
        const videoPill = document.createElement('span');
        videoPill.className = 'video-count-pill';
        videoPill.innerHTML = `${PLAY_ICON_SVG}<span>${videos.length} ${videos.length === 1 ? 'video' : 'videos'}</span>`;
        rightGroup.appendChild(videoPill);
      }

      const counterPill = document.createElement('span');
      counterPill.className = 'topic-counter';
      rightGroup.appendChild(counterPill);
      rightGroup.insertAdjacentHTML('beforeend', CHEVRON_SVG);

      toggleBtn.appendChild(titleGroup);
      toggleBtn.appendChild(rightGroup);

      header.appendChild(checkWrap);
      header.appendChild(toggleBtn);
      article.appendChild(header);

      // Collapsible panel with 4-tab study workspace
      const panel = document.createElement('div');
      panel.className = 'objective-panel';
      panel.id = `obj-panel-${objId}`;
      panel.hidden = !isExpanded;

      renderObjectiveWorkspace(
        panel,
        article,
        obj,
        studyCard,
        autoSwitchOnSearch,
        objHighlightQuery
      );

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
    let decodedHash = rawHash;
    try {
      decodedHash = decodeURIComponent(rawHash);
    } catch {
      decodedHash = rawHash;
    }

    let targetObj = null;
    for (const obj of objectives) {
      const idStr = String(obj.id);
      const slugId = `obj-${idStr.replace(/\./g, '-')}`;
      if (decodedHash === idStr || decodedHash === slugId) {
        targetObj = obj;
        break;
      }
    }

    if (!targetObj) return;
    const objId = String(targetObj.id);
    state.expandedIds.add(objId);

    const activeHighlight = state.query.trim()
      ? state.query
      : state.highlightQuery;
    if (
      activeHighlight.trim() &&
      objectiveMatchesQuery(targetObj, getStudyCard(objId), activeHighlight)
    ) {
      const bestTab = selectBestTabForQuery(
        targetObj,
        getStudyCard(objId),
        activeHighlight,
        !state.query.trim()
      );
      if (bestTab) {
        state.activeTabs.set(objId, bestTab);
      }
    }

    renderObjectives(false);
    const targetEl = document.getElementById(`obj-${objId.replace(/\./g, '-')}`);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function onSameDomainNavigate(objId, query) {
    const targetId = String(objId);
    state.query = '';
    if (filterInput) {
      filterInput.value = '';
    }
    state.highlightQuery = String(query || '').trim();

    const targetObj = objectives.find((obj) => String(obj.id) === targetId);
    if (targetObj && state.statusFilter !== 'all') {
      const visible = getFilteredObjectives();
      if (!visible.some((obj) => String(obj.id) === targetId)) {
        state.statusFilter = 'all';
        for (const btn of statusButtons) {
          const active = btn.dataset.statusFilter === 'all';
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', String(active));
        }
      }
    }

    state.expandedIds.add(targetId);
    if (targetObj && state.highlightQuery) {
      const bestTab = selectBestTabForQuery(
        targetObj,
        getStudyCard(targetId),
        state.highlightQuery,
        true
      );
      if (bestTab) {
        state.activeTabs.set(targetId, bestTab);
      }
    }

    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}?q=${encodeURIComponent(state.highlightQuery)}#${targetId}`
    );

    renderObjectives(false);
    const targetEl = document.getElementById(
      `obj-${targetId.replace(/\./g, '-')}`
    );
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // Filter input listener
  if (filterInput) {
    filterInput.addEventListener('input', () => {
      state.query = filterInput.value;
      if (state.query.trim() && state.highlightQuery) {
        state.highlightQuery = '';
        if (window.location.search) {
          window.history.replaceState(
            null,
            '',
            window.location.pathname + window.location.hash
          );
        }
      }
      renderObjectives(true);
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
      renderObjectives(false);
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
      renderObjectives(false);
    });
  }

  initGlobalSearch({
    basePath: '../',
    currentDomainId: domainId,
    onSameDomainNavigate
  });

  updateDomainProgressBar();
  renderObjectives(true);
  expandHashTarget();

  window.addEventListener('hashchange', expandHashTarget);
  window.addEventListener('pageshow', () => {
    updateDomainProgressBar();
    renderObjectives(false);
  });
  window.addEventListener('storage', () => {
    updateDomainProgressBar();
    renderObjectives(false);
  });
}

initDomainPage();
