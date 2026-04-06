export async function login(username, password) {
  const res = await fetch('http://localhost:3001/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return res.json();
}

export async function logout() {
  return { success: true };
}

// ×¢²á½Ó¿Ú
export async function register(username, password, email, captcha) {
  const res = await fetch('http://localhost:3001/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, email, captcha }),
  });
  return res.json();
}

export async function sendCaptcha(email) {
  const res = await fetch('http://localhost:3001/api/send-captcha', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return res.json();
}
