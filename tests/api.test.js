'use strict';

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const { fetchRandomMeal, ApiError, API_ERROR_KINDS } = require('../api.js');

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function createJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

describe('fetchRandomMeal', () => {
  it('returns a normalized meal on a successful response', async () => {
    globalThis.fetch = async () =>
      createJsonResponse({
        meals: [
          {
            idMeal: '53206',
            strMeal: 'Thai chicken cakes with sweet chilli sauce',
            strCategory: 'Chicken',
            strArea: 'Thai',
            strInstructions: 'Mix and fry.',
            strMealThumb: 'https://www.themealdb.com/images/media/meals/6s3i3p1763488540.jpg',
            strIngredient1: 'Chicken Breast',
            strMeasure1: '2 large',
          },
        ],
      });

    const meal = await fetchRandomMeal();
    assert.equal(meal.id, '53206');
    assert.equal(meal.name, 'Thai chicken cakes with sweet chilli sauce');
    assert.deepEqual(meal.ingredients, [{ ingredient: 'Chicken Breast', measure: '2 large' }]);
  });

  it('throws HTTP error on status 500 and preserves status code', async () => {
    globalThis.fetch = async () => createJsonResponse({}, 500);

    await assert.rejects(
      () => fetchRandomMeal(),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.kind, API_ERROR_KINDS.HTTP);
        assert.equal(err.status, 500);
        return true;
      }
    );
  });

  it('throws HTTP error with status 429 on rate limiting', async () => {
    globalThis.fetch = async () => createJsonResponse({}, 429);

    await assert.rejects(
      () => fetchRandomMeal(),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.kind, API_ERROR_KINDS.HTTP);
        assert.equal(err.status, 429);
        return true;
      }
    );
  });

  it('throws NETWORK error when fetch rejects with a network failure', async () => {
    globalThis.fetch = async () => {
      throw new TypeError('Failed to fetch');
    };

    await assert.rejects(
      () => fetchRandomMeal(),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.kind, API_ERROR_KINDS.NETWORK);
        return true;
      }
    );
  });

  it('throws BAD_JSON error when response.json() fails', async () => {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      async json() {
        throw new SyntaxError('Unexpected token < in JSON');
      },
    });

    await assert.rejects(
      () => fetchRandomMeal(),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.kind, API_ERROR_KINDS.BAD_JSON);
        return true;
      }
    );
  });

  it('throws NO_MEAL when meals is null', async () => {
    globalThis.fetch = async () => createJsonResponse({ meals: null });

    await assert.rejects(
      () => fetchRandomMeal(),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.kind, API_ERROR_KINDS.NO_MEAL);
        return true;
      }
    );
  });

  it('throws NO_MEAL when meals is an empty array', async () => {
    globalThis.fetch = async () => createJsonResponse({ meals: [] });

    await assert.rejects(
      () => fetchRandomMeal(),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.kind, API_ERROR_KINDS.NO_MEAL);
        return true;
      }
    );
  });

  it('throws TIMEOUT when request exceeds timeoutMs', async () => {
    globalThis.fetch = (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            const abortErr = new Error('The operation was aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          },
          { once: true }
        );
      });

    await assert.rejects(
      () => fetchRandomMeal({ timeoutMs: 25 }),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.kind, API_ERROR_KINDS.TIMEOUT);
        return true;
      }
    );
  });

  it('throws ABORTED when caller AbortController aborts in flight or upfront', async () => {
    const preAborted = new AbortController();
    preAborted.abort();

    await assert.rejects(
      () => fetchRandomMeal({ signal: preAborted.signal }),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.kind, API_ERROR_KINDS.ABORTED);
        return true;
      }
    );

    const controller = new AbortController();
    globalThis.fetch = (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          },
          { once: true }
        );
      });

    const promise = fetchRandomMeal({ signal: controller.signal, timeoutMs: 5000 });
    controller.abort();

    await assert.rejects(
      () => promise,
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.kind, API_ERROR_KINDS.ABORTED);
        return true;
      }
    );
  });
});
