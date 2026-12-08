/**
 * Kongu Engineering College - Signup Controller (signup.js)
 */

import { apiCall, showToast, setupPasswordToggle } from './js/Auth.js';

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('signup-form');
  const nameInput = document.getElementById('fullName');
  const emailInput = document.getElementById('email');
  const passwordInput = document.getElementById('password');
  const confirmPasswordInput = document.getElementById('confirmPassword');
  const submitBtn = document.getElementById('btn-send-otp');
  const alertBanner = document.getElementById('signup-alert');
  const strengthBar = document.getElementById('strength-bar');
  const strengthText = document.getElementById('strength-text');

  // Setup password show/hide toggles
  setupPasswordToggle('#password', '#toggle-password');
  setupPasswordToggle('#confirmPassword', '#toggle-confirm-password');

  // Real-time password strength calculation
  passwordInput.addEventListener('input', () => {
    const val = passwordInput.value;
    let score = 0;
    if (val.length >= 8) score += 1;
    if (/[A-Z]/.test(val)) score += 1;
    if (/[0-9]/.test(val)) score += 1;
    if (/[^A-Za-z0-9]/.test(val)) score += 1;

    if (val.length === 0) {
      strengthBar.style.width = '0%';
      strengthBar.style.backgroundColor = '#e2e8f0';
      strengthText.textContent = 'Password must be at least 8 characters';
    } else if (score <= 1) {
      strengthBar.style.width = '25%';
      strengthBar.style.backgroundColor = '#dc2626';
      strengthText.textContent = 'Weak (add numbers, uppercase & symbols)';
    } else if (score === 2) {
      strengthBar.style.width = '50%';
      strengthBar.style.backgroundColor = '#ea580c';
      strengthText.textContent = 'Fair (add special characters)';
    } else if (score === 3) {
      strengthBar.style.width = '75%';
      strengthBar.style.backgroundColor = '#c59b27';
      strengthText.textContent = 'Good password';
    } else {
      strengthBar.style.width = '100%';
      strengthBar.style.backgroundColor = '#16a34a';
      strengthText.textContent = 'Strong password';
    }
  });

  // Handle Form Submission
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert();

    const fullName = nameInput.value.trim();
    const email = emailInput.value.trim().toLowerCase();
    const password = passwordInput.value;
    const confirmPassword = confirmPasswordInput.value;

    // 1. Client Validations
    if (!fullName || fullName.length < 2) {
      showError('Please enter your full legal name.');
      nameInput.focus();
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      showError('Please enter a valid academic or personal email address.');
      emailInput.focus();
      return;
    }

    if (password.length < 8) {
      showError('Password must contain at least 8 characters.');
      passwordInput.focus();
      return;
    }

    if (password !== confirmPassword) {
      showError('Passwords do not match. Please verify your entries.');
      confirmPasswordInput.focus();
      return;
    }

    // 2. Submit to Server
    setLoading(true);

    const response = await apiCall('/api/auth/send-signup-otp', 'POST', {
      fullName,
      email,
      password,
      confirmPassword,
    });

    setLoading(false);

    if (response.ok && response.data.success) {
      // Save pending registration session for OTP page
      sessionStorage.setItem('pending_auth_email', email);
      sessionStorage.setItem('pending_auth_name', fullName);
      sessionStorage.setItem('pending_auth_purpose', 'signup');

      showToast(response.data.message || 'OTP sent successfully!', 'success');

      // Inform user of delivery status if live API is ready vs dev logger
      if (response.data.deliveryProvider === 'development_logger') {
        console.info('[KEC DEV] Check server logs for your 6-digit OTP code.');
      }

      // Smoothly navigate to OTP verification screen
      setTimeout(() => {
        window.location.href = `verify-otp.html?type=signup&email=${encodeURIComponent(email)}`;
      }, 600);
    } else {
      showError(response.data.message || 'Failed to send OTP. Please try again.');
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
