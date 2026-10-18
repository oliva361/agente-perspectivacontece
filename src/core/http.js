'use strict';

const config = require('./config');

const USER_AGENT =
  'AgentePerspectivacontece/0.1 (+https://perspectivacontece.pt; leitura automatizada de fontes oficiais)';

class HttpError extends Error {
  constructor(message, { status, url } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.url = url;
  }
}

/**
 * fetch com timeout, User-Agent honesto e novas tentativas com backoff.
 * Sem isto, uma falha pontual da fonte oficial passa despercebida e o agente
 * da como searched "nada encontrado".
 */
async function fetchWithRetry(url, options = {}) {
  const {
    retries = 2,
    timeoutMs = config.scan.httpTimeoutMs,
    accept = 'application/xml, text/xml, application/json, text/html;q=0.8, */*;q=0.5',
    ...rest
  } = options;

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...rest,
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: accept,
          'Accept-Language': 'pt-PT,pt;q=0.9',
          ...(rest.headers || {}),
        },
      });
      if (!response.ok) {
        throw new HttpError(`HTTP ${response.status}`, {
          status: response.status,
          url,
        });
      }
      return response;
    } catch (error) {
      lastError = error.name === 'AbortError'
        ? new HttpError(`Timeout apos ${timeoutMs}ms`, { url })
        : error;
      if (attempt < retries) {
        const backoff = 2 ** attempt * 700;
        await new Promise((resolve) => setTimeout(resolve, backoff));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

async function fetchText(url, options) {
  const response = await fetchWithRetry(url, options);
  return response.text();
}

async function fetchJson(url, options) {
  const response = await fetchWithRetry(url, {
    ...options,
    accept: 'application/json',
  });
  return response.json();
}

module.exports = { fetchWithRetry, fetchText, fetchJson, HttpError, USER_AGENT };