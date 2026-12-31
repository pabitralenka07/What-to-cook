(function (root) {
  'use strict';

  const mealHelpers =
    typeof require === 'function' && typeof module !== 'undefined' && module.exports
      ? require('./meal.js')
      : root && root.MealApp;

  // Free test key ("1") is intended for development and learning only;
  // production apps should replace it with a paid TheMealDB API key.
  const API_CONFIG = Object.freeze({
    BASE_URL: 'https://www.themealdb.com/api/json/v1',
    TEST_API_KEY: '1',
    RANDOM_ENDPOINT: 'random.php',
    DEFAULT_TIMEOUT_MS: 8000,
  });

  const RANDOM_MEAL_URL =
    API_CONFIG.BASE_URL + '/' + API_CONFIG.TEST_API_KEY + '/' + API_CONFIG.RANDOM_ENDPOINT;

  const API_ERROR_KINDS = Object.freeze({
    NETWORK: 'NETWORK',
    TIMEOUT: 'TIMEOUT',
    HTTP: 'HTTP',
    BAD_JSON: 'BAD_JSON',
    NO_MEAL: 'NO_MEAL',
    ABORTED: 'ABORTED',
  });

  /**
   * Typed error carrying a stable `kind` (and optional HTTP `status`)
   * so the UI can display friendly messages without exposing raw internals.
   */
  class ApiError extends Error {
    constructor(kind, message, status = null) {
      super(message);
      this.name = 'ApiError';
      this.kind = kind;
      this.status = status;
    }
  }

  /**
   * Fetch one random meal from TheMealDB and return a normalized meal object.
   * Combines an optional caller AbortSignal with an 8s default timeout so slow
   * networks or superseded requests cancel cleanly.
   */
  async function fetchRandomMeal(options = {}) {
    const { signal = null, timeoutMs = API_CONFIG.DEFAULT_TIMEOUT_MS } = options || {};

    if (!mealHelpers || typeof mealHelpers.normalizeMeal !== 'function') {
      throw new ApiError(API_ERROR_KINDS.NO_MEAL, 'Meal normalizer is unavailable');
    }

    if (typeof fetch !== 'function') {
      throw new ApiError(API_ERROR_KINDS.NETWORK, 'Fetch API is unavailable');
    }

    if (signal && signal.aborted) {
      throw new ApiError(API_ERROR_KINDS.ABORTED, 'Request was aborted');
    }

    const effectiveTimeoutMs =
      typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
        ? timeoutMs
        : API_CONFIG.DEFAULT_TIMEOUT_MS;

    const controller = new AbortController();
    let timedOut = false;
    let abortedByCaller = false;

    const onCallerAbort = () => {
      abortedByCaller = true;
      controller.abort();
    };

    if (signal) {
      signal.addEventListener('abort', onCallerAbort, { once: true });
    }

    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, effectiveTimeoutMs);

    try {
      let response;
      try {
        response = await fetch(RANDOM_MEAL_URL, { signal: controller.signal });
      } catch (err) {
        if (timedOut) {
          throw new ApiError(API_ERROR_KINDS.TIMEOUT, 'Request timed out');
        }
        if (abortedByCaller || (signal && signal.aborted) || (err && err.name === 'AbortError')) {
          throw new ApiError(API_ERROR_KINDS.ABORTED, 'Request was aborted');
        }
        throw new ApiError(API_ERROR_KINDS.NETWORK, 'Network request failed');
      }

      if (!response.ok) {
        throw new ApiError(
          API_ERROR_KINDS.HTTP,
          'Unexpected HTTP status: ' + response.status,
          response.status
        );
      }

      let payload;
      try {
        payload = await response.json();
      } catch (err) {
        if (timedOut) {
          throw new ApiError(API_ERROR_KINDS.TIMEOUT, 'Request timed out while reading response');
        }
        if (abortedByCaller || (signal && signal.aborted) || (err && err.name === 'AbortError')) {
          throw new ApiError(API_ERROR_KINDS.ABORTED, 'Request was aborted');
        }
        throw new ApiError(API_ERROR_KINDS.BAD_JSON, 'Failed to parse JSON response');
      }

      if (!payload || typeof payload !== 'object' || !Array.isArray(payload.meals) || payload.meals.length === 0) {
        throw new ApiError(API_ERROR_KINDS.NO_MEAL, 'API returned no meals');
      }

      const normalized = mealHelpers.normalizeMeal(payload.meals[0]);
      if (!normalized) {
        throw new ApiError(API_ERROR_KINDS.NO_MEAL, 'API returned an unusable meal');
      }

      return normalized;
    } finally {
      clearTimeout(timeoutId);
      if (signal) {
        signal.removeEventListener('abort', onCallerAbort);
      }
    }
  }

  const apiModule = {
    API_CONFIG,
    RANDOM_MEAL_URL,
    API_ERROR_KINDS,
    ApiError,
    fetchRandomMeal,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = apiModule;
  }

  if (root) {
    root.MealApi = apiModule;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
