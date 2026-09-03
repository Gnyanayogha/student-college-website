/**
 * Kongu Engineering College - Academic Dashboard Controller (dashboard.js)
 */

import { apiCall, showToast, clearSession, getSessionUser } from './auth.js';

document.addEventListener('DOMContentLoaded', async () => {
  const userNameEl = document.getElementById('user-full-name');
  const userEmailEl = document.getElementById('user-email');
  const userIdEl = document.getElementById('user-id-code');
  const userAvatarEl = document.getElementById('user-avatar');
  const userCreatedEl = document.getElementById('user-created-date');
  const logoutBtn = document.getElementById('btn-logout');

  // Verify authentication with backend
  const meResponse = await apiCall('/api/auth/me', 'GET');

  if (!meResponse.ok || !meResponse.data.success) {
    showToast('Session expired or unauthorized. Please log in.', 'warning');
    clearSession();
    setTimeout(() => {
      window.location.href = 'login.html';
    }, 1200);
    return;
  }

  const user = meResponse.data.user;

  // Populate user data
  if (userNameEl) userNameEl.textContent = user.fullName || 'Student';
  if (userEmailEl) userEmailEl.textContent = user.email;
  if (userIdEl) userIdEl.textContent = user.userId || 'KEC-REG-2026';
  if (userAvatarEl) {
    const initials = (user.fullName || 'KEC')
      .split(' ')
      .map((w) => w[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
    userAvatarEl.textContent = initials;
  }

  if (userCreatedEl && user.createdAt) {
    const d = new Date(user.createdAt);
    userCreatedEl.textContent = d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  // Handle Logout
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      logoutBtn.textContent = 'Logging out...';

      await apiCall('/api/auth/logout', 'POST');
      clearSession();
      showToast('Logged out successfully.', 'info');

      setTimeout(() => {
        window.location.href = 'login.html';
      }, 700);
    });
  }
});
