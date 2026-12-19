export interface SafariViewportMetrics {
  width: number;
  height: number;
  offsetTop: number;
  offsetLeft: number;
  isPortrait: boolean;
  isFullscreen: boolean;
  isNativeFullscreen: boolean;
  isStandalone: boolean;
  isSafari: boolean;
  isIOS: boolean;
  isIPhone: boolean;
  isInIframe: boolean;
  safariTitleBarVisible: boolean;
}

export function detectSafariEnvironment() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isSafari: false,
      isIOS: false,
      isIPhone: false,
      isIPad: false,
      isStandalone: false,
      isInIframe: false,
    };
  }
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isIPhone = /iPhone|iPod/.test(ua);
  const isIPad = isIOS && !isIPhone;
  const isSafari =
    /^((?!chrome|crios|fxios|edgios|android).)*safari/i.test(ua) || isIOS;
  const isStandalone = Boolean(
    (window.navigator as any).standalone === true ||
      window.matchMedia?.('(display-mode: fullscreen)')?.matches ||
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.matchMedia?.('(display-mode: minimal-ui)')?.matches
  );
  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }

  return {
    isSafari,
    isIOS,
    isIPhone,
    isIPad,
    isStandalone,
    isInIframe,
  };
}

export function isBrowserNativeFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const docAny = document as any;
  return Boolean(
    document.fullscreenElement ||
      docAny.webkitFullscreenElement ||
      docAny.webkitCurrentFullScreenElement ||
      docAny.mozFullScreenElement ||
      docAny.msFullscreenElement ||
      docAny.webkitIsFullScreen
  );
}

export function isAppFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const env = detectSafariEnvironment();
  return Boolean(
    isBrowserNativeFullscreen() ||
      env.isStandalone ||
      document.documentElement.classList.contains('ios-immersive-fullscreen')
  );
}

/**
 * Syncs `window.visualViewport` into CSS custom properties (`--app-vv-*`)
 * so that Safari's title bar / bottom toolbar never clips or misaligns the simulation canvas.
 */
export function syncSafariViewportVariables(): SafariViewportMetrics {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      width: 1024,
      height: 768,
      offsetTop: 0,
      offsetLeft: 0,
      isPortrait: false,
      isFullscreen: false,
      isNativeFullscreen: false,
      isStandalone: false,
      isSafari: false,
      isIOS: false,
      isIPhone: false,
      isInIframe: false,
      safariTitleBarVisible: false,
    };
  }

  const env = detectSafariEnvironment();
  const vv = window.visualViewport;
  const width = Math.max(
    240,
    Math.round(vv?.width || document.documentElement.clientWidth || window.innerWidth)
  );
  const height = Math.max(
    200,
    Math.round(vv?.height || document.documentElement.clientHeight || window.innerHeight)
  );
  const offsetTop = Math.max(0, Math.round(vv?.offsetTop || 0));
  const offsetLeft = Math.max(0, Math.round(vv?.offsetLeft || 0));

  const rootStyle = document.documentElement.style;
  const wStr = `${width}px`;
  const hStr = `${height}px`;
  const topStr = `${offsetTop}px`;
  const leftStr = `${offsetLeft}px`;
  if (rootStyle.getPropertyValue('--app-vv-width') !== wStr) {
    rootStyle.setProperty('--app-vv-width', wStr);
  }
  if (rootStyle.getPropertyValue('--app-vv-height') !== hStr) {
    rootStyle.setProperty('--app-vv-height', hStr);
  }
  if (rootStyle.getPropertyValue('--app-vv-top') !== topStr) {
    rootStyle.setProperty('--app-vv-top', topStr);
  }
  if (rootStyle.getPropertyValue('--app-vv-left') !== leftStr) {
    rootStyle.setProperty('--app-vv-left', leftStr);
  }

  const mqlPortrait = window.matchMedia?.('(orientation: portrait)')?.matches;
  const isPortrait =
    typeof mqlPortrait === 'boolean' ? mqlPortrait && width < 900 : height > width && width < 900;

  const nativeFs = isBrowserNativeFullscreen();
  const isFullscreen = isAppFullscreenActive();

  // Detect if Safari's native title/URL bar is taking up vertical space on screen
  const screenTotalH = isPortrait
    ? Math.max(window.screen?.height || 0, window.outerHeight || 0)
    : Math.min(window.screen?.width || 9999, window.screen?.height || 9999) || window.outerHeight || 0;
  const chromeHeightGap = screenTotalH > 0 ? screenTotalH - height : 0;
  const safariTitleBarVisible = Boolean(
    env.isSafari &&
      !nativeFs &&
      !env.isStandalone &&
      (chromeHeightGap > 54 || env.isIPhone || env.isInIframe)
  );

  return {
    width,
    height,
    offsetTop,
    offsetLeft,
    isPortrait,
    isFullscreen,
    isNativeFullscreen: nativeFs,
    isStandalone: env.isStandalone,
    isSafari: env.isSafari,
    isIOS: env.isIOS,
    isIPhone: env.isIPhone,
    isInIframe: env.isInIframe,
    safariTitleBarVisible,
  };
}

/**
 * Triggers iOS Safari's scroll-to-collapse toolbar behavior when entering immersive fullscreen.
 */
export function triggerSafariToolbarCollapseScroll(): void {
  if (typeof window === 'undefined') return;
  try {
    window.scrollTo(0, 1);
    requestAnimationFrame(() => {
      window.scrollTo(0, 1);
      syncSafariViewportVariables();
    });
    setTimeout(() => {
      window.scrollTo(0, 1);
      syncSafariViewportVariables();
    }, 80);
    setTimeout(() => {
      window.scrollTo(0, 1);
      syncSafariViewportVariables();
    }, 240);
  } catch {
    // Ignore scroll errors
  }
}

/**
 * Synchronously invokes WebKit / Standard Fullscreen API within a user gesture,
 * and falls back to iOS Safari Immersive Fullscreen mode if Safari blocks or ignores native fullscreen.
 */
export async function toggleSafariFullscreen(
  preferredElement?: HTMLElement | null,
  lockLandscape = false
): Promise<{
  isFullscreen: boolean;
  isNativeFullscreen: boolean;
  safariTitleBarVisible: boolean;
  isInIframe: boolean;
  isIOS: boolean;
  isSafari: boolean;
}> {
  const docEl = document.documentElement as any;
  const bodyEl = document.body as any;
  const targetEl = (preferredElement || docEl) as any;
  const docAny = document as any;
  const env = detectSafariEnvironment();

  const currentlyNativeFs = isBrowserNativeFullscreen();
  const currentlyIosImmersive = docEl.classList.contains('ios-immersive-fullscreen');

  // 1. Exit Fullscreen if currently active
  if (currentlyNativeFs || currentlyIosImmersive) {
    docEl.classList.remove('ios-immersive-fullscreen');
    try {
      if (currentlyNativeFs) {
        if (typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen().catch(() => {});
        } else if (typeof docAny.webkitExitFullscreen === 'function') {
          docAny.webkitExitFullscreen();
        } else if (typeof docAny.webkitCancelFullScreen === 'function') {
          docAny.webkitCancelFullScreen();
        } else if (typeof docAny.mozCancelFullScreen === 'function') {
          docAny.mozCancelFullScreen();
        } else if (typeof docAny.msExitFullscreen === 'function') {
          docAny.msExitFullscreen();
        }
      }
    } catch {
      // Ignore exit errors
    }
    window.scrollTo(0, 0);
    const metrics = syncSafariViewportVariables();
    return {
      isFullscreen: false,
      isNativeFullscreen: false,
      safariTitleBarVisible: metrics.safariTitleBarVisible,
      isInIframe: env.isInIframe,
      isIOS: env.isIOS,
      isSafari: env.isSafari,
    };
  }

  // 2. Enter Fullscreen: Invoke WebKit / Standard Fullscreen API SYNCHRONOUSLY first
  // (Safari drops the user gesture token if an `await` runs before webkitRequestFullscreen!)
  const tryRequestOn = (el: any): boolean => {
    if (!el) return false;
    try {
      // Prefer webkitRequestFullscreen first on Safari so WebKit doesn't reject navigationUI options
      if (env.isSafari && typeof el.webkitRequestFullscreen === 'function') {
        el.webkitRequestFullscreen();
        return true;
      }
      if (env.isSafari && typeof el.webkitRequestFullScreen === 'function') {
        el.webkitRequestFullScreen();
        return true;
      }
      if (typeof el.requestFullscreen === 'function') {
        const res = el.requestFullscreen({ navigationUI: 'hide' });
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            try {
              if (typeof el.webkitRequestFullscreen === 'function') el.webkitRequestFullscreen();
              else if (typeof el.webkitRequestFullScreen === 'function') el.webkitRequestFullScreen();
            } catch {
              // Ignore fallback error
            }
          });
        }
        return true;
      }
      if (typeof el.webkitRequestFullscreen === 'function') {
        el.webkitRequestFullscreen();
        return true;
      }
      if (typeof el.webkitRequestFullScreen === 'function') {
        el.webkitRequestFullScreen();
        return true;
      }
      if (typeof el.mozRequestFullScreen === 'function') {
        el.mozRequestFullScreen();
        return true;
      }
      if (typeof el.msRequestFullscreen === 'function') {
        el.msRequestFullscreen();
        return true;
      }
    } catch {
      return false;
    }
    return false;
  };

  // Try on documentElement first, then targetEl, then bodyEl
  const attemptedDoc = tryRequestOn(docEl);
  if (!attemptedDoc && targetEl !== docEl) {
    tryRequestOn(targetEl);
  }
  if (!isBrowserNativeFullscreen() && bodyEl) {
    tryRequestOn(bodyEl);
  }

  // Always enable immersive class & scroll-collapse for iOS/Safari
  docEl.classList.add('ios-immersive-fullscreen');
  triggerSafariToolbarCollapseScroll();

  if (lockLandscape && (window.screen?.orientation as any)?.lock) {
    try {
      (window.screen.orientation as any).lock('landscape').catch(() => {});
    } catch {
      // Ignore orientation lock error on iOS
    }
  }

  // Wait briefly for WebKit fullscreen transition to settle, then verify actual state
  await new Promise((resolve) => setTimeout(resolve, 140));
  const metrics = syncSafariViewportVariables();

  return {
    isFullscreen: true,
    isNativeFullscreen: metrics.isNativeFullscreen,
    safariTitleBarVisible: metrics.safariTitleBarVisible,
    isInIframe: env.isInIframe,
    isIOS: env.isIOS,
    isSafari: env.isSafari,
  };
}
