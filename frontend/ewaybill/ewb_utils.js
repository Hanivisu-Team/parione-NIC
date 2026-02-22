const BASE_URL = 'http://localhost:3001/api' || 'https://firebrick-porpoise-585265.hostingersite.com/api';

/* ===================== HELPERS ===================== */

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
    if (!el.value.trim()) {
      el.classList.add('border-danger');
      ok = false;
    } else {
      el.classList.remove('border-danger');
    }
  });
  return ok;
}

/* ===================== COLLECT ===================== */
/* EXACT QUERY / HEADER SPLIT AS PER NIC DOC */

function collect(selector) {
  let headers = {};
  let query = {};
  let body = null;

  // attach token automatically (except auth)
  const token = localStorage.getItem('hvt_token');
  if (token) headers['Authorization'] = 'Bearer ' + token;

  document.querySelectorAll(selector).forEach(el => {
    const name = el.name;
    if (!name) return;

    if (el.tagName === 'TEXTAREA') {
      body = el.value;
      return;
    }

    // QUERY PARAMS
    if (
      name === 'email' ||
      name === 'username' ||
      name === 'password' ||
      name === 'date' ||
      name === 'ewbno' ||
      name === 'ewbNo' ||
      name === 'tripSheetNo' ||
      name === 'stateCode' ||
      name === 'docType' ||
      name === 'docNo' ||
      name === 'GSTIN' ||
      name === 'hsncode' ||
      name === 'trn_no' ||
      name === 'Gen_gstin'
    ) {
      query[name] = el.value;
    }
    // HEADERS
    else {
      headers[name] = el.value;
    }
  });

  return { headers, query, body };
}
