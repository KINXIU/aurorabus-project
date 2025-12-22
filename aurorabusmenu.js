document.addEventListener('DOMContentLoaded', () => {
  console.log('[AuroraBus] JS loaded ✅');

  const menuBtn   = document.getElementById('menuBtn');
  const sideMenu  = document.getElementById('sideMenu');
  const closeMenu = document.getElementById('closeMenu');
  const overlay   = document.getElementById('overlay');

  const routeGroup  = document.getElementById('routeGroup');
  const routeToggle = document.getElementById('routeToggle');

  if (!menuBtn || !sideMenu || !closeMenu || !overlay) {
    console.warn('[AuroraBus] Menu elements missing ❌', { menuBtn, sideMenu, closeMenu, overlay });
    return;
  }

  function openMenu(){
    sideMenu.classList.add('is-open');
    overlay.classList.add('is-open');
    document.body.classList.add('no-scroll');
    sideMenu.setAttribute('aria-hidden', 'false');
  }

  function closeMenuFn(){
    sideMenu.classList.remove('is-open');
    overlay.classList.remove('is-open');
    document.body.classList.remove('no-scroll');
    sideMenu.setAttribute('aria-hidden', 'true');

    // 收合路線子選單
    if (routeGroup && routeToggle) {
      routeGroup.classList.remove('is-open');
      routeToggle.setAttribute('aria-expanded', 'false');
    }

    // 移除 focus，避免 aria-hidden 警告
    document.activeElement?.blur();
  }

  menuBtn.addEventListener('click', openMenu);
  closeMenu.addEventListener('click', closeMenuFn);
  overlay.addEventListener('click', closeMenuFn);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenuFn();
  });

  // ✅ 連結：點了就關選單（但不要阻止跳轉）
  document.querySelectorAll('.side-menu a').forEach(a => {
    a.addEventListener('click', () => closeMenuFn());
  });

  // 路線下拉
  if (routeGroup && routeToggle) {
    routeToggle.addEventListener('click', () => {
      const isOpen = routeGroup.classList.toggle('is-open');
      routeToggle.setAttribute('aria-expanded', String(isOpen));
    });
  }
});