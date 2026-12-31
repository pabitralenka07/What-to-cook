'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeMeal,
  extractIngredients,
  splitInstructions,
  extractYouTubeId,
  embedUrl,
} = require('../meal.js');

// Real API response captured from https://www.themealdb.com/api/json/v1/1/random.php
const REAL_MEAL_FIXTURE = {
  idMeal: '53206',
  strMeal: 'Thai chicken cakes with sweet chilli sauce',
  strMealAlternate: null,
  strCategory: 'Chicken',
  strArea: 'Thai',
  strCountry: 'Thailand',
  strInstructions:
    'step 1\r\nToss the chicken, garlic, ginger, onion, coriander and chilli into a food processor and season well. Blitz until the chicken is finely ground and everything is well mixed. Use your hands to shape six small cakes.\r\n\r\nstep 2\r\nHeat the oil in a frying pan, then fry the cakes over a medium heat for about 6-8 mins, turning once. Serve hot, with sweet chilli sauce, lime wedges, coriander, shredded spring onion and red chilli.',
  strMealThumb: 'https://www.themealdb.com/images/media/meals/6s3i3p1763488540.jpg',
  strTags: null,
  strYoutube: 'https://www.youtube.com/watch?v=pT0WoqUZXw0',
  strIngredient1: 'Chicken Breast',
  strIngredient2: 'Garlic',
  strIngredient3: 'Ginger',
  strIngredient4: 'Onion',
  strIngredient5: 'Coriander',
  strIngredient6: 'Green Chilli',
  strIngredient7: 'Olive Oil',
  strIngredient8: 'sweet chilli sauce',
  strIngredient9: 'Lime',
  strIngredient10: 'Spring Onions',
  strIngredient11: 'Red Chilli',
  strIngredient12: '',
  strIngredient13: '',
  strIngredient14: '',
  strIngredient15: '',
  strIngredient16: '',
  strIngredient17: '',
  strIngredient18: '',
  strIngredient19: '',
  strIngredient20: '',
  strMeasure1: '2 large',
  strMeasure2: '1 clove',
  strMeasure3: '1 small',
  strMeasure4: '1 chopped',
  strMeasure5: '4 tbs',
  strMeasure6: '1 chopped',
  strMeasure7: '2 tblsp',
  strMeasure8: 'To serve',
  strMeasure9: 'To serve',
  strMeasure10: 'Chopped',
  strMeasure11: 'Chopped',
  strMeasure12: ' ',
  strMeasure13: ' ',
  strMeasure14: ' ',
  strMeasure15: ' ',
  strMeasure16: ' ',
  strMeasure17: ' ',
  strMeasure18: ' ',
  strMeasure19: ' ',
  strMeasure20: ' ',
  strSource: 'https://www.bbcgoodfood.com/recipes/thai-chicken-cakes-sweet-chilli-sauce',
  strImageSource: null,
  strCreativeCommonsConfirmed: null,
  dateModified: '2025-11-18 17:53:14',
};

describe('normalizeMeal', () => {
  it('normalizes a full realistic API response fixture', () => {
    const meal = normalizeMeal(REAL_MEAL_FIXTURE);

    assert.deepEqual(meal, {
      id: '53206',
      name: 'Thai chicken cakes with sweet chilli sauce',
      category: 'Chicken',
      area: 'Thai',
      tags: [],
      thumbUrl: 'https://www.themealdb.com/images/media/meals/6s3i3p1763488540.jpg',
      instructions: [
        'Toss the chicken, garlic, ginger, onion, coriander and chilli into a food processor and season well. Blitz until the chicken is finely ground and everything is well mixed. Use your hands to shape six small cakes.',
        'Heat the oil in a frying pan, then fry the cakes over a medium heat for about 6-8 mins, turning once. Serve hot, with sweet chilli sauce, lime wedges, coriander, shredded spring onion and red chilli.',
      ],
      ingredients: [
        { ingredient: 'Chicken Breast', measure: '2 large' },
        { ingredient: 'Garlic', measure: '1 clove' },
        { ingredient: 'Ginger', measure: '1 small' },
        { ingredient: 'Onion', measure: '1 chopped' },
        { ingredient: 'Coriander', measure: '4 tbs' },
        { ingredient: 'Green Chilli', measure: '1 chopped' },
        { ingredient: 'Olive Oil', measure: '2 tblsp' },
        { ingredient: 'sweet chilli sauce', measure: 'To serve' },
        { ingredient: 'Lime', measure: 'To serve' },
        { ingredient: 'Spring Onions', measure: 'Chopped' },
        { ingredient: 'Red Chilli', measure: 'Chopped' },
      ],
      youtubeId: 'pT0WoqUZXw0',
      sourceUrl: 'https://www.bbcgoodfood.com/recipes/thai-chicken-cakes-sweet-chilli-sauce',
    });
  });

  it('handles fewer than 20 ingredients, gaps, and out-of-order slot keys', () => {
    const outOfOrderMeal = {
      idMeal: '99',
      strMeal: 'Gap Soup',
      strIngredient10: 'Pepper',
      strMeasure10: '1 pinch',
      strIngredient2: '',
      strMeasure2: 'unused',
      strIngredient5: 'Water',
      strMeasure5: null,
      strIngredient1: 'Salt',
      strMeasure1: '1 tsp',
    };

    const meal = normalizeMeal(outOfOrderMeal);
    assert.deepEqual(meal.ingredients, [
      { ingredient: 'Salt', measure: '1 tsp' },
      { ingredient: 'Water', measure: '' },
      { ingredient: 'Pepper', measure: '1 pinch' },
    ]);
  });

  it('handles null, whitespace-only fields, and missing measures without emitting "null" or "undefined"', () => {
    const meal = normalizeMeal({
      idMeal: ' 123 ',
      strMeal: '  Simple Salad  ',
      strCategory: null,
      strArea: '   ',
      strTags: ' Fresh, , Quick , ',
      strIngredient1: ' Lettuce ',
      strMeasure1: undefined,
      strIngredient2: '   ',
      strMeasure2: '2 cups',
      strIngredient3: null,
      strMeasure3: null,
      strIngredient4: 'Olive Oil',
      strMeasure4: '  ',
    });

    assert.equal(meal.id, '123');
    assert.equal(meal.name, 'Simple Salad');
    assert.equal(meal.category, '');
    assert.equal(meal.area, '');
    assert.deepEqual(meal.tags, ['Fresh', 'Quick']);
    assert.deepEqual(meal.ingredients, [
      { ingredient: 'Lettuce', measure: '' },
      { ingredient: 'Olive Oil', measure: '' },
    ]);
  });

  it('accepts only https thumbnails and rejects http or javascript URLs', () => {
    const missing = normalizeMeal({ idMeal: '1', strMeal: 'A', strMealThumb: null });
    const httpThumb = normalizeMeal({
      idMeal: '1',
      strMeal: 'A',
      strMealThumb: 'http://www.themealdb.com/images/meal.jpg',
    });
    const jsThumb = normalizeMeal({
      idMeal: '1',
      strMeal: 'A',
      strMealThumb: 'javascript:alert(1)',
    });
    const httpsThumb = normalizeMeal({
      idMeal: '1',
      strMeal: 'A',
      strMealThumb: 'https://www.themealdb.com/images/meal.jpg',
    });

    assert.equal(missing.thumbUrl, null);
    assert.equal(httpThumb.thumbUrl, null);
    assert.equal(jsThumb.thumbUrl, null);
    assert.equal(httpsThumb.thumbUrl, 'https://www.themealdb.com/images/meal.jpg');
  });

  it('accepts only http/https sourceUrl values', () => {
    const httpSource = normalizeMeal({
      idMeal: '1',
      strMeal: 'A',
      strSource: 'http://example.com/recipe',
    });
    const jsSource = normalizeMeal({
      idMeal: '1',
      strMeal: 'A',
      strSource: 'javascript:alert(1)',
    });

    assert.equal(httpSource.sourceUrl, 'http://example.com/recipe');
    assert.equal(jsSource.sourceUrl, null);
  });

  it('returns null when id or name is missing or blank', () => {
    assert.equal(normalizeMeal({ strMeal: 'No ID' }), null);
    assert.equal(normalizeMeal({ idMeal: '1', strMeal: '   ' }), null);
    assert.equal(normalizeMeal({ idMeal: '', strMeal: 'Blank ID' }), null);
  });

  it('returns null for non-object inputs without throwing', () => {
    assert.equal(normalizeMeal(null), null);
    assert.equal(normalizeMeal(undefined), null);
    assert.equal(normalizeMeal('meal'), null);
    assert.equal(normalizeMeal(123), null);
    assert.equal(normalizeMeal([]), null);
  });

  it('preserves HTML-like characters untouched during normalization', () => {
    const meal = normalizeMeal({
      idMeal: '555',
      strMeal: '<script>alert("xss")</script> &amp; Soup',
      strCategory: '<b>Test</b>',
      strArea: 'Fish &amp; Chips',
      strInstructions: 'Mix <script> &amp; bake.\r\nServe with <img src=x onerror=alert(1)>.',
      strIngredient1: '<b>Salt</b>',
      strMeasure1: '1 &amp; 1/2 tsp',
    });

    assert.equal(meal.name, '<script>alert("xss")</script> &amp; Soup');
    assert.equal(meal.category, '<b>Test</b>');
    assert.equal(meal.area, 'Fish &amp; Chips');
    assert.deepEqual(meal.ingredients, [
      { ingredient: '<b>Salt</b>', measure: '1 &amp; 1/2 tsp' },
    ]);
    assert.deepEqual(meal.instructions, [
      'Mix <script> &amp; bake.',
      'Serve with <img src=x onerror=alert(1)>.',
    ]);
  });
});

describe('extractIngredients', () => {
  it('returns empty array for non-object inputs', () => {
    assert.deepEqual(extractIngredients(null), []);
    assert.deepEqual(extractIngredients('bad'), []);
    assert.deepEqual(extractIngredients([]), []);
  });
});

describe('splitInstructions', () => {
  it('splits CRLF and LF lines, trims whitespace, and drops blank lines', () => {
    const text = '  Line one \r\n\r\n   \n  Line two  \r\nLine three\n';
    assert.deepEqual(splitInstructions(text), ['Line one', 'Line two', 'Line three']);
  });

  it('strips standalone step headers and leading step numbers while preserving decimals', () => {
    const text = [
      'STEP 1',
      '1. Preheat the oven to 180C.',
      '2) Add 1.5 cups of broth.',
      'Step 3: Simmer for 10 minutes.',
    ].join('\n');

    assert.deepEqual(splitInstructions(text), [
      'Preheat the oven to 180C.',
      'Add 1.5 cups of broth.',
      'Simmer for 10 minutes.',
    ]);
  });

  it('handles single paragraph, empty string, non-string, and very long text', () => {
    assert.deepEqual(splitInstructions('Single paragraph instruction.'), [
      'Single paragraph instruction.',
    ]);
    assert.deepEqual(splitInstructions('   \r\n  '), []);
    assert.deepEqual(splitInstructions(null), []);
    assert.deepEqual(splitInstructions(42), []);

    const longStep = 'Stir continuously '.repeat(800).trim();
    const result = splitInstructions(longStep);
    assert.equal(result.length, 1);
    assert.equal(result[0], longStep);
  });
});

describe('extractYouTubeId and embedUrl', () => {
  it('extracts valid 11-character IDs from watch, youtu.be, and embed URLs with extra params', () => {
    assert.equal(
      extractYouTubeId('https://www.youtube.com/watch?v=pT0WoqUZXw0'),
      'pT0WoqUZXw0'
    );
    assert.equal(
      extractYouTubeId('https://youtube.com/watch?feature=share&v=a1B2_c3-D4e&t=42s'),
      'a1B2_c3-D4e'
    );
    assert.equal(extractYouTubeId('https://youtu.be/pT0WoqUZXw0?si=abc123'), 'pT0WoqUZXw0');
    assert.equal(
      extractYouTubeId('https://www.youtube.com/embed/pT0WoqUZXw0?autoplay=1'),
      'pT0WoqUZXw0'
    );
  });

  it('rejects empty, null, non-YouTube, wrong-length IDs, javascript URLs, and lookalike domains', () => {
    assert.equal(extractYouTubeId(''), null);
    assert.equal(extractYouTubeId(null), null);
    assert.equal(extractYouTubeId(undefined), null);
    assert.equal(extractYouTubeId('https://vimeo.com/12345678901'), null);
    assert.equal(extractYouTubeId('https://youtu.be/1234567890'), null); // 10 chars
    assert.equal(extractYouTubeId('https://youtu.be/123456789012'), null); // 12 chars
    assert.equal(extractYouTubeId('javascript:alert(1)'), null);
    assert.equal(
      extractYouTubeId('https://youtube.com.evil.com/watch?v=pT0WoqUZXw0'),
      null
    );
  });

  it('builds embed URLs strictly with the youtube-nocookie origin', () => {
    const url = embedUrl('pT0WoqUZXw0');
    assert.equal(url, 'https://www.youtube-nocookie.com/embed/pT0WoqUZXw0');
    assert.equal(url.startsWith('https://www.youtube-nocookie.com/embed/'), true);

    assert.equal(embedUrl('short'), null);
    assert.equal(embedUrl('pT0WoqUZXw0?autoplay=1'), null);
    assert.equal(embedUrl(null), null);
  });
});
