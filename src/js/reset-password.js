/**
 * Kongu Engineering College - Reset Password Final Step Controller (reset-password.js)
 */

import { apiCall, showToast, setupPasswordToggle } from './Auth.js';

document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search);
  const email = urlParams.get('email') || sessionStorage.getItem('pending_auth_email');
  const resetToken = urlParams.get('token');

  const form = document.getElementById('reset-form');
  const newPasswordInput = document.getElementById('newPassword');
  const confirmPasswordInput = document.getElementById('confirmPassword');
  const submitBtn = document.getElementById('btn-reset-submit');
  const alertBanner = document.getElementById('reset-alert');

  if (!email || !resetToken) {
    showToast('Invalid or expired password reset session. Redirecting...', 'error');
    setTimeout(() => {
      window.location.href = 'forgot-password.html';
    }, 1500);
    return;
  }

  // Setup password toggles
  setupPasswordToggle('#newPassword', '#toggle-new-password');
  setupPasswordToggle('#confirmPassword', '#toggle-confirm-password');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert();

    const newPassword = newPasswordInput.value;
    const confirmPassword = confirmPasswordInput.value;

    if (newPassword.length < 8) {
      showError('New password must contain at least 8 characters.');
      newPasswordInput.focus();
      return;
    }

    if (newPassword !== confirmPassword) {
      showError('New password and confirm password do not match.');
      confirmPasswordInput.focus();
      return;
    }

    setLoading(true);

    const response = await apiCall('/api/auth/reset-password', 'POST', {
      email,
      resetToken,
      newPassword,
      confirmPassword,
    });

    setLoading(false);

    if (response.ok && response.data.success) {
      showSuccess('Password updated successfully! Redirecting to login...');
      showToast('Password updated successfully!', 'success');

      setTimeout(() => {
        window.location.href = 'login.html?reset=true';
      }, 1500);
    } else {
      showError(response.data.message || 'Failed to update password.');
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
      <div><strong>${msg}</strong></div>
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
