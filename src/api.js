// Every call to the Express API goes through here. Errors come back as { status, errors: [...] }.
import { useCallback, useEffect, useState } from 'react';

export class ApiError extends Error {
  constructor(status, errors, data) {
    super(errors[0] || `HTTP ${status}`);
    this.status = status;
    this.errors = errors;
    this.data = data;
  }
}

async function call(method, url, body) {
  const res = await fetch('/api' + url, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : null;
  if (!res.ok) throw new ApiError(res.status, data?.errors || ['Something went wrong.'], data);
  return data;
}

export const api = {
  get: (url) => call('GET', url),
  post: (url, body = {}) => call('POST', url, body),
  put: (url, body = {}) => call('PUT', url, body),
};

// loads one API address for a page; reload() fetches it again after a change
export function useApi(url) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const load = useCallback(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    api.get(url)
      .then((data) => live && setState({ data, error: null, loading: false }))
      .catch((error) => live && setState({ data: null, error, loading: false }));
    return () => { live = false; };
  }, [url]);
  useEffect(() => load(), [load]);
  return { ...state, reload: load };
}

// turns a submitted <form> into a plain object (checkboxes become true/false, radios give the ticked value)
export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
      continue;
    }
    out[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  return out;
}
