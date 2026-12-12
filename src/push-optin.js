(function() {
  'use strict';

  const PUSH_WORKER_URL = 'https://push-worker.contatoeterndigital.workers.dev';
  const SUBSCRIBE_URL = PUSH_WORKER_URL + '/subscribe';
  const SITE_KEY = 'daily';
  let publicKey = null;

  function isSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in navigator && 'Notification' in navigator;
  }

  function cookieConsentGiven() {
    try {
      var storedConsent = localStorage.getItem('cookie_consent');
      return storedConsent === 'accept_all' || storedConsent === 'essential_only';
    } catch (e) {
      return false;
    }
  }

  function isDismissed() {
    try {
      const dismissedAt = localStorage.getItem('push_dismissed_at');
      if (!dismissedAt) return false;
      const fourteenDays = 14 * 24 * 60 * 60 * 1000;
      if (Date.now() - parseInt(dismissedAt) > fourteenDays) {
        localStorage.removeItem('push_dismissed_at');
        localStorage.removeItem('push_subscribed');
        return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function setDismissed() {
    try {
      localStorage.setItem('push_dismissed_at', Date.now().toString());
    } catch (e) {
      // blocked storage
    }
  }

  function isSubscribed() {
    try {
      return localStorage.getItem('push_subscribed') === '1';
    } catch (e) {
      return false;
    }
  }

  function setSubscribed() {
    try {
      localStorage.setItem('push_subscribed', '1');
    } catch (e) {
      // blocked storage
    }
  }

  function cookieBannerIsVisible() {
    const banner = document.querySelector('.cookie-banner');
    if (!banner) return false;
    return !banner.hasAttribute('hidden');
  }

  function showButton() {
    const existing = document.getElementById('push-optin-button');
    if (existing) return;
    const html = `
      <button id="push-optin-button" role="button" aria-label="Receive push notifications" style="
        position: fixed; bottom: 1rem; right: 1rem;
        background: #f3eee6; border: 1px solid #d1d1d4; border-radius: 50%;
        width: 44px; height: 44px; font-size: 1.2rem; display: flex;
        align-items: center; justify-content: center; z-index: 9999;
        cursor: pointer; transition: background 0.2s;">
        <span style="font-size: 1.3rem;">🔔</span>
      </button>
    `;
    document.body.insertAdjacentHTML('beforeend', html);
  }

  function showModal() {
    const existing = document.getElementById('push-optin-modal');
    if (existing) return;
    const html = `
      <div id="push-optin-modal" role="dialog" aria-modal="false" aria-labelledby="push-optin-title" style="
        position: fixed; top: 1.5rem; right: 1.5rem; background: #fff; border-radius: 8px;
        padding: 1.5rem 2rem; box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        z-index: 10000; font-family: system-ui, sans-serif; min-width: 280px; max-width: 90%;">
        <h2 id="push-optin-title" style="margin: 0 0 1rem; font-size: 1rem;">Stay updated</h2>
        <p style="margin: 0 0 1rem; font-size: 0.85rem; color: #5f5f67;">
          Receive a weekly digest of our new guides.
        </p>
        <div style="display: flex; gap: 0.5rem; margin-top: 1rem;">
          <button id="push-optin-subscribe" style="
            flex: 1; background: #f3eee6; border: 1px solid #d1d1d4; border-radius: 4px;
            padding: 0.5rem 1rem; font-size: 0.85rem; cursor: pointer; color: #1d1d1f;">
            Subscribe
          </button>
          <button id="push-optin-dismiss" style="
            flex: 1; background: transparent; border: none; padding: 0.5rem;
            font-size: 0.85rem; cursor: pointer; color: #86868b;">
            ×
          </button>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', html);
  }

  function positionButtonAwayFromBanner() {
    const banner = document.querySelector('.cookie-banner');
    if (!banner || banner.hasAttribute('hidden')) {
      showButton();
      return;
    }
    showButtonAtTopRight();
  }

  function showButtonAtTopRight() {
    const existing = document.getElementById('push-optin-button');
    if (existing) return;
    const html = `
      <button id="push-optin-button" role="button" aria-label="Receive push notifications" style="
        position: fixed; top: 1.5rem; right: 1.5rem;
        background: #f3eee6; border: 1px solid #d1d1d4; border-radius: 50%;
        width: 44px; height: 44px; font-size: 1.2rem; display: flex;
        align-items: center; justify-content: center; z-index: 9999;
        cursor: pointer; transition: background 0.2s;">
        <span style="font-size: 1.3rem;">🔔</span>
      </button>
    `;
    document.body.insertAdjacentHTML('beforeend', html);
  }

  function bindEvents() {
    const subBtn = document.getElementById('push-optin-subscribe');
    const dismissBtn = document.getElementById('push-optin-dismiss');
    const modal = document.getElementById('push-optin-modal');
    const button = document.getElementById('push-optin-button');

    if (subBtn) {
      subBtn.addEventListener('click', function() {
        subscribeUser();
      });
    }
    if (dismissBtn) {
      dismissBtn.addEventListener('click', function() {
        setDismissed();
        if (modal) modal.remove();
      });
    }
    if (modal) {
      modal.addEventListener('click', function(e) {
        if (e.target === modal) {
          setDismissed();
          modal.remove();
        }
      });
    }
    if (button) {
      button.addEventListener('click', function() {
        showModal();
      });
    }
  }

  async function subscribeUser() {
    if (isSubscribed()) return;

    if (!('Notification' in window)) {
      console.log('Notifications not supported');
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return;
    } catch (e) {
      console.error('Notification permission error:', e);
      return;
    }

    if (!('PushManager' in navigator)) {
      console.log('PushManager not supported');
      return;
    }

    try {
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey
      });

      const response = await fetch(SUBSCRIBE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ site: SITE_KEY, subscription: subscription.toJSON() })
      });

      if (response.ok) {
        setSubscribed();
        const modal = document.getElementById('push-optin-modal');
        if (modal) modal.remove();
        const button = document.getElementById('push-optin-button');
        if (button) button.remove();
      } else {
        console.error('Subscribe failed');
      }
    } catch (err) {
      console.error('Subscription error:', err);
    }
  }

  async function fetchAndCachePublicKey() {
    try {
      const response = await fetch(PUSH_WORKER_URL + '/vapid-public-key');
      const data = await response.json();
      const b64 = data.publicKey.replace(/-/g, '+').replace(/_/g, '/');
      const raw = window.atob(b64);
      publicKey = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) {
        publicKey[i] = raw.charCodeAt(i);
      }
    } catch (e) {
      console.error('Failed to fetch VAPID key:', e);
      publicKey = null;
    }
  }

  function init() {
    if (!isSupported()) return;

    if (isDismissed() || isSubscribed()) return;

    const startTime = Date.now();
    const optimalTime = 3000;
    const maxWait = 10000;

    const cookieBanner = document.querySelector('.cookie-banner');
    const bannerInitiallyVisible = cookieBanner && !cookieBanner.hasAttribute('hidden');

    const timerCheck = setInterval(() => {
      const elapsed = Date.now() - startTime;

      const bannerVisible = cookieBannerIsVisible();

      if (!bannerVisible) {
        clearInterval(timerCheck);
        if (elapsed >= optimalTime) {
          showButton();
        } else {
          setTimeout(() => showButton(), optimalTime - elapsed);
        }
        showModal();
        bindEvents();
        fetchAndCachePublicKey();
        return;
      }

      if (elapsed >= maxWait) {
        clearInterval(timerCheck);
        positionButtonAwayFromBanner();
        showModal();
        bindEvents();
        fetchAndCachePublicKey();
        return;
      }

      if (elapsed >= optimalTime && bannerInitiallyVisible) {
        clearInterval(timerCheck);
        positionButtonAwayFromBanner();
        showModal();
        bindEvents();
        fetchAndCachePublicKey();
        return;
      }
    }, 100);
  }

  init();
})();