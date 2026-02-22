const BASE_URL = 'http://localhost:3001/api' || 'https://firebrick-porpoise-585265.hostingersite.com/api';

async function login() {
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value.trim();
  const err = document.getElementById('err');

  err.innerText = '';

  if (!email || !password) {
    err.innerText = 'Email and password required';
    return;
  }

  try {
    const r = await fetch(`${BASE_URL}/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, password })
    });

    const res = await r.json();

    if (!res.success) {
      err.innerText = res.message || 'Login failed';
      return;
    }

    // Save token & user
    localStorage.setItem('token', res.data.token);
    localStorage.setItem('user', JSON.stringify(res.data));

    // Redirect to dashboard
    window.location.href = 'index.html';

  } catch (e) {
    err.innerText = 'Server error';
  }
}
