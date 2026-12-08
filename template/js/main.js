/**
 * main.js
 * Core site functionality — theme toggle, mobile nav, scroll behaviors.
 * Pure vanilla JS, no dependencies required.
 */


/* =============================================================================
   THEME MANAGEMENT
   Persists user preference in localStorage; respects OS preference as default.
   ============================================================================= */

const Theme = (() => {
  const STORAGE_KEY = 'theme-preference';
  const DARK = 'dark';
  const LIGHT = 'light';

  /** Returns the stored preference, or null if not set */
  function getStored() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  /** Returns the OS-level preference */
  function getOSPreference() {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? DARK : LIGHT;
  }

  /** Returns the active theme ('dark' | 'light') */
  function getActive() {
    return getStored() ?? getOSPreference();
  }

  /** Applies the theme to the document */
  function apply(theme) {
    document.documentElement.setAttribute('data-theme', theme);

    // Also mark the html element with OS preference for CSS icon switching
    const osIsDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.classList.toggle('os-dark', osIsDark);
  }

  /** Persists and applies a theme */
  function set(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors (private browsing, etc.)
    }
    apply(theme);
  }

  /** Toggles between dark and light */
  function toggle() {
    const current = getActive();
    set(current === DARK ? LIGHT : DARK);
  }

  /** Initialises theme on page load — call immediately */
  function init() {
    apply(getActive());

    // Listen for OS-level changes
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (!getStored()) {
        apply(getOSPreference());
      }
    });
  }

  return { init, toggle, getActive, set };
})();


/* =============================================================================
   NAVIGATION
   Mobile nav toggle, active link highlighting.
   ============================================================================= */

const Nav = (() => {
  // Treat /index, /index.html and / as the same page, and drop ".html" so
  // pretty URLs (/pages/gallery) match file links (gallery.html)
  function normalizePath(path) {
    return path
      .replace(/\/index(\.html)?$/, '/')
      .replace(/\.html$/, '');
  }

  function highlightActive() {
    const currentPath = normalizePath(window.location.pathname);
    document.querySelectorAll('.site-nav__link').forEach(link => {
      if (!link.getAttribute('href')) return;

      // link.href is the fully resolved URL, so relative hrefs compare correctly.
      // Links to a section (#faq) aren't the page itself, so they're never current.
      const url = new URL(link.href);
      const isActive =
        url.hash === '' &&
        url.origin === window.location.origin &&
        normalizePath(url.pathname) === currentPath;

      if (isActive) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });
  }

  function initMobileToggle() {
    const toggle = document.querySelector('.nav-toggle');
    const links = document.querySelector('.site-nav__links');
    if (!toggle || !links) return;

    toggle.addEventListener('click', () => {
      const isOpen = links.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(isOpen));
    });

    // Close after choosing a link (matters for same-page links like #faq,
    // which scroll without loading a new page)
    links.addEventListener('click', (e) => {
      if (e.target.closest('a')) {
        links.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });

    // Close on outside click
    document.addEventListener('click', (e) => {
      if (!toggle.contains(e.target) && !links.contains(e.target)) {
        links.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });

    // Close on Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && links.classList.contains('is-open')) {
        links.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
      }
    });
  }

  // Below 768px the CSS always shows the menu. Above it, collapse into the
  // menu whenever the links don't fit on one row, however many there are.
  function initCollapse() {
    const nav = document.querySelector('.site-nav');
    const inner = nav?.querySelector('.site-nav__inner');
    const links = nav?.querySelector('.site-nav__links');
    const toggle = nav?.querySelector('.nav-toggle');
    if (!inner || !links || !toggle) return;

    const narrow = window.matchMedia('(max-width: 768px)');

    function update() {
      // Lay the links out in a row to measure them; no paint happens in between
      nav.classList.remove('site-nav--collapsed');
      const overflows = !narrow.matches && (
        links.scrollWidth > links.clientWidth ||
        inner.scrollWidth > inner.clientWidth
      );
      nav.classList.toggle('site-nav--collapsed', overflows);

      // Links back in a row: close the menu so it isn't open next time it collapses
      if (!overflows && !narrow.matches) {
        links.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    }

    new ResizeObserver(update).observe(nav);
    // Web fonts change the links' widths once they load
    document.fonts?.ready.then(update);
  }

  function init() {
    highlightActive();
    initMobileToggle();
    initCollapse();
  }

  return { init };
})();


/* =============================================================================
   THEME TOGGLE BUTTON
   Wires up all .theme-toggle buttons on the page.
   ============================================================================= */

function initThemeToggles() {
  document.querySelectorAll('.theme-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      Theme.toggle();
      // Update aria-label for screen readers
      const isDark = Theme.getActive() === 'dark';
      btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    });

    // Set initial aria-label
    const isDark = Theme.getActive() === 'dark';
    btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  });
}


/* =============================================================================
   SMOOTH SCROLL FOR ANCHOR LINKS
   ============================================================================= */

function initSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', (e) => {
      const id = anchor.getAttribute('href').slice(1);
      const target = document.getElementById(id);
      if (!target) return;

      e.preventDefault();
      const navHeight = parseInt(
        getComputedStyle(document.documentElement).getPropertyValue('--nav-height'),
        10
      ) || 64;
      const top = target.getBoundingClientRect().top + window.scrollY - navHeight - 16;
      const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      window.scrollTo({ top, behavior });
      history.replaceState(null, '', `#${id}`);
    });
  });
}


/* =============================================================================
   INTERSECTION OBSERVER — Fade-in on scroll
   Targets elements with [data-reveal] attribute.
   ============================================================================= */

function initRevealAnimations() {
  if (!('IntersectionObserver' in window)) return;

  // Respect user motion preference — skip animation entirely; elements stay visible
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const style = document.createElement('style');
  style.textContent = `
    [data-reveal] {
      opacity: 0;
      translate: 0 1.5rem;
      transition:
        opacity 0.5s cubic-bezier(0.0, 0.0, 0.2, 1),
        translate 0.5s cubic-bezier(0.0, 0.0, 0.2, 1);
    }
    [data-reveal].is-visible {
      opacity: 1;
      translate: 0 0;
    }
  `;
  document.head.appendChild(style);

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const delay = entry.target.dataset.revealDelay ?? '0';
          entry.target.style.transitionDelay = `${delay}ms`;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1, rootMargin: '0px 0px -48px 0px' }
  );

  document.querySelectorAll('[data-reveal]').forEach(el => observer.observe(el));
}


/* =============================================================================
   UTILITIES
   ============================================================================= */

/**
 * Debounce a function
 * @param {Function} fn
 * @param {number} delay
 */
function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

/**
 * Simple event delegation helper
 * @param {string} selector
 * @param {string} event
 * @param {Function} handler
 * @param {Element} root
 */
function delegate(selector, event, handler, root = document) {
  root.addEventListener(event, (e) => {
    const target = e.target.closest(selector);
    if (target && root.contains(target)) {
      handler(e, target);
    }
  });
}


/* =============================================================================
   EMAIL SIGN-UP
   Replaces the browser's validation bubble with an inline message that screen
   readers announce, then lets a valid form submit normally to its action URL.
   ============================================================================= */

function initSignupForms() {
  document.querySelectorAll('[data-signup]').forEach((form) => {
    const input = form.querySelector('[data-signup-input]');
    const error = form.querySelector('[data-signup-error]');
    if (!input || !error) return;

    form.noValidate = true;

    const clearError = () => {
      error.textContent = '';
      input.removeAttribute('aria-invalid');
    };

    form.addEventListener('submit', (event) => {
      if (input.validity.valid) {
        clearError();
        return;
      }
      event.preventDefault();
      error.textContent = input.validity.valueMissing
        ? 'Enter your email address.'
        : 'Enter a valid email address, like name@example.com.';
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    });

    input.addEventListener('input', () => {
      if (input.hasAttribute('aria-invalid') && input.validity.valid) clearError();
    });
  });
}


/* =============================================================================
   GALLERY LIGHTBOX
   Thumbnails ([data-gallery-item]) link to full-size images, so the gallery
   works without JS. When the page has a [data-lightbox] dialog, clicks open the
   image there instead, with previous/next buttons and arrow-key navigation.
   The native <dialog> traps focus and closes on Esc.
   ============================================================================= */

function initGalleries() {
  const dialog = document.querySelector('[data-lightbox]');
  if (!dialog || typeof dialog.showModal !== 'function') return;

  const image   = dialog.querySelector('[data-lightbox-image]');
  const caption = dialog.querySelector('[data-lightbox-caption]');
  const counter = dialog.querySelector('[data-lightbox-counter]');

  let items = [];
  let index = 0;
  let opener = null;

  const show = (i) => {
    index = (i + items.length) % items.length;
    const link  = items[index];
    const thumb = link.querySelector('img');
    image.src = link.href;
    image.alt = thumb ? thumb.alt : '';
    caption.textContent = link.closest('figure')?.querySelector('figcaption')?.textContent.trim() ?? '';
    counter.textContent = `${index + 1} of ${items.length}`;
  };

  delegate('[data-gallery-item]', 'click', (event, link) => {
    const gallery = link.closest('[data-gallery]');
    if (!gallery) return;
    event.preventDefault();
    items  = [...gallery.querySelectorAll('[data-gallery-item]')];
    opener = link;
    show(items.indexOf(link));
    dialog.showModal();
  });

  dialog.querySelector('[data-lightbox-prev]')?.addEventListener('click', () => show(index - 1));
  dialog.querySelector('[data-lightbox-next]')?.addEventListener('click', () => show(index + 1));
  dialog.querySelector('[data-lightbox-close]')?.addEventListener('click', () => dialog.close());

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft')  { event.preventDefault(); show(index - 1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); show(index + 1); }
  });

  // Clicking the backdrop (outside the dialog box) closes it
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside = event.clientX >= r.left && event.clientX <= r.right &&
                   event.clientY >= r.top  && event.clientY <= r.bottom;
    if (!inside) dialog.close();
  });

  dialog.addEventListener('close', () => {
    image.removeAttribute('src');
    opener?.focus();
  });

  document.querySelectorAll('[data-gallery-item]').forEach((link) => {
    link.setAttribute('aria-haspopup', 'dialog');
  });
}


/* =============================================================================
   COMPONENT CATALOG — "View markup"
   Adds a disclosure under each [data-catalog-example] showing its HTML, read
   from the live example so the code can never drift from the demo. Must run
   before the other initialisers, which add runtime attributes to the markup.
   ============================================================================= */

function initCatalogMarkup() {
  const BOOLEAN_ATTRS = / (open|required|disabled|hidden|checked|selected|data-[\w-]+)=""/g;

  const dedent = (html) => {
    const lines = html.replace(/^\s*\n|\n\s*$/g, '').split('\n');
    const indents = lines.filter(l => l.trim()).map(l => l.match(/^ */)[0].length);
    const min = Math.min(...indents);
    return lines.map(l => l.slice(min)).join('\n');
  };

  document.querySelectorAll('[data-catalog-example]').forEach((example) => {
    const details = document.createElement('details');
    details.className = 'catalog__code';
    const summary = document.createElement('summary');
    summary.textContent = 'View markup';
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = dedent(example.innerHTML.replace(BOOLEAN_ATTRS, ' $1'));
    pre.append(code);
    details.append(summary, pre);
    example.after(details);
  });
}


/* =============================================================================
   INIT
   ============================================================================= */

// Theme must be initialised as early as possible (ideally inline before <body>)
// but also safe to call here.
Theme.init();

document.addEventListener('DOMContentLoaded', () => {
  initCatalogMarkup(); // first: reads markup before other inits modify it
  Nav.init();
  initThemeToggles();
  initSmoothScroll();
  initRevealAnimations();
  initSignupForms();
  initGalleries();
});

// Export for module usage
export { Theme, Nav, debounce, delegate };
