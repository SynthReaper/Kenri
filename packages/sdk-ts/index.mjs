export class KenriApiError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.name = 'KenriApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class KenriClient {
  constructor(baseUrl, fetchImpl = globalThis.fetch) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetch = fetchImpl;
  }

  async _request(path, options = {}) {
    const res = await this.fetch(`${this.baseUrl}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    const body = await res.json();
    if (!res.ok) {
      const err = body?.error || {};
      throw new KenriApiError(res.status, err.code || 'unknown_error', err.message || res.statusText, err.details);
    }
    return body;
  }

  listSchemes(params = {}) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
    }
    const qs = q.toString();
    return this._request(`/v1/schemes${qs ? `?${qs}` : ''}`);
  }

  getSchemeVersions(id) {
    return this._request(`/v1/schemes/${encodeURIComponent(id)}/versions`);
  }

  evaluate(rulepack, inputs, asOf) {
    return this._request('/v1/evaluate', {
      method: 'POST',
      body: JSON.stringify({ rulepack, inputs, as_of: asOf }),
    });
  }

  screen(rulepacks, inputs, asOf) {
    return this._request('/v1/screen', {
      method: 'POST',
      body: JSON.stringify({ rulepacks, inputs, as_of: asOf }),
    });
  }

  generatePacket(schemeId, version, inputs, asOf, consent) {
    return this._request('/v1/packets', {
      method: 'POST',
      body: JSON.stringify({ scheme_id: schemeId, version, inputs, as_of: asOf, consent }),
    });
  }
}
