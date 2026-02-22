// Simple dashboard script to fetch from /api/metrics and render a Chart.js line chart
(function(){
  const productEl = document.getElementById('product');
  const startEl = document.getElementById('start');
  const endEl = document.getElementById('end');
  const groupByEl = document.getElementById('groupBy');
  const refreshBtn = document.getElementById('refresh');
  const byClientTbody = document.querySelector('#byClient tbody');

  // set defaults: last 7 days
  const today = new Date();
  const lastWeek = new Date(); lastWeek.setDate(today.getDate() - 7);
  startEl.value = lastWeek.toISOString().slice(0,10);
  endEl.value = today.toISOString().slice(0,10);

  let chart;

  async function fetchMetrics() {
    const params = new URLSearchParams();
    if (productEl.value) params.set('product', productEl.value);
    params.set('start', startEl.value);
    params.set('end', endEl.value);
    params.set('groupBy', groupByEl.value || 'day');

    const url = '/api/metrics?' + params.toString();
    const token = localStorage.getItem('hvt_token');
    const headers = token ? { 'Authorization': 'Bearer ' + token } : {};
    const res = await fetch(url, { headers });
    if (!res.ok) {
      alert('Failed to load metrics: ' + res.status);
      return;
    }
    const data = await res.json();
    renderSummary(data.summary || {});
    renderChart(data.series || []);
    renderByClient(data.byClient || []);
    renderEndpointTable(data.endpointStats || []);
  }

  function renderChart(seriesRows) {
    // seriesRows: [{ product, period, cnt }, ...]
    // Build labels sorted
    const labelsSet = new Set();
    seriesRows.forEach(r => labelsSet.add(r.period));
    const labels = Array.from(labelsSet).sort();

    // single dataset for selected product, or multiple products if product filter empty
    const datasetsMap = {};
    seriesRows.forEach(r => {
      const key = r.product || 'unknown';
      if (!datasetsMap[key]) datasetsMap[key] = { label: key, data: {} };
      datasetsMap[key].data[r.period] = Number(r.cnt);
    });

    const datasets = Object.values(datasetsMap).map((d, idx) => ({
      label: d.label,
      data: labels.map(lbl => d.data[lbl] || 0),
      borderColor: ['#1f77b4','#ff7f0e','#2ca02c','#d62728'][idx % 4],
      backgroundColor: 'transparent',
      tension: 0.2
    }));

    const ctx = document.getElementById('metricsChart').getContext('2d');
    if (chart) chart.destroy();
    chart = new Chart(ctx, {
      type: 'line',
      data: { labels, datasets },
      options: { responsive: true, plugins: { legend: { position: 'bottom' } } }
    });
  }

  function renderByClient(rows) {
    byClientTbody.innerHTML = '';
    rows.forEach(r => {
      const tr = document.createElement('tr');
    //   const cid = document.createElement('td'); cid.textContent = r.client_id; tr.appendChild(cid);
      const prod = document.createElement('td'); prod.textContent = r.product; tr.appendChild(prod);
      const cnt = document.createElement('td'); cnt.textContent = r.cnt; tr.appendChild(cnt);
      byClientTbody.appendChild(tr);
    });
  }

  // Summary cards
  function renderSummary(summary) {
    const container = document.querySelector('.container');
    // create or update top cards
    let top = document.querySelector('.metrics-top');
    if (!top) {
      top = document.createElement('div'); top.className = 'metrics-top d-flex gap-3 mb-4';
      top.innerHTML = `
        <div class="card p-3 flex-fill text-center"><div class="h2" id="todayCalls">0</div><div>Today Calls</div></div>
        <div class="card p-3 flex-fill text-center"><div class="h2 text-success" id="totalSuccess">0</div><div>Success</div></div>
        <div class="card p-3 flex-fill text-center"><div class="h2 text-danger" id="totalFailed">0</div><div>Failed</div></div>
      `;
      container.insertBefore(top, container.firstChild.nextSibling);
    }
    document.getElementById('todayCalls').textContent = summary.todayCalls || 0;
    document.getElementById('totalSuccess').textContent = summary.success || 0;
    document.getElementById('totalFailed').textContent = summary.failed || 0;
  }

  function renderEndpointTable(rows) {
  const tbody = document.querySelector('#endpointStats tbody');
  tbody.innerHTML = '';
  rows.forEach(r => {
    const tr = document.createElement('tr');
    const name = document.createElement('td'); name.textContent = friendlyName(r.endpoint); tr.appendChild(name);
    const total = document.createElement('td'); total.textContent = r.total; tr.appendChild(total);
    const succ = document.createElement('td'); succ.textContent = r.success; succ.className = 'text-success'; tr.appendChild(succ);
    const fail = document.createElement('td'); fail.textContent = r.failed; fail.className = 'text-danger'; tr.appendChild(fail);
    const pct = document.createElement('td'); pct.textContent = (r.success_percent || 0) + '%'; tr.appendChild(pct);
    tbody.appendChild(tr);
  });
}

  // Map endpoint path to friendly label for display
  function friendlyName(endpoint) {
    const map = {
      '/api/ewb-auth':'Authenticate',
      '/api/cancelirn':'Cancel irn',
      '/api/ebw':'Generate ewb',
      '/api/irn':'Generate irn',
      '/api/getewb':'Get ewb',
      '/api/gst':'Get gst',
      '/api/irn':'Get irn',
      '/api/ewaybyirn':'Get eway by irn'
    };
    if (!endpoint) return '';
    if (map[endpoint]) return map[endpoint];
    // fallback: prettify path
    return endpoint.replace(/^\//,'').replace(/\//g,' ').replace(/-/g,' ').replace(/_/g,' ').replace(/api /i,'').replace(/\b\w/g, c=>c.toUpperCase());
  }

  refreshBtn.addEventListener('click', () => fetchMetrics());

  // initial load
  fetchMetrics().catch(err => console.error('metrics load error', err));
})();
