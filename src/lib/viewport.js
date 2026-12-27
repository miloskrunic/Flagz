/** Fit a short touch screen into the area actually visible above its keyboard. */
export function installGameViewport() {
  const touchLayout = window.matchMedia('(max-width: 760px), (pointer: coarse)');
  let frame = 0;

  function update() {
    frame = 0;
    const viewport = window.visualViewport;
    const height = viewport?.height || window.innerHeight;
    const width = viewport?.width || window.innerWidth;
    const scale = viewport?.scale || 1;
    // This is a short-screen layout, not keyboard detection. Pinch zoom stays native.
    const compact = document.body.dataset.screen === 'playing'
      && touchLayout.matches && height < 620 && Math.abs(scale - 1) < 0.05;
    document.body.toggleAttribute('data-compact-game', compact);
    if (!compact) return;
    const style = document.documentElement.style;
    style.setProperty('--game-viewport-height', `${Math.floor(height)}px`);
    style.setProperty('--game-viewport-width', `${Math.floor(width)}px`);
    style.setProperty('--game-viewport-top', `${Math.max(0, viewport?.offsetTop || 0)}px`);
    style.setProperty('--game-viewport-left', `${Math.max(0, viewport?.offsetLeft || 0)}px`);
  }

  function refresh() {
    if (!frame) frame = window.requestAnimationFrame(update);
  }

  const viewport = window.visualViewport;
  window.addEventListener('resize', refresh, { passive: true });
  window.addEventListener('orientationchange', refresh, { passive: true });
  viewport?.addEventListener('resize', refresh, { passive: true });
  viewport?.addEventListener('scroll', refresh, { passive: true });
  document.addEventListener('focusin', refresh);
  document.addEventListener('focusout', refresh);
  touchLayout.addEventListener('change', refresh);
  const observer = new MutationObserver(refresh);
  observer.observe(document.body, { attributes: true, attributeFilter: ['data-screen'] });
  update();

  return () => {
    window.cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener('resize', refresh);
    window.removeEventListener('orientationchange', refresh);
    viewport?.removeEventListener('resize', refresh);
    viewport?.removeEventListener('scroll', refresh);
    document.removeEventListener('focusin', refresh);
    document.removeEventListener('focusout', refresh);
    touchLayout.removeEventListener('change', refresh);
    document.body.removeAttribute('data-compact-game');
  };
}
