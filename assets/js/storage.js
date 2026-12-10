const PROGRESS_STORAGE_KEY = 'secplus_sy0801_progress_v1';

// In-memory fallback if localStorage is unavailable or blocked
let memoryFallback = {};

function sanitizeProgress(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const clean = {};
  for (const [key, val] of Object.entries(raw)) {
    if (val === true && typeof key === 'string' && key.length > 0) {
      clean[key] = true;
    }
  }
  return clean;
}

/**
 * Load saved topic completion map `{ [topicId]: true }` from localStorage.
 */
export function loadProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) {
      return { ...memoryFallback };
    }
    const parsed = JSON.parse(raw);
    const clean = sanitizeProgress(parsed);
    memoryFallback = clean;
    return { ...clean };
  } catch {
    return { ...memoryFallback };
  }
}

/**
 * Persist progress map `{ [topicId]: true }` to localStorage with in-memory fallback.
 */
export function saveProgress(progress) {
  const clean = sanitizeProgress(progress);
  memoryFallback = { ...clean };
  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Keep memoryFallback when storage quota or access fails
  }
  return { ...clean };
}

/**
 * Toggle a single topic ID and return the updated progress map.
 */
export function setTopicChecked(topicId, checked) {
  const progress = loadProgress();
  if (checked) {
    progress[String(topicId)] = true;
  } else {
    delete progress[String(topicId)];
  }
  return saveProgress(progress);
}

/**
 * Check or uncheck all topics belonging to an objective and return updated progress.
 */
export function setObjectiveChecked(objective, checked) {
  const progress = loadProgress();
  const topics = Array.isArray(objective?.topics) ? objective.topics : [];
  for (const topic of topics) {
    if (!topic || topic.id === undefined || topic.id === null) continue;
    const key = String(topic.id);
    if (checked) {
      progress[key] = true;
    } else {
      delete progress[key];
    }
  }
  return saveProgress(progress);
}

/**
 * Compute completion stats for a single objective.
 */
export function getObjectiveStats(objective, progress = loadProgress()) {
  const topics = Array.isArray(objective?.topics) ? objective.topics : [];
  const totalTopics = topics.length;
  let completedTopics = 0;

  for (const topic of topics) {
    if (topic && progress[String(topic.id)] === true) {
      completedTopics += 1;
    }
  }

  let status = 'empty';
  if (totalTopics > 0 && completedTopics === totalTopics) {
    status = 'complete';
  } else if (completedTopics > 0) {
    status = 'partial';
  }

  return {
    completedTopics,
    totalTopics,
    status
  };
}

/**
 * Compute aggregated objective & topic-group stats for an entire domain.
 */
export function getDomainStats(domainData, progress = loadProgress()) {
  const objectives = Array.isArray(domainData?.objectives)
    ? domainData.objectives
    : [];

  const totalObjectives = objectives.length;
  let completedObjectives = 0;
  let totalTopics = 0;
  let completedTopics = 0;

  for (const objective of objectives) {
    const stats = getObjectiveStats(objective, progress);
    totalTopics += stats.totalTopics;
    completedTopics += stats.completedTopics;
    if (stats.status === 'complete') {
      completedObjectives += 1;
    }
  }

  const percent =
    totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  return {
    completedObjectives,
    totalObjectives,
    completedTopics,
    totalTopics,
    percent
  };
}

/**
 * Clear all study progress from localStorage and in-memory fallback.
 */
export function resetAllProgress() {
  memoryFallback = {};
  try {
    localStorage.removeItem(PROGRESS_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
  return {};
}
