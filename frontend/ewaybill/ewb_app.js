/* ======================================================
   AUTHENTICATION (NO TOKEN REQUIRED)
====================================================== */
document.querySelector('.authBtn').onclick = async () => {
  if (!validate('.auth-input')) return;

  const { headers, query } = collect('.auth-input');
  //delete headers.Authorization; // IMPORTANT

  const url = `${BASE_URL}/ewb-auth?email=${query.email}&username=${query.username}&password=${query.password}`;
  const r = await fetch(url, { method: 'POST', headers });
  const t = await r.text();

  document.querySelector('.authUrl').innerText = url;
  document.querySelector('.authCurl').innerText = buildCurl('POST', url, headers);
  document.querySelector('.authCode').innerText = r.status;
  document.querySelector('.authResponse').innerText = pretty(t);

  // save token
  try {
    const json = JSON.parse(t);
    if (json.data?.token) {
      localStorage.setItem('hvt_token', json.data.token);
    }
  } catch {}
};

/* ======================================================
   POST APIs
====================================================== */
const postApis = [
  ['.genBtn', '.gen-input', '/ewb', '.gen', 'genBody'],
  ['.conBtn', '.con-input', '/consolidateEwb', '.con', 'conBody'],
  ['.partBBtn', '.partb-input', '/vehewb', '.partB', 'partBBody'],
  ['.cancelBtn', '.cancel-input', '/canceleewb', '.cancel', 'cancelBody'],
  ['.rejectBtn', '.reject-input', '/rejectewb', '.reject', 'rejectBody'],
  ['.utBtn', '.ut-input', '/updatetransportewb', '.ut', 'utBody'],
  ['.exBtn', '.ex-input', '/extendvalidityewb', '.ex', 'exBody'],
  ['.mvBtn', '.mv-input', '/intiateMultiVehicle', '.mv', null],
  ['.amvBtn', '.amv-input', '/addMultiVehicle', '.amv', null],
  ['.cmvBtn', '.cmv-input', '/changeMultiVehicle', '.cmv', null],
  ['.rtBtn', '.rt-input', '/regenerateconsolidateewb', '.rt', 'rtBody']
];

postApis.forEach(([btn, cls, api, pfx, bodyId]) => {
  document.querySelector(btn).onclick = async () => {
    if (!validate(cls)) return;

    const { headers, query } = collect(cls);
    const body = bodyId ? document.getElementById(bodyId).value : document.querySelector(`${cls.replace('-input','')}-body`)?.value;

    // Add Content-Type header for JSON body
    if (body) {
      headers['Content-Type'] = 'application/json';
    }

    const url = `${BASE_URL}${api}?email=${query.email}`;
    try {
      const r = await fetch(url, { method: 'POST', headers, body });
      const t = await r.text();

      document.querySelector(`${pfx}Url`).innerText = url;
      document.querySelector(`${pfx}Curl`).innerText = buildCurl('POST', url, headers, body);
      document.querySelector(`${pfx}Code`).innerText = r.status;
      document.querySelector(`${pfx}Response`).innerText = pretty(t);
    } catch (err) {
      document.querySelector(`${pfx}Url`).innerText = url;
      document.querySelector(`${pfx}Curl`).innerText = buildCurl('POST', url, headers, body);
      document.querySelector(`${pfx}Code`).innerText = 'ERR';
      document.querySelector(`${pfx}Response`).innerText = err.message || String(err);
    }
  };
});

/* ======================================================
   GET APIs (ALL 14)
====================================================== */
[
  ['.geBtn', '.ge-input', '/getewb', '.ge'],
  ['.gopBtn', '.gop-input', '/getotherparty', '.gop'],
  ['.gceBtn', '.gce-input', '/getconsolidate', '.gce'],
  ['.gstdBtn', '.gstd-input', '/gstewb', '.gstd'],
  ['.trnBtn', '.trn-input', '/gettransin', '.trn'],
  ['.errBtn', '.err-input', '/geterrorlist', '.err'],
  ['.hsnBtn', '.hsn-input', '/gethsncode', '.hsn'],
  ['.ewbConsBtn', '.ewbCons-input', '/getconsigner', '.ewbCons'],
  ['.state1Btn', '.state1-input', '/gettransporterbyState', '.state1'],
  ['.ewbdateBtn', '.ewbdate-input', '/getewbbydate', '.ewbdate'],
  ['.rejectedBtn', '.rejected-input', '/getrejectbyother', '.rejected'],
  ['.transporterBtn', '.transporter-input', '/getewbtransproterbydate', '.transporter'],
  ['.transporterGstinBtn', '.transporter-gstin-input', '/getewbtransproterbyGSTIN', '.transporterGstin'],
  ['.transporterAssignedBtn', '.transporter-assigned-input', '/transportassigneddate', '.transporterAssigned']
].forEach(([btn, cls, api, pfx]) => {
  document.querySelector(btn).onclick = async () => {
    
    if (!validate(cls)) return;

    const { headers, query } = collect(cls);
    const qs = new URLSearchParams(query).toString();
    const url = `${BASE_URL}${api}?${qs}`;

    try {
      const r = await fetch(url, { method: 'GET', headers });
      const t = await r.text();

      document.querySelector(`${pfx}Url`).innerText = url;
      document.querySelector(`${pfx}Curl`).innerText = buildCurl('GET', url, headers);
      document.querySelector(`${pfx}Code`).innerText = r.status;
      document.querySelector(`${pfx}Response`).innerText = pretty(t);
    } catch (err) {
      document.querySelector(`${pfx}Url`).innerText = url;
      document.querySelector(`${pfx}Curl`).innerText = buildCurl('GET', url, headers);
      document.querySelector(`${pfx}Code`).innerText = 'ERR';
      document.querySelector(`${pfx}Response`).innerText = err.message || String(err);
    }
  };
});
