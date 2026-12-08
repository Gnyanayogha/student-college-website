/**
 * Kongu Engineering College - OTP Verification Controller (otp.js)
 */

import { apiCall, showToast, formatTime } from './auth.js';

document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search);
  const purpose = urlParams.get('type') || sessionStorage.getItem('pending_auth_purpose') || 'signup';
  const emailParam = urlParams.get('email') || sessionStorage.getItem('pending_auth_email');

  const emailDisplay = document.getElementById('target-email');
  const otpInputs = Array.from(document.querySelectorAll('.otp-box-input'));
  const verifyBtn = document.getElementById('btn-verify-otp');
  const resendBtn = document.getElementById('btn-resend-otp');
  const timerText = document.getElementById('timer-count');
  const timerContainer = document.getElementById('timer-container');
  const alertBanner = document.getElementById('otp-alert');

  if (!emailParam) {
    showToast('No active verification session. Redirecting...', 'warning');
    setTimeout(() => {
      window.location.href = purpose === 'signup' ? 'signup.html' : 'forgot-password.html';
    }, 1500);
    return;
  }

  if (emailDisplay) {
    emailDisplay.textContent = emailParam;
  }

  // Focus the first OTP box automatically
  if (otpInputs.length > 0) {
    setTimeout(() => otpInputs[0].focus(), 150);
  }

  // Setup 6-Box Input Handlers (Auto-advance, Backspace, Paste)
  otpInputs.forEach((input, index) => {
    // 1. Keydown event for Backspace and Arrow navigation
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace') {
        if (input.value === '') {
          // If empty, focus previous box and clear it
          if (index > 0) {
            otpInputs[index - 1].focus();
            otpInputs[index - 1].value = '';
            otpInputs[index - 1].classList.remove('filled');
          }
        } else {
          // Clear current box
          input.value = '';
          input.classList.remove('filled');
        }
        e.preventDefault();
        checkInputsFilled();
      } else if (e.key === 'ArrowLeft' && index > 0) {
        otpInputs[index - 1].focus();
      } else if (e.key === 'ArrowRight' && index < otpInputs.length - 1) {
        otpInputs[index + 1].focus();
      }
    });

    // 2. Input event: accept only single digit, advance to next
    input.addEventListener('input', (e) => {
      const val = input.value.replace(/\D/g, '');
      if (val.length > 0) {
        input.value = val.charAt(val.length - 1); // Keep single digit
        input.classList.add('filled');
        if (index < otpInputs.length - 1) {
          otpInputs[index + 1].focus();
        }
      } else {
        input.value = '';
        input.classList.remove('filled');
      }
      checkInputsFilled();
    });

    // 3. Paste event across all boxes
    input.addEventListener('paste', (e) => {
      e.preventDefault();
      const pasted = (e.clipboardData || window.clipboardData).getData('text');
      const digits = pasted.replace(/\D/g, '').slice(0, 6);

      if (digits.length > 0) {
        digits.split('').forEach((char, i) => {
          if (i < otpInputs.length) {
            otpInputs[i].value = char;
            otpInputs[i].classList.add('filled');
          }
        });

        // Focus the box following the pasted digits, or the last box
        const nextFocus = Math.min(digits.length, otpInputs.length - 1);
        otpInputs[nextFocus].focus();
        checkInputsFilled();

        // If all 6 digits pasted, trigger verify automatically or highlight
        if (digits.length === 6) {
          verifyBtn.focus();
        }
      }
    });
  });

  function getEnteredOtp() {
    return otpInputs.map((box) => box.value).join('');
  }

  function checkInputsFilled() {
    const code = getEnteredOtp();
    verifyBtn.disabled = code.length !== 6 || isExpired;
  }

  // ====================================================
  // 5-Minute OTP Expiration Countdown Timer
  // ====================================================
  let expirySeconds = 5 * 60; // 300 seconds
  let isExpired = false;
  let timerInterval = null;

  function startExpiryTimer() {
    if (timerInterval) clearInterval(timerInterval);
    isExpired = false;
    expirySeconds = 5 * 60;
    timerContainer.classList.remove('expired');

    timerInterval = setInterval(() => {
      expirySeconds--;
      timerText.textContent = formatTime(expirySeconds);

      if (expirySeconds <= 0) {
        clearInterval(timerInterval);
        isExpired = true;
        timerContainer.classList.add('expired');
        timerText.textContent = 'Expired';
        verifyBtn.disabled = true;
        showError('The 5-minute OTP window has expired. Please click "Resend OTP" to obtain a fresh verification code.');
      }
    }, 1000);
  }

  startExpiryTimer();

  // ====================================================
  // 60-Second Resend Cooldown
  // ====================================================
  let cooldownSeconds = 60;
  let cooldownInterval = null;

  function startResendCooldown() {
    if (cooldownInterval) clearInterval(cooldownInterval);
    resendBtn.disabled = true;
    cooldownSeconds = 60;

    resendBtn.textContent = `Resend OTP in ${cooldownSeconds}s`;

    cooldownInterval = setInterval(() => {
      cooldownSeconds--;
      if (cooldownSeconds > 0) {
        resendBtn.textContent = `Resend OTP in ${cooldownSeconds}s`;
      } else {
        clearInterval(cooldownInterval);
        resendBtn.disabled = false;
        resendBtn.textContent = 'Resend OTP';
      }
    }, 1000);
  }

  startResendCooldown();

  // Handle Resend Click
  resendBtn.addEventListener('click', async () => {
    if (resendBtn.disabled) return;

    hideAlert();
    resendBtn.disabled = true;
    resendBtn.textContent = 'Sending...';

    const response = await apiCall('/api/auth/resend-otp', 'POST', {
      email: emailParam,
      purpose,
    });

    if (response.ok && response.data.success) {
      showToast(response.data.message || 'New OTP sent to your email.', 'success');

      // Clear all input boxes
      otpInputs.forEach((box) => {
        box.value = '';
        box.classList.remove('filled', 'error');
      });
      otpInputs[0].focus();

      // Restart timers
      startExpiryTimer();
      startResendCooldown();
    } else {
      resendBtn.disabled = false;
      resendBtn.textContent = 'Resend OTP';
      showError(response.data.message || 'Failed to resend OTP.');
    }
  });

  // ====================================================
  // Verify OTP Submission
  // ====================================================
  verifyBtn.addEventListener('click', async () => {
    hideAlert();
    const otp = getEnteredOtp();

    if (otp.length !== 6) {
      showError('Please enter the complete 6-digit OTP code.');
      return;
    }

    if (isExpired) {
      showError('This OTP code has expired. Please click "Resend OTP".');
      return;
    }

    setLoading(true);

    const response = await apiCall('/api/auth/verify-otp', 'POST', {
      email: emailParam,
      otp,
      purpose,
    });

    setLoading(false);

    if (response.ok && response.data.success) {
      // Prompt requirement: Show "Email verified successfully!"
      showSuccess('Email verified successfully! Setting up your student account...');
      showToast('Email verified successfully!', 'success');

      // Stop timers
      if (timerInterval) clearInterval(timerInterval);
      if (cooldownInterval) clearInterval(cooldownInterval);

      // Disable inputs to prevent double submit
      otpInputs.forEach((b) => (b.disabled = true));
      verifyBtn.disabled = true;

      // Clean up session storage
      sessionStorage.removeItem('pending_auth_email');
      sessionStorage.removeItem('pending_auth_name');
      sessionStorage.removeItem('pending_auth_purpose');

      if (purpose === 'signup') {
        // Redirect to Login page as specified
        setTimeout(() => {
          window.location.href = 'login.html?verified=true';
        }, 1500);
      } else {
        // Redirect to Reset Password page with token
        const resetToken = response.data.resetToken;
        setTimeout(() => {
          window.location.href = `reset-password.html?email=${encodeURIComponent(emailParam)}&token=${encodeURIComponent(resetToken)}`;
        }, 1200);
      }
    } else {
      // Mark boxes with error state
      otpInputs.forEach((box) => box.classList.add('error'));

      const msg = response.data.message || 'Invalid verification code. Please check and try again.';
      showError(msg);

      if (response.data.attemptsLeft === 0 || response.data.expired) {
        verifyBtn.disabled = true;
      }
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
    otpInputs.forEach((box) => box.classList.remove('error'));
  }

  function setLoading(loading) {
    if (loading) {
      verifyBtn.classList.add('loading');
      verifyBtn.disabled = true;
    } else {
      verifyBtn.classList.remove('loading');
      verifyBtn.disabled = false;
    }
  }
});
