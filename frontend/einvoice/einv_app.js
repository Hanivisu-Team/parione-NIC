/* =======================
   AUTH (NIC AUTH API)
   ======================= */
async function runAuth() {
  if (!validate('.auth')) return;

  let h = getAuthHeaders();
  let email = '';

  document.querySelectorAll('.auth').forEach(i => {
    if (!i || !i.name) return;

    if (i.name === 'email') email = i.value || '';
    else h[i.name] = i.value || '';
  });

  if (!email) return alert('Email is required');

  const url = `${BASE_URL}/auth?email=${email}`;
  authUrl.innerText = url;
  authCurl.innerText = buildCurl('POST', url, h);

  const r = await fetch(url, { method: 'POST', headers: h });
  authRes.innerText = pretty(await r.text());
  authStatusCode.innerText = r.status;
}


/* =======================
   GSTIN DETAILS
   ======================= */
async function runGST() {
  if (!validate('.gst')) return;

  let h = getAuthHeaders();
  let q = [];

  document.querySelectorAll('.gst').forEach(i => {
    if (!i || !i.name) return;

    if (i.name === 'param1' || i.name === 'email')
      q.push(`${i.name}=${i.value}`);
    else
      h[i.name] = i.value;
  });

  const url = `${BASE_URL}/gst?${q.join('&')}`;
  gstUrl.innerText = url;
  gstCurl.innerText = buildCurl('GET', url, h);

  const r = await fetch(url, { method: 'GET', headers: h });
  gstRes.innerText = pretty(await r.text());
  gstStatusCode.innerText = r.status;
}


/* =======================
   GENERATE IRN
   ======================= */
async function runIRN() {
  if (!validate('.irn')) return;

  let h = getAuthHeaders();
  let email = '', body = '';

  document.querySelectorAll('.irn').forEach(i => {
    if (!i || !i.name) return;

    if (i.name === 'email') email = i.value;
    else if (i.name === 'body') body = i.value;
    else h[i.name] = i.value;
  });

  const url = `${BASE_URL}/irn?email=${email}`;
  irnUrl.innerText = url;
  irnCurl.innerText = buildCurl('POST', url, h, body);

  h['Content-Type'] = 'application/json';
  const r = await fetch(url, { method: 'POST', headers: h, body });
  irnRes.innerText = pretty(await r.text());
  irnStatusCode.innerText = r.status;
}


/* =======================
   GET IRN
   ======================= */
async function runGetIRN() {
  if (!validate('.getirn')) return;

  let h = getAuthHeaders();
  let q = [];

  document.querySelectorAll('.getirn').forEach(i => {
    if (!i || !i.name) return;

    if (i.name === 'param1' || i.name === 'email')
      q.push(`${i.name}=${i.value}`);
    else
      h[i.name] = i.value;
  });

  const url = `${BASE_URL}/irn?${q.join('&')}`;
  getirnUrl.innerText = url;
  getirnCurl.innerText = buildCurl('GET', url, h);

  const r = await fetch(url, { method: 'GET', headers: h });
  getirnRes.innerText = pretty(await r.text());
  getirnStatusCode.innerText = r.status;
}





/* =======================
   GENERATE EWB
   ======================= */
async function runEWB() {
  if (!validate('.ewb')) return;

  let h = getAuthHeaders();
  let email = '', body = '';

  document.querySelectorAll('.ewb').forEach(i => {
    if (!i || !i.name) return;

    if (i.name === 'email') email = i.value;
    else if (i.name === 'body') body = i.value;
    else h[i.name] = i.value;
  });

  const url = `${BASE_URL}/ebw?email=${email}`;
  ewbUrl.innerText = url;
  ewbCurl.innerText = buildCurl('POST', url, h, body);
  
  h['Content-Type'] = 'application/json';
  const r = await fetch(url, { method: 'POST', headers: h, body });
  ewbRes.innerText = pretty(await r.text());
  ewbStatusCode.innerText = r.status;
}


/* =======================
   GET EWB BY IRN
   ======================= */
async function runGetEWB() {
  if (!validate('.getewb')) return;

  let h = getAuthHeaders();
  let q = [];

  document.querySelectorAll('.getewb').forEach(i => {
    if (!i || !i.name) return;

    if (i.name === 'param1' || i.name === 'email')
      q.push(`${i.name}=${i.value}`);
    else
      h[i.name] = i.value;
  });

  const url = `${BASE_URL}/ewaybyirn?${q.join('&')}`;
  getewbUrl.innerText = url;
  getewbCurl.innerText = buildCurl('GET', url, h);

  const r = await fetch(url, { method: 'GET', headers: h });
  getewbRes.innerText = pretty(await r.text()); 
  getewbStatusCode.innerText = r.status;
}


/* =======================
   CANCEL IRN
   ======================= */
async function runCancelIRN() {
  if (!validate('.cancelirn')) return;

  let h = getAuthHeaders();
  let email = '', body = '';

  document.querySelectorAll('.cancelirn').forEach(i => {
    if (!i || !i.name) return;

    if (i.name === 'email') email = i.value;
    else if (i.name === 'body') body = i.value;
    else h[i.name] = i.value;
  });

  const url = `${BASE_URL}/cancelirn?email=${email}`;
  cancelirnUrl.innerText = url;
  cancelirnCurl.innerText = buildCurl('POST', url, h, body);

  h['Content-Type'] = 'application/json';
  const r = await fetch(url, { method: 'POST', headers: h, body });
  cancelirnRes.innerText = pretty(await r.text());
  cancelirnStatusCode.innerText = r.status;
}