(function (root) {
  'use strict';

  const MAX_INGREDIENT_SLOTS = 20;
  const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
  const YOUTUBE_EMBED_ORIGIN = 'https://www.youtube-nocookie.com/embed/';

  const YOUTUBE_STANDARD_HOSTS = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'youtube-nocookie.com',
    'www.youtube-nocookie.com',
  ]);
  const YOUTUBE_SHORT_HOSTS = new Set(['youtu.be', 'www.youtu.be']);

  // Matches standalone step marker lines (like "step 1" in TheMealDB) or leading
  // prefixes ("1. ", "2) ", "Step 1: ") so an <ol> does not show doubled numbers.
  const STANDALONE_STEP_PATTERN = /^(?:step\s+\d+|\d+[.)]?)\s*[:.-]?\s*$/i;
  const LEADING_STEP_PATTERN = /^(?:step\s+\d+\s*[:.-]\s*|\d+[.)]\s+)/i;

  /**
   * Safely convert an unknown value into a trimmed string.
   * Non-strings (including null/undefined) return "" so "null" or "undefined"
   * can never leak into UI output.
   */
  function toTrimmedString(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  /**
   * Parse a URL string and allow only the specified protocols.
   * Uses the standard URL parser inside try/catch so malformed strings
   * or dangerous schemes (like javascript:) return null without throwing.
   */
  function parseAllowedUrl(value, allowedProtocols) {
    const trimmed = toTrimmedString(value);
    if (!trimmed) {
      return null;
    }

    try {
      const parsed = new URL(trimmed);
      if (!allowedProtocols.has(parsed.protocol)) {
        return null;
      }
      return parsed.href;
    } catch {
      return null;
    }
  }

  function parseHttpsUrl(value) {
    return parseAllowedUrl(value, new Set(['https:']));
  }

  function parseHttpOrHttpsUrl(value) {
    return parseAllowedUrl(value, new Set(['https:', 'http:']));
  }

  /**
   * Extract ordered ingredients and measures from TheMealDB's flattened
   * strIngredient1..20 and strMeasure1..20 keys.
   *
   * Why loop 1..20 explicitly:
   * The API models a variable-length ingredient list as 20 flat numbered keys.
   * Iterating numerically from 1 to 20 preserves recipe order even if the JSON
   * keys arrive out of order or contain gaps, while dropping unused slots.
   */
  function extractIngredients(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return [];
    }

    const ingredients = [];
    for (let slot = 1; slot <= MAX_INGREDIENT_SLOTS; slot += 1) {
      const ingredient = toTrimmedString(raw['strIngredient' + slot]);
      if (!ingredient) {
        continue;
      }
      const measure = toTrimmedString(raw['strMeasure' + slot]);
      ingredients.push({ ingredient, measure });
    }

    return ingredients;
  }

  /**
   * Split raw instruction text into clean step strings.
   *
   * Decision: the app renders instructions in an <ol>, so standalone step headers
   * ("step 1", "STEP 2") and leading step numbers ("1. ", "2) ") are stripped
   * before dropping blank lines. Decimal quantities like "1.5 cups" are preserved.
   */
  function splitInstructions(rawInstructions) {
    if (typeof rawInstructions !== 'string') {
      return [];
    }

    const lines = rawInstructions.split(/\r?\n/);
    const steps = [];

    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = lines[i].trim();
      if (!trimmed || STANDALONE_STEP_PATTERN.test(trimmed)) {
        continue;
      }
      const cleaned = trimmed.replace(LEADING_STEP_PATTERN, '').trim();
      if (cleaned) {
        steps.push(cleaned);
      }
    }

    return steps;
  }

  /**
   * Parse comma-separated tags into a trimmed, non-empty string array.
   */
  function parseTags(rawTags) {
    if (typeof rawTags !== 'string') {
      return [];
    }

    return rawTags
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
  }

  /**
   * Extract and validate an 11-character YouTube video ID from supported URL forms:
   * - youtube.com/watch?v=ID
   * - youtu.be/ID
   * - youtube.com/embed/ID
   *
   * Hostnames are matched against an exact allowlist after URL parsing so
   * lookalike domains (such as youtube.com.evil.com) and non-HTTP(S) schemes
   * are always rejected.
   */
  function extractYouTubeId(url) {
    const trimmed = toTrimmedString(url);
    if (!trimmed) {
      return null;
    }

    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return null;
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }

    const hostname = parsed.hostname.toLowerCase();
    let candidate = null;

    if (YOUTUBE_SHORT_HOSTS.has(hostname)) {
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.length === 1) {
        candidate = segments[0];
      }
    } else if (YOUTUBE_STANDARD_HOSTS.has(hostname)) {
      if (parsed.pathname === '/watch') {
        candidate = parsed.searchParams.get('v');
      } else if (parsed.pathname.startsWith('/embed/')) {
        const segments = parsed.pathname.slice('/embed/'.length).split('/').filter(Boolean);
        if (segments.length === 1) {
          candidate = segments[0];
        }
      }
    }

    if (typeof candidate !== 'string' || !YOUTUBE_ID_PATTERN.test(candidate)) {
      return null;
    }

    return candidate;
  }

  /**
   * Build the privacy-enhanced YouTube embed URL from a validated ID.
   *
   * Why this is the only way iframe src is built:
   * Using raw API strings in an iframe src could allow unsafe schemes or
   * unexpected origins. Reconstructing from a validated 11-character ID
   * guarantees the iframe only ever loads from youtube-nocookie.com.
   */
  function embedUrl(id) {
    if (typeof id !== 'string' || !YOUTUBE_ID_PATTERN.test(id)) {
      return null;
    }
    return YOUTUBE_EMBED_ORIGIN + id;
  }

  /**
   * Normalize a raw TheMealDB meal object into the app's canonical shape.
   * Returns null if raw is invalid or lacks a usable id or name.
   * Raw text fields are preserved without HTML escaping because the UI renders
   * all API strings safely via textContent rather than innerHTML.
   */
  function normalizeMeal(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }

    const id = toTrimmedString(raw.idMeal);
    const name = toTrimmedString(raw.strMeal);
    if (!id || !name) {
      return null;
    }

    return {
      id,
      name,
      category: toTrimmedString(raw.strCategory),
      area: toTrimmedString(raw.strArea),
      tags: parseTags(raw.strTags),
      thumbUrl: parseHttpsUrl(raw.strMealThumb),
      instructions: splitInstructions(raw.strInstructions),
      ingredients: extractIngredients(raw),
      youtubeId: extractYouTubeId(raw.strYoutube),
      sourceUrl: parseHttpOrHttpsUrl(raw.strSource),
    };
  }

  const mealModule = {
    MAX_INGREDIENT_SLOTS,
    YOUTUBE_EMBED_ORIGIN,
    normalizeMeal,
    extractIngredients,
    splitInstructions,
    extractYouTubeId,
    embedUrl,
    parseHttpsUrl,
    parseHttpOrHttpsUrl,
    parseTags,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = mealModule;
  }

  if (root) {
    root.MealApp = mealModule;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
