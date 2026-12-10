const DOMAIN_COUNT = 5;

const FALLBACK_DOMAINS = [
  {
    id: '1',
    code: '1.0',
    title: 'General Security Concepts',
    pageFile: '1-general-security-concepts.html'
  },
  {
    id: '2',
    code: '2.0',
    title: 'Threats, Vulnerabilities, and Attacks',
    pageFile: '2-threats-vulnerabilities-attacks.html'
  },
  {
    id: '3',
    code: '3.0',
    title: 'Security Architecture',
    pageFile: '3-security-architecture.html'
  },
  {
    id: '4',
    code: '4.0',
    title: 'Security Operations',
    pageFile: '4-security-operations.html'
  },
  {
    id: '5',
    code: '5.0',
    title: 'Security Program Management and Oversight',
    pageFile: '5-security-program-management.html'
  }
];

export function escapeRegExp(str) {
  return String(str ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildBoundaryRegex(trimmed, flags = 'i') {
  return new RegExp(
    `(^|[^a-z0-9])(${escapeRegExp(trimmed)})(?=[^a-z0-9]|$)`,
    flags
  );
}

export function textMatches(text, query) {
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return true;
  const str = String(text ?? '');
  if (!str) return false;

  if (trimmed.length <= 2) {
    return buildBoundaryRegex(trimmed, 'i').test(str);
  }
  return str.toLowerCase().includes(trimmed.toLowerCase());
}

export function hasWordBoundaryMatch(text, query) {
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return false;
  const str = String(text ?? '');
  if (!str) return false;
  return buildBoundaryRegex(trimmed, 'i').test(str);
}

export function findMatchRanges(text, query) {
  const str = String(text ?? '');
  const trimmed = String(query ?? '').trim();
  if (!str || !trimmed) return [];

  const ranges = [];
  if (trimmed.length <= 2) {
    const regex = buildBoundaryRegex(trimmed, 'gi');
    let match;
    while ((match = regex.exec(str)) !== null) {
      const start = match.index + match[1].length;
      const end = start + match[2].length;
      ranges.push([start, end]);
      if (match[0].length === 0) {
        regex.lastIndex += 1;
      }
    }
    return ranges;
  }

  const lowerStr = str.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  let cursor = 0;
  while (cursor < str.length) {
    const idx = lowerStr.indexOf(lowerQuery, cursor);
    if (idx === -1) break;
    ranges.push([idx, idx + trimmed.length]);
    cursor = idx + trimmed.length;
  }
  return ranges;
}

export function appendHighlightedText(element, text, query) {
  const str = String(text ?? '');
  const ranges = findMatchRanges(str, query);
  if (ranges.length === 0) {
    element.appendChild(document.createTextNode(str));
    return;
  }

  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) {
      element.appendChild(document.createTextNode(str.slice(cursor, start)));
    }
    const mark = document.createElement('mark');
    mark.className = 'search-hit';
    mark.textContent = str.slice(start, end);
    element.appendChild(mark);
    cursor = end;
  }
  if (cursor < str.length) {
    element.appendChild(document.createTextNode(str.slice(cursor)));
  }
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
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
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

function flattenTopics(topics, out = []) {
  if (!Array.isArray(topics)) return out;
  for (const item of topics) {
    if (typeof item === 'string') {
      if (item.trim()) out.push(item.trim());
    } else if (item && typeof item === 'object') {
      const label = getTopicLabel(item);
      if (label.trim()) out.push(label.trim());
      flattenTopics(getSubItems(item), out);
    }
  }
  return out;
}

function createExcerpt(text, query, maxLen = 120) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;

  const ranges = findMatchRanges(clean, query);
  const [matchStart, matchEnd] = ranges.length > 0 ? ranges[0] : [0, 0];
  const matchLen = Math.max(0, matchEnd - matchStart);

  let start = Math.max(0, matchStart - Math.floor((maxLen - matchLen) / 2));
  if (start + maxLen > clean.length) {
    start = Math.max(0, clean.length - maxLen);
  }
  let end = Math.min(clean.length, start + maxLen);

  if (start > 0 && !/\s/.test(clean[start - 1])) {
    const nextSpace = clean.indexOf(' ', start);
    if (nextSpace !== -1 && nextSpace - start <= 16 && nextSpace < matchStart) {
      start = nextSpace + 1;
    }
  }

  if (end < clean.length && !/\s/.test(clean[end])) {
    const prevSpace = clean.lastIndexOf(' ', end);
    if (prevSpace !== -1 && end - prevSpace <= 16 && prevSpace >= matchEnd) {
      end = prevSpace;
    }
  }

  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

function buildSearchIndex(examData, domainDataList, studyDataList) {
  const examDomains = Array.isArray(examData?.domains) ? examData.domains : [];
  const entries = [];

  for (let i = 0; i < DOMAIN_COUNT; i += 1) {
    const fallback = FALLBACK_DOMAINS[i];
    const domainData = domainDataList[i] || {};
    const studyData = studyDataList[i] || null;
    const examDomain =
      examDomains.find((d) => String(d.id) === String(fallback.id)) ||
      examDomains[i] ||
      {};

    const domainId = String(
      examDomain.id ?? domainData.domainId ?? fallback.id
    );
    const domainCode =
      examDomain.number ||
      examDomain.code ||
      domainData.number ||
      domainData.code ||
      fallback.code;
    const domainTitle =
      examDomain.title || domainData.title || fallback.title;

    const rawPageUrl = String(
      examDomain.pageUrl || examDomain.href || examDomain.slug || fallback.pageFile
    ).replace(/^sections\//, '');
    const pageFile = rawPageUrl.endsWith('.html')
      ? rawPageUrl
      : `${rawPageUrl}.html`;

    const objectives = Array.isArray(domainData.objectives)
      ? domainData.objectives
      : [];
    const studyObjectives =
      studyData?.objectives && typeof studyData.objectives === 'object'
        ? studyData.objectives
        : {};

    objectives.forEach((obj, objOrder) => {
      const objId = String(obj.id ?? '');
      const objTitle = String(obj.title ?? '');
      const studyCard = studyObjectives[objId] || null;

      const acronyms = Array.isArray(studyCard?.acronyms)
        ? studyCard.acronyms.map((a) => ({
            term: String(a?.term ?? ''),
            expansion: String(a?.expansion ?? ''),
            note: String(a?.note ?? '')
          }))
        : [];

      const topicsTextList = flattenTopics(obj.topics);
      const summary = String(studyCard?.summary ?? '');
      const keyTakeaways = Array.isArray(studyCard?.keyTakeaways)
        ? studyCard.keyTakeaways.map((t) => String(t ?? ''))
        : [];
      const examTip = String(studyCard?.examTip ?? '');

      const flashcards = Array.isArray(studyCard?.flashcards)
        ? studyCard.flashcards.map((c) => ({
            front: String(c?.front ?? ''),
            back: String(c?.back ?? '')
          }))
        : [];

      const videos = Array.isArray(obj.videos)
        ? obj.videos.map((v) => ({
            title: String(v?.title ?? ''),
            sourceObjective: String(v?.sourceObjective ?? '')
          }))
        : [];

      entries.push({
        domainId,
        domainNum: Number(domainId) || i + 1,
        domainCode,
        domainTitle,
        pageFile,
        objOrder,
        objId,
        objTitle,
        acronyms,
        topicsTextList,
        summary,
        keyTakeaways,
        examTip,
        flashcards,
        videos
      });
    });
  }

  return entries;
}

function searchIndex(entries, rawQuery) {
  const trimmed = String(rawQuery ?? '').trim();
  const lowerQuery = trimmed.toLowerCase();
  const isShort = trimmed.length <= 2;
  const results = [];

  for (const entry of entries) {
    let score = 0;
    let exactAcronymHit = false;
    let acronymMatched = false;
    let objectiveMatched = false;
    let topicsMatched = false;
    let summaryMatched = false;
    let flashcardsMatched = false;
    let videosMatched = false;

    let bestSnippetSource = '';
    let bestSnippetPriority = -1;

    const considerSnippet = (text, priority) => {
      if (!text) return;
      if (priority > bestSnippetPriority) {
        bestSnippetPriority = priority;
        bestSnippetSource = text;
      }
    };

    // 1. Acronyms (term, expansion, note)
    for (const acr of entry.acronyms) {
      const termExact = acr.term.toLowerCase() === lowerQuery;
      const termMatch = textMatches(acr.term, trimmed);
      const expansionMatch = textMatches(acr.expansion, trimmed);
      const noteMatch = textMatches(acr.note, trimmed);

      if (termExact || termMatch || expansionMatch || noteMatch) {
        acronymMatched = true;
        if (termExact) {
          exactAcronymHit = true;
          score += 220;
        } else if (termMatch || expansionMatch) {
          score += 110;
          if (!isShort && (hasWordBoundaryMatch(acr.term, trimmed) || hasWordBoundaryMatch(acr.expansion, trimmed))) {
            score += 25;
          }
        } else {
          score += 75;
          if (!isShort && hasWordBoundaryMatch(acr.note, trimmed)) {
            score += 15;
          }
        }

        const formatted = [
          acr.term && acr.expansion ? `${acr.term} (${acr.expansion})` : acr.term || acr.expansion,
          acr.note
        ]
          .filter(Boolean)
          .join(' — ');
        considerSnippet(formatted, termExact ? 100 : termMatch || expansionMatch ? 85 : 65);
      }
    }

    // 2. Objective id & title
    const idExact = entry.objId.toLowerCase() === lowerQuery;
    const idMatch = textMatches(entry.objId, trimmed);
    const titleMatch = textMatches(entry.objTitle, trimmed);
    if (idExact || idMatch || titleMatch) {
      objectiveMatched = true;
      if (idExact) {
        score += 190;
      } else {
        score += 105;
        if (!isShort && hasWordBoundaryMatch(entry.objTitle, trimmed)) {
          score += 25;
        }
      }
      considerSnippet(entry.summary || entry.objTitle, idExact ? 90 : 50);
    }

    // 3. Topics and nested items
    let topicHits = 0;
    for (const topicText of entry.topicsTextList) {
      if (textMatches(topicText, trimmed)) {
        topicsMatched = true;
        topicHits += 1;
        const isBoundary = !isShort && hasWordBoundaryMatch(topicText, trimmed);
        if (topicHits === 1) {
          score += 65 + (isBoundary ? 20 : 0);
        } else if (topicHits <= 4) {
          score += 10;
        }
        considerSnippet(topicText, isBoundary ? 75 : 70);
      }
    }

    // 4. Summary, keyTakeaways, examTip
    if (textMatches(entry.summary, trimmed)) {
      summaryMatched = true;
      const isBoundary = !isShort && hasWordBoundaryMatch(entry.summary, trimmed);
      score += 55 + (isBoundary ? 15 : 0);
      considerSnippet(entry.summary, 60);
    }
    for (const point of entry.keyTakeaways) {
      if (textMatches(point, trimmed)) {
        summaryMatched = true;
        const isBoundary = !isShort && hasWordBoundaryMatch(point, trimmed);
        score += 45 + (isBoundary ? 15 : 0);
        considerSnippet(point, 58);
        break;
      }
    }
    if (textMatches(entry.examTip, trimmed)) {
      summaryMatched = true;
      const isBoundary = !isShort && hasWordBoundaryMatch(entry.examTip, trimmed);
      score += 45 + (isBoundary ? 15 : 0);
      considerSnippet(`Exam Tip: ${entry.examTip}`, 56);
    }

    // 5. Flashcards (front, back)
    let cardHits = 0;
    for (const card of entry.flashcards) {
      const frontMatch = textMatches(card.front, trimmed);
      const backMatch = textMatches(card.back, trimmed);
      if (frontMatch || backMatch) {
        flashcardsMatched = true;
        cardHits += 1;
        if (cardHits === 1) {
          const matchedText = frontMatch ? card.front : card.back;
          const isBoundary = !isShort && hasWordBoundaryMatch(matchedText, trimmed);
          score += 38 + (isBoundary ? 12 : 0);
          considerSnippet(matchedText, 45);
        } else if (cardHits <= 3) {
          score += 6;
        }
      }
    }

    // 6. Videos (title, sourceObjective)
    for (const video of entry.videos) {
      if (
        textMatches(video.title, trimmed) ||
        textMatches(video.sourceObjective, trimmed)
      ) {
        videosMatched = true;
        const isBoundary = !isShort && hasWordBoundaryMatch(video.title, trimmed);
        score += 32 + (isBoundary ? 10 : 0);
        considerSnippet(`Video: ${video.title}`, 40);
        break;
      }
    }

    if (score <= 0) continue;

    const matchedIn = [];
    if (acronymMatched) matchedIn.push('Acronyms');
    if (objectiveMatched) matchedIn.push('Objective');
    if (topicsMatched) matchedIn.push('Topics');
    if (summaryMatched) matchedIn.push('Summary');
    if (flashcardsMatched) matchedIn.push('Flashcards');
    if (videosMatched) matchedIn.push('Videos');

    let bestTab = 'topics';
    if (exactAcronymHit) {
      bestTab = 'summary';
    } else if (topicsMatched) {
      bestTab = 'topics';
    } else if (acronymMatched || summaryMatched) {
      bestTab = 'summary';
    } else if (flashcardsMatched) {
      bestTab = 'flashcards';
    } else if (videosMatched) {
      bestTab = 'videos';
    }

    const snippet = createExcerpt(
      bestSnippetSource || entry.summary || entry.objTitle,
      trimmed,
      120
    );

    results.push({
      domainId: entry.domainId,
      domainNum: entry.domainNum,
      domainCode: entry.domainCode,
      domainTitle: entry.domainTitle,
      pageFile: entry.pageFile,
      objOrder: entry.objOrder,
      objId: entry.objId,
      objTitle: entry.objTitle,
      score,
      matchedIn,
      bestTab,
      snippet
    });
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.domainNum !== b.domainNum) return a.domainNum - b.domainNum;
    return a.objOrder - b.objOrder;
  });

  return results;
}

export function initGlobalSearch({
  basePath = '',
  currentDomainId = null,
  onSameDomainNavigate = null
} = {}) {
  const siteHeader = document.querySelector('.site-header');
  const headerContainer = siteHeader?.querySelector('.container');
  const form = document.getElementById('global-search-form');
  const input = document.getElementById('global-search-input');
  const mobileToggle = document.getElementById('mobile-search-toggle');

  if (!siteHeader || !headerContainer || !form || !input) {
    return;
  }

  let popover = document.getElementById('global-search-popover');
  if (!popover) {
    popover = document.createElement('div');
    popover.id = 'global-search-popover';
    popover.className = 'global-search-popover';
    popover.setAttribute('role', 'region');
    popover.setAttribute('aria-label', 'Global search results');
    popover.hidden = true;
    headerContainer.appendChild(popover);
  }

  let cachedIndex = null;
  let indexPromise = null;
  let activeSearchSeq = 0;

  async function ensureIndex() {
    if (cachedIndex) return cachedIndex;
    if (!indexPromise) {
      const domainPromises = [];
      const studyPromises = [];
      for (let i = 1; i <= DOMAIN_COUNT; i += 1) {
        domainPromises.push(fetchJson(`${basePath}data/domains/domain-${i}.json`));
        studyPromises.push(
          fetchOptionalJson(`${basePath}data/study/domain-${i}-cards.json`)
        );
      }
      indexPromise = Promise.all([
        fetchJson(`${basePath}data/exam.json`),
        ...domainPromises,
        ...studyPromises
      ])
        .then((responses) => {
          const examData = responses[0];
          const domainDataList = responses.slice(1, 1 + DOMAIN_COUNT);
          const studyDataList = responses.slice(1 + DOMAIN_COUNT);
          cachedIndex = buildSearchIndex(examData, domainDataList, studyDataList);
          return cachedIndex;
        })
        .catch((err) => {
          indexPromise = null;
          throw err;
        });
    }
    return indexPromise;
  }

  function closePopover() {
    popover.hidden = true;
    popover.innerHTML = '';
  }

  function setMobileSearchOpen(open) {
    siteHeader.classList.toggle('is-search-open', open);
    if (mobileToggle) {
      mobileToggle.setAttribute('aria-expanded', String(open));
    }
    if (!open) {
      closePopover();
    }
  }

  function buildPopoverHeader(titleText) {
    const header = document.createElement('div');
    header.className = 'global-search-popover-header';

    const title = document.createElement('span');
    title.className = 'global-search-popover-title';
    title.textContent = titleText;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'global-search-close';
    closeBtn.setAttribute('aria-label', 'Close search results');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      closePopover();
      input.focus();
    });

    header.appendChild(title);
    header.appendChild(closeBtn);
    return header;
  }

  function renderMessagePopover(headerText, bodyText) {
    popover.innerHTML = '';
    popover.appendChild(buildPopoverHeader(headerText));
    if (bodyText) {
      const empty = document.createElement('p');
      empty.className = 'global-search-empty';
      empty.textContent = bodyText;
      popover.appendChild(empty);
    }
    popover.hidden = false;
  }

  function renderResultsPopover(results, trimmed) {
    popover.innerHTML = '';

    if (results.length === 0) {
      popover.appendChild(
        buildPopoverHeader(`No matching sub-domains found for "${trimmed}".`)
      );
      const empty = document.createElement('p');
      empty.className = 'global-search-empty';
      empty.textContent =
        'Try another security term, acronym (e.g. PKI, AI, SIEM), or objective number.';
      popover.appendChild(empty);
      popover.hidden = false;
      return;
    }

    const headerLabel = `${results.length} sub-domain${results.length === 1 ? '' : 's'} matched "${trimmed}"`;
    popover.appendChild(buildPopoverHeader(headerLabel));

    const ul = document.createElement('ul');
    ul.className = 'global-search-list';

    for (const r of results) {
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.className = 'global-search-result';
      link.href = `${basePath}sections/${r.pageFile}?q=${encodeURIComponent(trimmed)}#${encodeURIComponent(r.objId)}`;

      const top = document.createElement('div');
      top.className = 'global-search-result-top';

      const domainTag = document.createElement('span');
      domainTag.className = 'global-search-domain-tag';
      domainTag.textContent = `${r.domainCode} ${r.domainTitle}`;

      const objId = document.createElement('span');
      objId.className = 'global-search-obj-id';
      objId.textContent = r.objId;

      const arrow = document.createElement('span');
      arrow.className = 'global-search-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';

      top.appendChild(domainTag);
      top.appendChild(objId);
      top.appendChild(arrow);

      const objTitle = document.createElement('div');
      objTitle.className = 'global-search-obj-title';
      appendHighlightedText(objTitle, r.objTitle, trimmed);

      const snippetEl = document.createElement('div');
      snippetEl.className = 'global-search-snippet';
      appendHighlightedText(snippetEl, r.snippet, trimmed);

      const tagsEl = document.createElement('div');
      tagsEl.className = 'global-search-tags';
      for (const badge of r.matchedIn) {
        const tag = document.createElement('span');
        tag.className = 'global-search-tag';
        tag.textContent = badge;
        tagsEl.appendChild(tag);
      }

      link.appendChild(top);
      link.appendChild(objTitle);
      if (r.snippet) {
        link.appendChild(snippetEl);
      }
      if (r.matchedIn.length > 0) {
        link.appendChild(tagsEl);
      }

      link.addEventListener('click', (e) => {
        if (
          currentDomainId &&
          String(r.domainId) === String(currentDomainId) &&
          typeof onSameDomainNavigate === 'function'
        ) {
          e.preventDefault();
          closePopover();
          setMobileSearchOpen(false);
          onSameDomainNavigate(r.objId, trimmed);
        }
      });

      li.appendChild(link);
      ul.appendChild(li);
    }

    popover.appendChild(ul);
    popover.hidden = false;
  }

  async function runSearch(rawValue, { openOnEmpty = false } = {}) {
    const trimmed = String(rawValue ?? '').trim();
    const seq = ++activeSearchSeq;

    if (trimmed.length < 2) {
      // Pre-warm index in the background even if query is short
      ensureIndex().catch(() => {});
      if (openOnEmpty || String(rawValue ?? '').length > 0) {
        renderMessagePopover(
          'Global Search',
          'Enter at least 2 characters to search across all domains.'
        );
      } else {
        closePopover();
      }
      return;
    }

    try {
      const entries = await ensureIndex();
      if (seq !== activeSearchSeq) return;
      const results = searchIndex(entries, trimmed);
      renderResultsPopover(results, trimmed);
    } catch (err) {
      if (seq !== activeSearchSeq) return;
      console.error(err);
      renderMessagePopover(
        'Search Unavailable',
        'Could not load exam data to search. Serve this site over HTTP to enable cross-domain search.'
      );
    }
  }

  input.addEventListener('focus', () => {
    ensureIndex().catch(() => {});
    if (input.value.trim().length >= 1) {
      runSearch(input.value, { openOnEmpty: true });
    }
  });

  input.addEventListener('input', () => {
    if (input.value.length === 0) {
      activeSearchSeq += 1;
      closePopover();
      return;
    }
    runSearch(input.value, { openOnEmpty: false });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch(input.value, { openOnEmpty: true });
  });

  if (mobileToggle) {
    mobileToggle.addEventListener('click', () => {
      const nextOpen = !siteHeader.classList.contains('is-search-open');
      setMobileSearchOpen(nextOpen);
      if (nextOpen) {
        ensureIndex().catch(() => {});
        input.focus();
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!popover.hidden) {
        e.preventDefault();
        closePopover();
        input.focus();
      } else if (siteHeader.classList.contains('is-search-open')) {
        e.preventDefault();
        setMobileSearchOpen(false);
      }
    }
  });

  document.addEventListener('click', (e) => {
    if (!siteHeader.contains(e.target)) {
      closePopover();
      if (siteHeader.classList.contains('is-search-open')) {
        setMobileSearchOpen(false);
      }
    }
  });
}
