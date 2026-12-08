/**
 * Kongu Engineering College - Forgot Password Controller (forgot-password.js)
 */

import { apiCall, showToast } from './auth.js';

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('forgot-form');
  const emailInput = document.getElementById('email');
  const submitBtn = document.getElementById('btn-send-reset-otp');
  const alertBanner = document.getElementById('forgot-alert');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert();

    const email = emailInput.value.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!email || !emailRegex.test(email)) {
      showError('Please enter a valid registered email address.');
      emailInput.focus();
      return;
    }

    setLoading(true);

    const response = await apiCall('/api/auth/send-reset-otp', 'POST', { email });

    setLoading(false);

    if (response.ok && response.data.success) {
      sessionStorage.setItem('pending_auth_email', email);
      sessionStorage.setItem('pending_auth_purpose', 'forgot_password');

      showToast(response.data.message || 'Reset OTP sent to your email.', 'success');

      // Navigate to OTP verification for reset password
      setTimeout(() => {
        window.location.href = `verify-otp.html?type=forgot_password&email=${encodeURIComponent(email)}`;
      }, 700);
    } else {
      showError(response.data.message || 'Unable to send password reset code.');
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
