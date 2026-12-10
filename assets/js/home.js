import { initThemeToggle } from './theme.js';
import { initGlobalSearch } from './global-search.js';
import {
  loadProgress,
  getDomainStats,
  resetAllProgress
} from './storage.js';

const FALLBACK_DOMAINS = [
  {
    id: 1,
    code: '1.0',
    title: 'General Security Concepts',
    weight: 16,
    slug: '1-general-security-concepts.html'
  },
  {
    id: 2,
    code: '2.0',
    title: 'Threats, Vulnerabilities, and Attacks',
    weight: 24,
    slug: '2-threats-vulnerabilities-attacks.html'
  },
  {
    id: 3,
    code: '3.0',
    title: 'Security Architecture',
    weight: 19,
    slug: '3-security-architecture.html'
  },
  {
    id: 4,
    code: '4.0',
    title: 'Security Operations',
    weight: 27,
    slug: '4-security-operations.html'
  },
  {
    id: 5,
    code: '5.0',
    title: 'Security Program Management and Oversight',
    weight: 14,
    slug: '5-security-program-management.html'
  }
];

function showProtocolNotice(message) {
  const existing = document.getElementById('data-load-notice');
  if (existing) {
    existing.hidden = false;
    return;
  }
  const main = document.querySelector('main');
  if (!main) return;

  const banner = document.createElement('div');
  banner.id = 'data-load-notice';
  banner.className = 'container';
  banner.innerHTML = `
    <div class="notice-banner" role="alert">
      <strong>Unable to load exam objective data.</strong> ${message}
      If you opened this file directly via <code>file://</code>, serve the repository over HTTP instead
      (for example: <code>python3 -m http.server 8000</code> and open <code>http://localhost:8000</code>, or deploy to GitHub Pages).
    </div>
  `;
  main.prepend(banner);
}

function normalizeDomainMeta(examData, domainDataList, studyDataList = []) {
  const rawDomains = Array.isArray(examData?.domains) ? examData.domains : [];
  return FALLBACK_DOMAINS.map((fallback, index) => {
    const fromExam =
      rawDomains.find((d) => String(d.id) === String(fallback.id)) ||
      rawDomains[index] ||
      {};
    const fromFile = domainDataList[index] || {};
    const studyData = studyDataList[index] || null;
    const rawWeight =
      fromExam.weight ??
      fromExam.weightPercent ??
      fromExam.percentage ??
      fromFile.weight ??
      fallback.weight;
    const weight = Number(String(rawWeight).replace('%', '')) || fallback.weight;
    const rawHref = fromExam.href || fromExam.path || fromExam.slug || fallback.slug;
    const href = rawHref.startsWith('sections/')
      ? rawHref
      : `sections/${rawHref.endsWith('.html') ? rawHref : `${rawHref}.html`}`;

    return {
      id: fallback.id,
      code: fromExam.code || fromFile.code || fallback.code,
      title: fromExam.title || fromFile.title || fallback.title,
      weight,
      href,
      summary: fromExam.summary || fromExam.description || fromFile.description || fromFile.summary || '',
      data: fromFile,
      studyData
    };
  });
}

function renderWeightBar(domains) {
  const weightBar = document.getElementById('weight-bar');
  if (!weightBar) return;

  weightBar.innerHTML = '';
  for (const domain of domains) {
    const seg = document.createElement('a');
    seg.className = 'weight-segment';
    seg.href = domain.href;
    seg.dataset.domain = String(domain.id);
    seg.style.width = `${domain.weight}%`;
    const tooltip = `${domain.code} ${domain.title} (${domain.weight}%)`;
    seg.title = tooltip;
    seg.setAttribute('data-tooltip', tooltip);
    seg.setAttribute('aria-label', `${tooltip} — Open domain`);
    seg.textContent = `${domain.weight}%`;
    weightBar.appendChild(seg);
  }
}

const DEFAULT_PLAYLIST_ID = 'PLG49S3nxzAnl4QDVqK-hOnoqcSKEIDDuv';

function countDomainVideos(domainData) {
  const objectives = Array.isArray(domainData?.objectives) ? domainData.objectives : [];
  return objectives.reduce(
    (sum, obj) => sum + (Array.isArray(obj.videos) ? obj.videos.length : 0),
    0
  );
}

function countDomainFlashcards(studyData) {
  const objectives = studyData?.objectives;
  if (!objectives || typeof objectives !== 'object') return 0;
  return Object.values(objectives).reduce(
    (sum, card) =>
      sum + (Array.isArray(card?.flashcards) ? card.flashcards.length : 0),
    0
  );
}

function hydrateVideoCourse(examData) {
  const course = examData?.videoCourse;
  if (!course) return;

  const playlistId = course.playlistId || DEFAULT_PLAYLIST_ID;
  const sourceExam = course.sourceExam || 'SY0-701';
  const totalVideos = course.videoCount ?? course.totalVideos ?? 121;
  const totalDuration = course.totalDuration || '15h 11m';

  const badgeEl = document.getElementById('video-course-badge');
  if (badgeEl) {
    badgeEl.textContent = `${sourceExam} · ${totalVideos} videos · ${totalDuration}`;
  }

  const descEl = document.getElementById('video-course-description');
  const noteText = course.description || course.note || course.mappingNote;
  if (descEl && noteText) {
    descEl.textContent = noteText;
  }

  const introLink = document.getElementById('intro-video-link');
  if (introLink && course.introVideo) {
    const intro = course.introVideo;
    if (intro.url) {
      introLink.href = intro.url;
    } else if (intro.videoId) {
      introLink.href = `https://www.youtube.com/watch?v=${encodeURIComponent(intro.videoId)}&list=${encodeURIComponent(playlistId)}`;
    }
    const introTitleEl = introLink.querySelector('.video-course-link-title');
    if (introTitleEl && intro.title) {
      introTitleEl.textContent = intro.title;
    }
    const introBadgeEl = introLink.querySelector('.video-source-badge');
    if (introBadgeEl) {
      const derivedBadge = [intro.sourceExam, intro.sourceObjective]
        .filter(Boolean)
        .join(' ')
        .trim();
      introBadgeEl.textContent =
        intro.badge || intro.label || derivedBadge || `${sourceExam} Intro`;
    }
    const introDurationEl = introLink.querySelector('.video-duration');
    if (introDurationEl && intro.duration) {
      introDurationEl.textContent = intro.duration;
    }
  }

  const playlistLink = document.getElementById('playlist-link');
  if (playlistLink) {
    playlistLink.href =
      course.playlistUrl ||
      `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
    const playlistTitleEl = playlistLink.querySelector('.video-course-link-title');
    if (playlistTitleEl) {
      playlistTitleEl.textContent =
        course.playlistLabel ||
        `Open Full YouTube Playlist (${totalVideos} videos · ${totalDuration})`;
    }
  }
}

function updateProgressUI(domains) {
  const progress = loadProgress();
  let totalCompletedObjectives = 0;
  let totalObjectives = 0;
  let totalCompletedTopics = 0;
  let totalTopics = 0;

  for (const domain of domains) {
    const stats = getDomainStats(domain.data, progress);
    const cardCount = countDomainFlashcards(domain.studyData);
    const videoCount = countDomainVideos(domain.data);
    totalCompletedObjectives += stats.completedObjectives;
    totalObjectives += stats.totalObjectives;
    totalCompletedTopics += stats.completedTopics;
    totalTopics += stats.totalTopics;

    const card = document.querySelector(`[data-domain-card="${domain.id}"]`);
    if (card) {
      const progressText = card.querySelector('.domain-card-progress-text');
      if (progressText) {
        const parts = [`${stats.completedObjectives} / ${stats.totalObjectives} objectives`];
        if (cardCount > 0) {
          parts.push(`${cardCount} ${cardCount === 1 ? 'card' : 'cards'}`);
        }
        if (videoCount > 0) {
          parts.push(`${videoCount} ${videoCount === 1 ? 'video' : 'videos'}`);
        }
        progressText.textContent =
          parts.length > 1 ? parts.join(' · ') : `${parts[0]} studied`;
      }
      const summaryEl = card.querySelector('.domain-card-summary');
      if (summaryEl && domain.summary) {
        summaryEl.textContent = domain.summary;
      }
    }

    const fillEl = document.getElementById(`domain-progress-fill-${domain.id}`);
    if (fillEl) {
      fillEl.style.width = `${stats.percent}%`;
    }
  }

  const overallPercent =
    totalTopics > 0 ? Math.round((totalCompletedTopics / totalTopics) * 100) : 0;

  const overallText = document.getElementById('overall-progress-text');
  if (overallText) {
    overallText.textContent = `${totalCompletedObjectives} / ${totalObjectives} objectives · ${totalCompletedTopics} / ${totalTopics} topic groups (${overallPercent}%)`;
  }

  const overallFill = document.getElementById('overall-progress-fill');
  if (overallFill) {
    overallFill.style.width = `${overallPercent}%`;
  }

  const resetBtn = document.getElementById('reset-progress-btn');
  if (resetBtn) {
    const hasProgress = totalCompletedTopics > 0;
    resetBtn.disabled = !hasProgress;
    resetBtn.hidden = !hasProgress;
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

async function initHomePage() {
  initThemeToggle('theme-toggle');
  initGlobalSearch({ basePath: '' });

  try {
    const [
      examData,
      d1,
      d2,
      d3,
      d4,
      d5,
      s1,
      s2,
      s3,
      s4,
      s5
    ] = await Promise.all([
      fetchJson('data/exam.json'),
      fetchJson('data/domains/domain-1.json'),
      fetchJson('data/domains/domain-2.json'),
      fetchJson('data/domains/domain-3.json'),
      fetchJson('data/domains/domain-4.json'),
      fetchJson('data/domains/domain-5.json'),
      fetchOptionalJson('data/study/domain-1-cards.json'),
      fetchOptionalJson('data/study/domain-2-cards.json'),
      fetchOptionalJson('data/study/domain-3-cards.json'),
      fetchOptionalJson('data/study/domain-4-cards.json'),
      fetchOptionalJson('data/study/domain-5-cards.json')
    ]);

    const domains = normalizeDomainMeta(
      examData,
      [d1, d2, d3, d4, d5],
      [s1, s2, s3, s4, s5]
    );
    renderWeightBar(domains);
    hydrateVideoCourse(examData);
    updateProgressUI(domains);

    const resetBtn = document.getElementById('reset-progress-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        const confirmed = window.confirm(
          'Reset all saved SY0-801 study progress across all 5 domains?'
        );
        if (!confirmed) return;
        resetAllProgress();
        updateProgressUI(domains);
      });
    }

    // Sync progress if user navigates back via browser bfcache or edits in another tab
    window.addEventListener('pageshow', () => updateProgressUI(domains));
    window.addEventListener('storage', () => updateProgressUI(domains));
  } catch (err) {
    console.error(err);
    showProtocolNotice('Could not fetch JSON files from data/.');
  }
}

initHomePage();
