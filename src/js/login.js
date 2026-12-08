/**
 * Kongu Engineering College - Login Controller (login.js)
 */

import { apiCall, showToast, saveSession, setupPasswordToggle } from './auth.js';

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('login-form');
  const emailInput = document.getElementById('email');
  const passwordInput = document.getElementById('password');
  const rememberCheckbox = document.getElementById('rememberMe');
  const submitBtn = document.getElementById('btn-login');
  const alertBanner = document.getElementById('login-alert');

  // Check if redirected right after signup verification
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('verified') === 'true') {
    showSuccess('Email verified successfully! You can now log into your student account.');
  } else if (urlParams.get('reset') === 'true') {
    showSuccess('Password updated successfully! Please log in with your new credentials.');
  }

  // Setup show/hide password toggle
  setupPasswordToggle('#password', '#toggle-password');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert();

    const email = emailInput.value.trim().toLowerCase();
    const password = passwordInput.value;
    const rememberMe = rememberCheckbox ? rememberCheckbox.checked : false;

    if (!email) {
      showError('Please enter your email address.');
      emailInput.focus();
      return;
    }

    if (!password) {
      showError('Please enter your account password.');
      passwordInput.focus();
      return;
    }

    setLoading(true);

    const response = await apiCall('/api/auth/login', 'POST', {
      email,
      password,
      rememberMe,
    });

    setLoading(false);

    if (response.ok && response.data.success) {
      showSuccess(response.data.message || 'Login successful! Entering academic dashboard...');
      showToast('Login successful!', 'success');

      // Save user session
      saveSession(response.data.user, response.data.token, rememberMe);

      // Smooth redirect to dashboard
      setTimeout(() => {
        window.location.href = 'dashboard.html';
      }, 800);
    } else {
      showError(response.data.message || 'Invalid email or password. Please try again.');
    }
  });

  function showError(msg) {
    alertBanner.className = 'alert-banner visible error';
    alertBanner.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
      <div>${msg}</div>
    `;
    showToast(msg, 'error');
  }

  function showSuccess(msg) {
    alertBanner.className = 'alert-banner visible success';
    alertBanner.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
      <div>${msg}</div>
    `;
  }

  function hideAlert() {
    alertBanner.className = 'alert-banner';
    alertBanner.innerHTML = '';
  }

  function setLoading(loading) {
    if (loading) {
      submitBtn.classList.add('loading');
      submitBtn.disabled = true;
    } else {
      submitBtn.classList.remove('loading');
      submitBtn.disabled = false;
    }
  }
});
