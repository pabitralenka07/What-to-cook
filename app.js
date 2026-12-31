(function (root) {
  'use strict';

  const mealHelpers = root.MealApp;
  const mealApi = root.MealApi;

  if (!mealHelpers || !mealApi) {
    return;
  }

  const { embedUrl } = mealHelpers;
  const { API_ERROR_KINDS, fetchRandomMeal } = mealApi;

  const MAX_REPEAT_RETRIES = 3;
  const MAX_HISTORY_ITEMS = 5;
  const YOUTUBE_WATCH_BASE = 'https://www.youtube.com/watch?v=';
  const COPY_STATUS_TIMEOUT_MS = 3500;

  const APP_STATUS = Object.freeze({
    IDLE: 'idle',
    LOADING: 'loading',
    SUCCESS: 'success',
    ERROR: 'error',
  });

  const MESSAGES = Object.freeze({
    LOADING: 'Fetching a random meal…',
    PHOTO_LOADING: 'Loading photo…',
    PHOTO_MISSING: 'No photo available for this meal.',
    PHOTO_ERROR: 'Photo could not be loaded.',
    COPY_SUCCESS: 'Ingredients copied to clipboard.',
    COPY_EMPTY: 'No ingredients to copy.',
    COPY_UNAVAILABLE: 'Clipboard access was denied or unavailable. Please copy from the list.',
    ERROR_NETWORK: 'Could not reach TheMealDB. Check your connection and try again.',
    ERROR_TIMEOUT: 'The request took too long. Please try again.',
    ERROR_RATE_LIMIT: 'Too many requests right now. Please try again in a moment.',
    ERROR_HTTP: 'The recipe service returned an unexpected error. Please try again.',
    ERROR_BAD_JSON: 'Received an unreadable response from the recipe service. Please try again.',
    ERROR_NO_MEAL: 'No meal was returned. Please try again.',
    ERROR_GENERIC: 'Something went wrong while fetching a meal. Please try again.',
  });

  // Single source of truth for application UI state.
  const appState = {
    currentMeal: null,
    status: APP_STATUS.IDLE,
    errorKind: null,
    errorStatus: null,
    history: [],
    abortController: null,
    requestCounter: 0,
    renderedMealId: null,
    copyTimerId: null,
  };

  const dom = {
    getMealBtn: document.getElementById('get-meal-btn'),
    retryBtn: document.getElementById('retry-btn'),
    recentSection: document.getElementById('recent-section'),
    recentList: document.getElementById('recent-list'),
    errorBanner: document.getElementById('error-banner'),
    errorMessage: document.getElementById('error-message'),
    mealRegion: document.getElementById('meal-region'),
    loadingBanner: document.getElementById('loading-banner'),
    loadingText: document.getElementById('loading-text'),
    emptyState: document.getElementById('empty-state'),
    mealArticle: document.getElementById('meal-article'),
    mealTitle: document.getElementById('meal-title'),
    mealBadges: document.getElementById('meal-badges'),
    mealImageFrame: document.querySelector('.meal-image-frame'),
    mealImagePlaceholder: document.getElementById('meal-image-placeholder'),
    mealImagePlaceholderText: document.getElementById('meal-image-placeholder-text'),
    mealImage: document.getElementById('meal-image'),
    copyIngredientsBtn: document.getElementById('copy-ingredients-btn'),
    copyStatus: document.getElementById('copy-status'),
    ingredientsList: document.getElementById('ingredients-list'),
    instructionsList: document.getElementById('instructions-list'),
    instructionsEmpty: document.getElementById('instructions-empty'),
    sourceRow: document.getElementById('source-row'),
    sourceLink: document.getElementById('source-link'),
    videoSection: document.getElementById('video-section'),
    videoFrameBox: document.getElementById('video-frame-box'),
    loadVideoBtn: document.getElementById('load-video-btn'),
    youtubeFallbackLink: document.getElementById('youtube-fallback-link'),
  };

  function getErrorMessage(kind, status) {
    if (kind === API_ERROR_KINDS.HTTP && status === 429) {
      return MESSAGES.ERROR_RATE_LIMIT;
    }

    switch (kind) {
      case API_ERROR_KINDS.NETWORK:
        return MESSAGES.ERROR_NETWORK;
      case API_ERROR_KINDS.TIMEOUT:
        return MESSAGES.ERROR_TIMEOUT;
      case API_ERROR_KINDS.HTTP:
        return MESSAGES.ERROR_HTTP;
      case API_ERROR_KINDS.BAD_JSON:
        return MESSAGES.ERROR_BAD_JSON;
      case API_ERROR_KINDS.NO_MEAL:
        return MESSAGES.ERROR_NO_MEAL;
      default:
        return MESSAGES.ERROR_GENERIC;
    }
  }

  function clearCopyStatus() {
    if (appState.copyTimerId !== null) {
      clearTimeout(appState.copyTimerId);
      appState.copyTimerId = null;
    }
    dom.copyStatus.textContent = '';
  }

  function showCopyStatus(message) {
    clearCopyStatus();
    dom.copyStatus.textContent = message;
    appState.copyTimerId = setTimeout(() => {
      dom.copyStatus.textContent = '';
      appState.copyTimerId = null;
    }, COPY_STATUS_TIMEOUT_MS);
  }

  /**
   * Remove any active YouTube iframe and restore the click-to-load button.
   * Called whenever a new meal is rendered or video is unavailable so an old
   * video never keeps playing in the background.
   */
  function clearVideo() {
    const existingIframe = dom.videoFrameBox.querySelector('iframe');
    if (existingIframe) {
      existingIframe.remove();
    }
    dom.loadVideoBtn.hidden = false;
  }

  /**
   * Create the YouTube iframe only on explicit user click, using embedUrl()
   * so the iframe src is strictly constructed from a validated video ID.
   */
  function loadVideo() {
    const meal = appState.currentMeal;
    if (!meal || !meal.youtubeId) {
      return;
    }

    const src = embedUrl(meal.youtubeId);
    if (!src) {
      return;
    }

    if (dom.videoFrameBox.querySelector('iframe')) {
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.className = 'video-iframe';
    iframe.src = src;
    iframe.title = 'Video for ' + meal.name;
    iframe.loading = 'lazy';
    iframe.allow =
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';

    dom.loadVideoBtn.hidden = true;
    dom.videoFrameBox.appendChild(iframe);
  }

  function setLoading(isLoading) {
    appState.status = isLoading ? APP_STATUS.LOADING : appState.status;
    dom.getMealBtn.disabled = isLoading;
    dom.retryBtn.disabled = isLoading;
    dom.mealRegion.setAttribute('aria-busy', isLoading ? 'true' : 'false');
    dom.loadingText.textContent = MESSAGES.LOADING;
    dom.loadingBanner.hidden = !isLoading;

    if (isLoading) {
      dom.errorBanner.hidden = true;
      appState.errorKind = null;
      appState.errorStatus = null;
    }
  }

  function renderError(kind, status = null) {
    appState.status = APP_STATUS.ERROR;
    appState.errorKind = kind;
    appState.errorStatus = status;

    setLoading(false);
    dom.errorMessage.textContent = getErrorMessage(kind, status);
    dom.errorBanner.hidden = false;

    // Keep any previously loaded meal visible; only show empty state if none exists.
    dom.emptyState.hidden = Boolean(appState.currentMeal);
    dom.mealArticle.hidden = !appState.currentMeal;
  }

  function renderMealImage(meal) {
    dom.mealImage.dataset.mealId = meal.id;

    if (!meal.thumbUrl) {
      dom.mealImage.removeAttribute('src');
      dom.mealImage.alt = '';
      dom.mealImage.hidden = true;
      dom.mealImagePlaceholderText.textContent = MESSAGES.PHOTO_MISSING;
      dom.mealImagePlaceholder.hidden = false;
      return;
    }

    const alreadyLoaded =
      dom.mealImage.getAttribute('src') === meal.thumbUrl &&
      dom.mealImage.complete &&
      dom.mealImage.naturalWidth > 0;

    dom.mealImage.alt = meal.name;
    dom.mealImage.hidden = false;

    if (alreadyLoaded) {
      dom.mealImagePlaceholder.hidden = true;
      return;
    }

    dom.mealImagePlaceholderText.textContent = MESSAGES.PHOTO_LOADING;
    dom.mealImagePlaceholder.hidden = false;
    dom.mealImage.src = meal.thumbUrl;
  }

  function renderBadges(meal) {
    dom.mealBadges.textContent = '';

    const badgeValues = [];
    if (meal.category) {
      badgeValues.push('Category: ' + meal.category);
    }
    if (meal.area) {
      badgeValues.push('Cuisine: ' + meal.area);
    }
    for (let i = 0; i < meal.tags.length; i += 1) {
      badgeValues.push('#' + meal.tags[i]);
    }

    for (let i = 0; i < badgeValues.length; i += 1) {
      const item = document.createElement('li');
      item.className = 'badge';
      // textContent ensures third-party API strings are never parsed as HTML.
      item.textContent = badgeValues[i];
      dom.mealBadges.appendChild(item);
    }

    dom.mealBadges.hidden = badgeValues.length === 0;
  }

  function renderIngredients(meal) {
    dom.ingredientsList.textContent = '';

    for (let i = 0; i < meal.ingredients.length; i += 1) {
      const entry = meal.ingredients[i];
      const item = document.createElement('li');
      item.textContent = entry.measure
        ? entry.measure + ' ' + entry.ingredient
        : entry.ingredient;
      dom.ingredientsList.appendChild(item);
    }

    dom.copyIngredientsBtn.disabled = meal.ingredients.length === 0;
  }

  function renderInstructions(meal) {
    dom.instructionsList.textContent = '';

    if (meal.instructions.length === 0) {
      dom.instructionsList.hidden = true;
      dom.instructionsEmpty.hidden = false;
      return;
    }

    dom.instructionsList.hidden = false;
    dom.instructionsEmpty.hidden = true;

    for (let i = 0; i < meal.instructions.length; i += 1) {
      const item = document.createElement('li');
      item.textContent = meal.instructions[i];
      dom.instructionsList.appendChild(item);
    }
  }

  function renderVideoSection(meal) {
    if (!meal.youtubeId) {
      clearVideo();
      dom.youtubeFallbackLink.removeAttribute('href');
      dom.videoSection.hidden = true;
      return;
    }

    dom.youtubeFallbackLink.href = YOUTUBE_WATCH_BASE + meal.youtubeId;
    dom.videoSection.hidden = false;
  }

  function renderHistory() {
    dom.recentList.textContent = '';

    if (appState.history.length === 0) {
      dom.recentSection.hidden = true;
      return;
    }

    dom.recentSection.hidden = false;
    const currentId = appState.currentMeal ? appState.currentMeal.id : null;

    for (let i = 0; i < appState.history.length; i += 1) {
      const entry = appState.history[i];
      const listItem = document.createElement('li');
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'recent-chip';
      chip.textContent = entry.name;
      chip.dataset.mealId = entry.id;
      if (entry.id === currentId) {
        chip.setAttribute('aria-current', 'true');
      }
      listItem.appendChild(chip);
      dom.recentList.appendChild(listItem);
    }
  }

  function recordHistory(meal) {
    const filtered = appState.history.filter((item) => item.id !== meal.id);
    filtered.unshift(meal);
    if (filtered.length > MAX_HISTORY_ITEMS) {
      filtered.length = MAX_HISTORY_ITEMS;
    }
    appState.history = filtered;
  }

  /**
   * Render a normalized meal into the DOM using textContent and node creation.
   * When focusHeading is true, moves keyboard/screen-reader focus to the <h2>.
   */
  function renderMeal(meal, options = {}) {
    const { focusHeading = true } = options;
    const isDifferentMeal = appState.renderedMealId !== meal.id;

    appState.currentMeal = meal;
    appState.status = APP_STATUS.SUCCESS;
    appState.errorKind = null;
    appState.errorStatus = null;

    setLoading(false);
    dom.errorBanner.hidden = true;
    dom.emptyState.hidden = true;
    dom.mealArticle.hidden = false;

    if (isDifferentMeal) {
      clearVideo();
      clearCopyStatus();
      appState.renderedMealId = meal.id;
    }

    dom.mealTitle.textContent = meal.name;
    renderBadges(meal);
    renderMealImage(meal);
    renderIngredients(meal);
    renderInstructions(meal);

    if (meal.sourceUrl) {
      dom.sourceLink.href = meal.sourceUrl;
      dom.sourceRow.hidden = false;
    } else {
      dom.sourceLink.removeAttribute('href');
      dom.sourceRow.hidden = true;
    }

    renderVideoSection(meal);
    renderHistory();

    if (focusHeading) {
      dom.mealTitle.focus();
    }
  }

  /**
   * Fetch a new random meal with race protection and duplicate-ID avoidance.
   * Rapid clicks abort any previous request and stamp each attempt with a
   * monotonically increasing requestCounter so stale responses are ignored.
   */
  async function handleFetchMeal() {
    if (appState.abortController) {
      appState.abortController.abort();
    }

    const controller = new AbortController();
    appState.abortController = controller;
    appState.requestCounter += 1;
    const requestId = appState.requestCounter;
    const previousMealId = appState.currentMeal ? appState.currentMeal.id : null;

    setLoading(true);

    try {
      let selectedMeal = null;

      for (let attempt = 0; attempt <= MAX_REPEAT_RETRIES; attempt += 1) {
        const candidate = await fetchRandomMeal({ signal: controller.signal });

        // Ignore this response if a newer request or history selection superseded it.
        if (requestId !== appState.requestCounter) {
          return;
        }

        selectedMeal = candidate;
        if (!previousMealId || candidate.id !== previousMealId) {
          break;
        }
      }

      if (requestId !== appState.requestCounter || !selectedMeal) {
        return;
      }

      appState.abortController = null;
      recordHistory(selectedMeal);
      renderMeal(selectedMeal, { focusHeading: true });
    } catch (err) {
      if (requestId !== appState.requestCounter) {
        return;
      }
      if (err && err.kind === API_ERROR_KINDS.ABORTED) {
        return;
      }

      appState.abortController = null;
      const errorKind = err && err.kind ? err.kind : API_ERROR_KINDS.NETWORK;
      const errorStatus = err && typeof err.status === 'number' ? err.status : null;
      renderError(errorKind, errorStatus);
    }
  }

  function handleSelectRecentMeal(event) {
    const target = event.target instanceof Element ? event.target.closest('.recent-chip') : null;
    if (!target) {
      return;
    }

    const mealId = target.dataset.mealId;
    const found = appState.history.find((item) => item.id === mealId);
    if (!found) {
      return;
    }

    // Cancel any in-flight random fetch so it cannot overwrite the chosen recent meal.
    if (appState.abortController) {
      appState.abortController.abort();
      appState.abortController = null;
    }
    appState.requestCounter += 1;

    renderMeal(found, { focusHeading: true });
  }

  async function handleCopyIngredients() {
    const meal = appState.currentMeal;
    if (!meal || meal.ingredients.length === 0) {
      showCopyStatus(MESSAGES.COPY_EMPTY);
      return;
    }

    const text = meal.ingredients
      .map((entry) => (entry.measure ? entry.measure + ' ' + entry.ingredient : entry.ingredient))
      .join('\n');

    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
      showCopyStatus(MESSAGES.COPY_UNAVAILABLE);
      return;
    }

    try {
      await navigator.clipboard.writeText(text);
      showCopyStatus(MESSAGES.COPY_SUCCESS);
    } catch {
      showCopyStatus(MESSAGES.COPY_UNAVAILABLE);
    }
  }

  function handleImageLoad() {
    const meal = appState.currentMeal;
    if (!meal || dom.mealImage.dataset.mealId !== meal.id) {
      return;
    }
    dom.mealImagePlaceholder.hidden = true;
    dom.mealImage.hidden = false;
  }

  function handleImageError() {
    const meal = appState.currentMeal;
    if (!meal || dom.mealImage.dataset.mealId !== meal.id) {
      return;
    }
    dom.mealImage.removeAttribute('src');
    dom.mealImage.hidden = true;
    dom.mealImagePlaceholderText.textContent = MESSAGES.PHOTO_ERROR;
    dom.mealImagePlaceholder.hidden = false;
  }

  function init() {
    dom.getMealBtn.addEventListener('click', handleFetchMeal);
    dom.retryBtn.addEventListener('click', handleFetchMeal);
    dom.recentList.addEventListener('click', handleSelectRecentMeal);
    dom.copyIngredientsBtn.addEventListener('click', handleCopyIngredients);
    dom.loadVideoBtn.addEventListener('click', loadVideo);
    dom.mealImage.addEventListener('load', handleImageLoad);
    dom.mealImage.addEventListener('error', handleImageError);
  }

  init();
})(typeof globalThis !== 'undefined' ? globalThis : window);
