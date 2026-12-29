/* global NexT, CONFIG */

NexT.boot = {};

NexT.boot.registerEvents = function() {

  NexT.utils.registerScrollPercent();
  NexT.utils.registerCanIUseTag();

  // Mobile top menu bar.
  const menuButton = document.querySelector('.site-nav-toggle .toggle');
  const siteNav = document.querySelector('.site-nav');
  if (menuButton && siteNav) {
    const setMenu = open => {
      menuButton.classList.toggle('toggle-close', open);
      menuButton.setAttribute('aria-expanded', String(open));
      siteNav.classList.toggle('site-nav-on', open);
    };
    menuButton.addEventListener('click', () => setMenu(!siteNav.classList.contains('site-nav-on')));
    document.addEventListener('aike:before-navigate', () => setMenu(false));
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !siteNav.classList.contains('site-nav-on') ||
          document.querySelector('.search-pop-overlay.search-active')) return;
      setMenu(false);
      menuButton.focus();
    });
  }

  window.addEventListener('hashchange', () => {
    if (!location.hash) return;
    const tabs = document.querySelectorAll('.tabs ul.nav-tabs li a[href^="#"]');
    const target = [...tabs].find(tab => tab.hash === location.hash);
    target?.click();
  });
};

NexT.boot.refresh = function() {

  /**
   * Register JS handlers by condition option.
   * Need to add config option in Front-End at 'layout/_partials/head.swig' file.
   */
  CONFIG.fancybox && NexT.utils.wrapImageWithFancyBox();
  CONFIG.mediumzoom && window.mediumZoom('.post-body :not(a) > img, .post-body > img');
  // Native image lazy loading works without a network-loaded JavaScript library.
  CONFIG.pangu && window.pangu.spacingPage();

  CONFIG.exturl && NexT.utils.registerExtURL();
  CONFIG.copycode.enable && NexT.utils.registerCopyCode();
  NexT.utils.registerTabsTag();
  NexT.utils.registerActiveMenuItem();
  NexT.utils.registerLangSelect();
  NexT.utils.registerSidebarTOC();
  NexT.utils.wrapTableWithBox();
  NexT.utils.registerVideoIframe();
  NexT.utils.registerBookmark?.();
};

NexT.boot.motion = function() {
  // Define Motion Sequence & Bootstrap Motion.
  if (CONFIG.motion.enable) {
    NexT.motion.integrator
      .add(NexT.motion.middleWares.logo)
      .add(NexT.motion.middleWares.menu)
      .add(NexT.motion.middleWares.postList)
      .add(NexT.motion.middleWares.sidebar)
      .bootstrap();
  }
};

document.addEventListener('DOMContentLoaded', () => {
  NexT.boot.registerEvents();
  NexT.boot.refresh();
  NexT.boot.motion();
});
