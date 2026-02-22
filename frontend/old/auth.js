document.getElementById('exec').onclick = async () => {

  let query = '';
  let headers = {};

  document.querySelectorAll('.auth-input').forEach(i => {
    if (i.name === 'email') {
      query = 'email=' + encodeURIComponent(i.value);
    } else {
      headers[i.name] = i.value;
    }
  });

  const token = document.getElementById('bearer').value;
  headers['Authorization'] = 'Bearer ' + token;

  const url = 'http://localhost:3001/api/auth?' + query  || 'https://firebrick-porpoise-585265.hostingersite.com/api/auth?' + query;

  // ===== Request URL preview =====
  document.getElementById('requestUrl').innerText = url;

  // ===== Curl preview =====
  let curl = `curl -X POST "${url}"`;
  Object.keys(headers).forEach(h => {
    curl += ` \\\n  -H "${h}: ${headers[h]}"`;
  });

  document.getElementById('curl').innerText = curl;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers
    });

    const text = await res.text();

    let formatted;
    try {
      formatted = JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      formatted = text;
    }

    document.getElementById('code').innerText = res.status;
    document.getElementById('response').innerText = formatted;

  } catch (err) {
    document.getElementById('response').innerText = err.message;
  }
};
