(() => {
  // 1. Live Malaysia Local Time
  const clock = document.querySelector('#clock');
  if (clock) {
    const malaysiaTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kuala_Lumpur',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    const updateClock = () => {
      const now = new Date();
      clock.dateTime = now.toISOString();
      clock.textContent = malaysiaTime.format(now) + ' MYT';
    };
    updateClock();
    setInterval(updateClock, 15000);
  }

  // 2. Dark / Light Theme Toggle
  const root = document.documentElement;
  const themeBtn = document.querySelector('#theme-toggle');
  const themeMeta = document.querySelector('#theme-color-meta');

  const syncThemeButton = () => {
    const current = root.dataset.theme === 'light' ? 'light' : 'dark';
    if (themeBtn) {
      themeBtn.setAttribute(
        'aria-label',
        current === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
      );
    }
    if (themeMeta) {
      themeMeta.content = current === 'light' ? '#f6f6f1' : '#0b0d0c';
    }
  };
  syncThemeButton();

  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = root.dataset.theme === 'light' ? 'dark' : 'light';
      root.dataset.theme = next;
      try {
        localStorage.setItem('kh-portfolio-theme', next);
      } catch (_) {}
      syncThemeButton();
    });
  }

  // 3. Mobile Navigation Drawer
  const menuBtn = document.querySelector('#menu-toggle');
  const siteNav = document.querySelector('#site-nav');

  const closeMenu = () => {
    if (!menuBtn || !siteNav) return;
    siteNav.classList.remove('is-open');
    menuBtn.setAttribute('aria-expanded', 'false');
  };

  if (menuBtn && siteNav) {
    menuBtn.addEventListener('click', () => {
      const open = siteNav.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });

    siteNav.addEventListener('click', e => {
      if (e.target.closest('a')) closeMenu();
    });

    document.addEventListener('click', e => {
      if (!siteNav.classList.contains('is-open')) return;
      if (!e.target.closest('#site-header')) closeMenu();
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeMenu();
    });
  }

  // 4. Active Section Highlighting in Header
  const navLinks = document.querySelectorAll('[data-nav-link]');
  const sectionMap = new Map();
  for (const link of navLinks) {
    const id = link.getAttribute('href')?.slice(1);
    const sec = id ? document.getElementById(id) : null;
    if (sec) sectionMap.set(sec, link);
  }

  if (sectionMap.size > 0 && 'IntersectionObserver' in window) {
    const navObserver = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const activeLink = sectionMap.get(entry.target);
            for (const link of navLinks) {
              link.classList.toggle('is-active', link === activeLink);
            }
          }
        }
      },
      { rootMargin: '-28% 0px -58% 0px', threshold: 0 }
    );
    for (const sec of sectionMap.keys()) navObserver.observe(sec);
  }

  // 5. Scroll Reveal Animations
  const revealItems = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window) {
    const revealObserver = new IntersectionObserver(
      (entries, obs) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.1, rootMargin: '0px 0px -40px 0px' }
    );
    for (const el of revealItems) revealObserver.observe(el);
  } else {
    for (const el of revealItems) el.classList.add('is-visible');
  }

  // 6. Project Category Filters
  const filters = document.querySelectorAll('[data-filter]');
  const projectsGrid = document.querySelector('#projects-grid');
  const projects = document.querySelectorAll('[data-category]');
  const filterStatus = document.querySelector('#filter-status');

  for (const button of filters) {
    button.addEventListener('click', () => {
      const category = button.dataset.filter;
      if (projectsGrid) projectsGrid.dataset.activeFilter = category;
      let count = 0;
      for (const project of projects) {
        const show = category === 'all' || category === project.dataset.category;
        project.hidden = !show;
        if (show) {
          project.classList.add('is-visible');
          count++;
        }
      }
      for (const filter of filters) {
        filter.setAttribute('aria-pressed', String(filter === button));
      }
      if (filterStatus) {
        filterStatus.textContent = count + (count === 1 ? ' project shown' : ' projects shown');
      }
    });
  }

  // 7. Print / Save PDF Dossier
  const printBtn = document.querySelector('#print-summary');
  if (printBtn) {
    printBtn.addEventListener('click', () => window.print());
  }

  // 8. Executive Case Study Dialog (with in-modal Previous / Next navigation)
  const dialog = document.querySelector('#case-dialog');
  const openCaseInDialog = caseId => {
    if (!dialog || typeof dialog.showModal !== 'function') return false;
    const source = document.getElementById(caseId);
    if (!source || !source.firstElementChild) return false;

    const content = source.firstElementChild.cloneNode(true);
    const title = content.querySelector('h2');
    if (title) {
      title.id = 'open-project-title';
      dialog.setAttribute('aria-labelledby', title.id);
    }
    dialog.replaceChildren(content);
    if (!dialog.open) {
      dialog.showModal();
    }
    dialog.scrollTop = 0;
    return true;
  };

  document.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || !dialog || !dialog.showModal) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

    if (link.closest('dialog') && link.classList.contains('close-case')) {
      event.preventDefault();
      dialog.close();
      return;
    }

    const href = link.getAttribute('href');
    if (!href || !href.startsWith('#') || !href.endsWith('-case')) return;
    if (openCaseInDialog(href.slice(1))) {
      event.preventDefault();
    }
  });

  if (dialog) {
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (
        event.clientX < box.left ||
        event.clientX > box.right ||
        event.clientY < box.top ||
        event.clientY > box.bottom
      ) {
        dialog.close();
      }
    });
  }
})();
