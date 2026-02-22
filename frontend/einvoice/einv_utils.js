const BASE_URL = 'http://localhost:3001/api' || 'https://firebrick-porpoise-585265.hostingersite.com/api';

function getAuthHeaders(extra = {}) {
  const token = localStorage.getItem('hvt_token');
  return {
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
    ...extra
  };
}

function pretty(text) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function buildCurl(method, url, headers, body = null) {
  let curl = `curl -X ${method} "${url}"`;
  for (let k in headers) {
    curl += ` \\\n  -H "${k}: ${headers[k]}"`;
  }
  if (body) {
    curl += ` \\\n  -d '${body.replace(/'/g, "\\'")}'`;
  }
  return curl;
}

function validate(selector) {
  let ok = true;

  document.querySelectorAll(selector).forEach(el => {
    if (!el || typeof el.value !== 'string') return;

    if (!el.value.trim()) {
      el.classList.add('border-danger');
      ok = false;
    } else {
      el.classList.remove('border-danger');
    }
  });

  return ok;
}
