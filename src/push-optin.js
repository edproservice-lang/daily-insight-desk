(function() {
  'use strict';

  const PUSH_WORKER_URL = 'https://push-worker.contatoeterndigital.workers.dev';
  const SUBSCRIBE_URL = PUSH_WORKER_URL + '/subscribe';
  const VAPID_KEY_URL = PUSH_WORKER_URL + '/vapid-public-key';
  const SITE_KEY = 'daily';
  const CARD_ID = 'push-optin-card';
  const DISMISSED_KEY = 'push_dismissed_at';
  const SUBSCRIBED_KEY = 'push_subscribed';

  let publicKey = null;
  let card = null;

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  function isSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  function getNotificationPermission() {
    return Notification.permission;
  }

  function isDismissed() {
    try {
      const dismissedAt = localStorage.getItem(DISMISSED_KEY);
      if (!dismissedAt) return false;
      const fourteenDays = 14 * 24 * 60 * 60 * 1000;
      if (Date.now() - parseInt(dismissedAt, 10) > fourteenDays) {
        localStorage.removeItem(DISMISSED_KEY);
        localStorage.removeItem(SUBSCRIBED_KEY);
        return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function setDismissed() {
    try {
      localStorage.setItem(DISMISSED_KEY, Date.now().toString());
    } catch (e) {
      // blocked storage
    }
  }

  function isSubscribed() {
    try {
      return localStorage.getItem(SUBSCRIBED_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function setSubscribed() {
    try {
      localStorage.setItem(SUBSCRIBED_KEY, '1');
    } catch (e) {
      // blocked storage
    }
  }

  function cookieBannerIsVisible() {
    const banner = document.querySelector('.cookie-banner');
    if (!banner) return false;
    return !banner.hasAttribute('hidden');
  }

  function updateCardPosition() {
    if (!card) return;
    if (cookieBannerIsVisible()) {
      card.style.bottom = '110px';
    } else {
      card.style.bottom = '20px';
    }
  }

  function createCard() {
    if (document.getElementById(CARD_ID)) {
      return null;
    }

    const html = `
      <div id="${CARD_ID}" role="dialog" aria-modal="false" aria-labelledby="push-optin-title" style="
        position: fixed;
        bottom: 20px;
        right: 20px;
        z-index: 99999;
        background: #111827;
        color: #ffffff;
        border-radius: 12px;
        padding: 16px 20px;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
        font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        min-width: 280px;
        max-width: 360px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        animation: push-optin-slide-in 0.3s ease-out;
      ">
        <style>
          @keyframes push-optin-slide-in {
            from { opacity: 0; transform: translateY(20px); }
            to { opacity: 1; transform: translateY(0); }
          }
        </style>
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;">
          <div style="flex: 1;">
            <h3 id="push-optin-title" style="margin: 0 0 4px; font-size: 15px; font-weight: 600; line-height: 1.3;">
              Get weekly guides
            </h3>
            <p style="margin: 0; font-size: 13px; color: #d1d5db; line-height: 1.4;">
              Receive a digest of new home &amp; garden guides every week.
            </p>
          </div>
          <button id="push-optin-close" type="button" aria-label="Dismiss" style="
            background: transparent;
            border: none;
            color: #9ca3af;
            font-size: 20px;
            line-height: 1;
            cursor: pointer;
            padding: 0 4px;
            flex-shrink: 0;
          ">&times;</button>
        </div>
        <div style="display: flex; gap: 8px;">
          <button id="push-optin-enable" type="button" style="
            flex: 1;
            background: #2563eb;
            color: #ffffff;
            border: none;
            border-radius: 8px;
            padding: 10px 16px;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
            transition: background 0.2s, transform 0.1s;
          ">Enable Notifications</button>
          <button id="push-optin-not-now" type="button" style="
            flex: 1;
            background: #374151;
            color: #ffffff;
            border: none;
            border-radius: 8px;
            padding: 10px 16px;
            font-size: 14px;
            font-weight: 500;
            cursor: pointer;
            transition: background 0.2s;
          ">Not now</button>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML('beforeend', html);
    card = document.getElementById(CARD_ID);

    const enableBtn = card.querySelector('#push-optin-enable');
    const notNowBtn = card.querySelector('#push-optin-not-now');
    const closeBtn = card.querySelector('#push-optin-close');

    enableBtn.addEventListener('click', handleEnableClick);
    notNowBtn.addEventListener('click', handleNotNowClick);
    closeBtn.addEventListener('click', handleNotNowClick);

    enableBtn.addEventListener('mouseenter', () => { enableBtn.style.background = '#1d4ed8'; });
    enableBtn.addEventListener('mouseleave', () => { enableBtn.style.background = '#2563eb'; });
    enableBtn.addEventListener('mousedown', () => { enableBtn.style.transform = 'scale(0.98)'; });
    enableBtn.addEventListener('mouseup', () => { enableBtn.style.transform = 'scale(1)'; });
    notNowBtn.addEventListener('mouseenter', () => { notNowBtn.style.background = '#4b5563'; });
    notNowBtn.addEventListener('mouseleave', () => { notNowBtn.style.background = '#374151'; });

    updateCardPosition();

    return card;
  }

  function removeCard() {
    if (card) {
      card.remove();
      card = null;
    }
  }

  async function fetchPublicKey() {
    try {
      const response = await fetch(VAPID_KEY_URL);
      if (!response.ok) throw new Error('Failed to fetch VAPID key');
      const data = await response.json();
      if (data.publicKey) {
        publicKey = urlBase64ToUint8Array(data.publicKey);
      }
    } catch (e) {
      console.error('Failed to fetch VAPID key:', e);
      publicKey = null;
    }
  }

  async function handleEnableClick() {
    const enableBtn = card?.querySelector('#push-optin-enable');
    if (enableBtn) {
      enableBtn.disabled = true;
      enableBtn.textContent = 'Enabling...';
      enableBtn.style.background = '#1e40af';
    }

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        throw new Error('Permission not granted');
      }

      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      if (registration.update) registration.update().catch(() => {});
      await navigator.serviceWorker.ready;

      if (!publicKey) {
        await fetchPublicKey();
      }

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
        removeCard();
      } else {
        throw new Error('Subscribe failed');
      }
    } catch (err) {
      console.error('Subscription error:', err);
      if (enableBtn) {
        enableBtn.disabled = false;
        enableBtn.textContent = 'Enable Notifications';
        enableBtn.style.background = '#2563eb';
      }
    }
  }

  function handleNotNowClick() {
    setDismissed();
    removeCard();
  }

  function observeCookieBanner() {
    const banner = document.querySelector('.cookie-banner');
    if (!banner) return;

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'attributes' && mutation.attributeName === 'hidden') {
          updateCardPosition();
        }
      }
    });

    observer.observe(banner, { attributes: true, attributeFilter: ['hidden'] });
  }

  async function resyncSubscription() {
    // If the VAPID key changed, silently re-subscribe with the current key.
    try {
      if (Notification.permission !== 'granted') return;
      await fetchPublicKey();
      if (!publicKey) return;
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      if (registration.update) registration.update().catch(() => {});
      const existing = await registration.pushManager.getSubscription();
      const currentKey = existing && existing.options && existing.options.applicationServerKey
        ? btoa(String.fromCharCode(...new Uint8Array(existing.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
        : null;
      const wantedKey = btoa(String.fromCharCode(...new Uint8Array(publicKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
      if (existing && currentKey === wantedKey) return;
      if (existing) await existing.unsubscribe();
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      const response = await fetch(SUBSCRIBE_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ site: SITE_KEY, subscription: subscription.toJSON() })
      });
      if (response.ok) setSubscribed();
    } catch (e) { /* silent */ }
  }

  async function init() {
    if (!isSupported()) return;
    resyncSubscription();

    const permission = getNotificationPermission();
    if (permission !== 'default') return;

    if (isDismissed() || isSubscribed()) return;

    if (document.getElementById(CARD_ID)) return;

    await fetchPublicKey();

    setTimeout(() => {
      if (isDismissed() || isSubscribed()) return;
      if (document.getElementById(CARD_ID)) return;

      createCard();
      observeCookieBanner();
    }, 2500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();