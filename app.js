// 婷工作台 · 交互逻辑
(function () {
  let LEDGER = null;   // 账本数据（月份→交易），提升为模块级供首页联动
  const sidebar = document.getElementById('sidebar');
  const collapseBtn = document.getElementById('collapseBtn');
  const menuToggle = document.getElementById('menuToggle');
  const navItems = document.querySelectorAll('.nav-item[data-screen]');
  const screens = document.querySelectorAll('.screen');

  // 首页联动桥接：各子模块把数据/动作挂到这里，首页渲染时统一读取
  const HOME = {
    habitDone: 0, habitTotal: 0,
    monthInc: 0, monthExp: 0,
    todayHabits: null,          // function(y,m,d) -> {done,total}
    getDaily: null,             // function() -> {text,author} | null
    shuffleDaily: null,         // function() -> {text,author} | null
    importQuote: null,          // function(text) -> quoteId | null
    removeQuote: null,          // function(quoteId) -> bool
    openJin: null               // function()
  };
  // 个人资料
  const PROFILE_KEY = 'ting_profile_v1';
  let profile = { name: '路婷', avatar: '婷' };
  try { const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); if (p && typeof p === 'object') profile = Object.assign(profile, p); } catch (e) {}
  function saveProfile() { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch (e) {} }
  // 首页布局（板块顺序 + 折叠状态）
  const LAYOUT_KEY = 'ting_home_layout_v1';
  let homeLayout = { order: [], folded: {} };
  try { const l = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null'); if (l && typeof l === 'object') homeLayout = Object.assign(homeLayout, l); } catch (e) {}
  function saveLayout() { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(homeLayout)); } catch (e) {} }

  // 全局兜底：按 Esc 强制关闭所有彩蛋弹窗，避免任何弹窗卡住主界面
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      ['jinBadge', 'habitBadge'].forEach(id => {
        const el = document.getElementById(id);
        if (el) { el.hidden = true; clearTimeout(el._t); }
      });
    }
  });

  // 切换屏幕
  function showScreen(name) {
    navItems.forEach(i => i.classList.toggle('active', i.dataset.screen === name));
    screens.forEach(s => s.classList.toggle('active', s.id === 'screen-' + name));
    if (window.matchMedia('(max-width: 640px)').matches) sidebar.classList.remove('open');
    // 切屏时强制关闭所有彩蛋弹窗，避免徽章随屏幕飘来飘去卡住
    const hb = document.getElementById('habitBadge');
    const jb = document.getElementById('jinBadge');
    if (hb) { hb.hidden = true; clearTimeout(hb._t); }
    if (jb) { jb.hidden = true; clearTimeout(jb._t); }
    if (name === 'home') { applyHomeLayout(); renderHome(); }
  }
  navItems.forEach(i => i.addEventListener('click', e => {
    e.preventDefault();
    showScreen(i.dataset.screen);
  }));

  // 折叠 / 展开侧边栏：桌面端「收起」= 完全隐藏侧边栏（退出导航栏），主内容占满；移动端 = 关闭浮层
  const appEl = document.querySelector('.app');
  function isMobile() { return window.matchMedia('(max-width: 640px)').matches; }
  collapseBtn.addEventListener('click', () => {
    if (isMobile()) {
      sidebar.classList.remove('open');            // 移动端：关闭浮层 = 退出导航栏
    } else {
      appEl.classList.toggle('sidebar-hidden');     // 桌面端：隐藏侧边栏
      const hidden = appEl.classList.contains('sidebar-hidden');
      collapseBtn.querySelector('.cb-label').textContent = hidden ? '展开' : '收起';
    }
  });
  menuToggle.addEventListener('click', () => {
    if (isMobile()) {
      sidebar.classList.toggle('open');
    } else {
      appEl.classList.remove('sidebar-hidden');     // 桌面端：点汉堡键重新展开
      collapseBtn.querySelector('.cb-label').textContent = '收起';
    }
  });

  // ===== 首页：联动渲染 + 拖动排序 + 折叠 + 卡片跳转 + 头像设置 =====
  HOME.openJin = () => showScreen('jinnang');
  const homeSections = document.getElementById('homeSections');
  const homeAvatar = document.getElementById('homeAvatar');
  const homeHello = document.getElementById('homeHello');
  const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function setText(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }
  function setRing(pct) {
    pct = Math.max(0, Math.min(100, pct));
    const C = 251.327; // 2πr, r=40
    const fg = document.getElementById('homeRingFg');
    if (fg) fg.style.strokeDashoffset = (C * (1 - pct / 100)).toFixed(2);
    setText('homeRingPct', pct + '%');
    setText('homeRingPct2', pct + '%');
  }
  function encourageText(pct, total) {
    if (total === 0) return '今天还没有安排，先添加点小目标吧 🌱';
    if (pct >= 100) return '今天全部达成，太厉害了！🏆';
    if (pct >= 60) return '快要完成啦，再加把劲 💪';
    if (pct >= 30) return '稳步推进中，继续保持 ✨';
    if (pct > 0) return '迈出第一步，就已经很棒啦 🌿';
    return '新的一天，先给自己定个小目标吧 🌱';
  }
  function renderHomeHappy(label) {
    const list = document.getElementById('homeHappyList');
    const empty = document.getElementById('homeHappyEmpty');
    if (!list) return;
    const hs = (planStore[label] && planStore[label].happy) || [];
    list.innerHTML = '';
    if (empty) empty.style.display = hs.length ? 'none' : 'block';
    hs.forEach(h => {
      const item = document.createElement('div');
      item.className = 'note-line happy-prev';
      const fav = !!h.saved;
      item.innerHTML =
        '<span class="happy-heart' + (fav ? ' on' : '') + '" data-id="' + h.id + '" title="' + (fav ? '取消收藏' : '收藏到语录锦囊') + '">' + (fav ? '💗' : '🤍') + '</span>' +
        '<span class="happy-prev-text">' + esc(h.text) + '</span>';
      list.appendChild(item);
    });
    list.querySelectorAll('.happy-heart').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = +btn.dataset.id;
        const arr = (planStore[label] && planStore[label].happy) || [];
        const h = arr.find(x => x.id === id);
        if (!h) return;
        if (!h.saved) {
          const newId = HOME.importQuote && HOME.importQuote(h.text);
          if (newId) {
            h.saved = true; h.savedId = newId; savePlan();
            btn.classList.add('on'); btn.textContent = '💗'; btn.title = '取消收藏';
            praise('已收藏到语录锦囊 💖');
          } else {
            praise('收藏失败，请稍后再试');
          }
        } else {
          // 再点一次 → 取消收藏：按 savedId 从语录锦囊精确删除
          const ok = HOME.removeQuote && HOME.removeQuote(h.savedId);
          h.saved = false; h.savedId = null; savePlan();
          btn.classList.remove('on'); btn.textContent = '🤍'; btn.title = '收藏到语录锦囊';
          praise(ok ? '已取消收藏 🤍' : '已取消收藏状态');
        }
      });
    });
  }
  function renderHome() {
    if (!homeSections) return;
    syncProfileUI();
    const td = (HOME.getToday && HOME.getToday()) || { y: 2026, m: 6, d: 30, label: '7月30日' };
    const homeDate = document.getElementById('homeDate');
    if (homeDate) homeDate.textContent = (td.m + 1) + '月' + td.d + '日 · ' + WD[new Date(td.y, td.m, td.d).getDay()];

    // 待办（取自每日计划当日）
    const p = planStore[td.label] || { tasks: [] };
    const tasks = p.tasks || [];
    const tTotal = tasks.length;
    const tDone = tasks.filter(t => t.done).length;

    // 习惯（取自习惯打卡当日）
    const th = (HOME.todayHabits && HOME.todayHabits(td.y, td.m, td.d)) || { done: 0, total: 0 };

    // 今日完成度 = 已完成 (待办+习惯) / 总量
    const total = tTotal + th.total;
    const done = tDone + th.done;
    const pct = total ? Math.round(done / total * 100) : 0;
    setRing(pct);
    const enc = document.getElementById('homeEncourage');
    if (enc) enc.textContent = encourageText(pct, total);

    // 中间指标栏
    setText('homeTodoDone', tDone);
    setText('homeTodoTotal', tTotal);
    setText('homeHabitDone', th.done);
    setText('homeHabitTotal', th.total);
    const expEl = document.getElementById('homeExp');
    if (expEl) expEl.textContent = '¥' + Number((HOME.todayExpense && HOME.todayExpense()) || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });

    // 本月收支（复用现有联动）
    if (typeof renderHomeSummary === 'function') renderHomeSummary();

    // 开心碎碎念（随笔预览 + 爱心收藏导入）
    renderHomeHappy(td.label);

    // 今日金句（联动语录锦囊）
    const q = (HOME.getDaily && HOME.getDaily()) || null;
    const qt = document.getElementById('homeQuoteText');
    const qa = document.getElementById('homeQuoteAuthor');
    if (qt) qt.textContent = q ? q.text : '还没有可抽取的语录，去语录锦囊添加吧～';
    if (qa) qa.textContent = q && q.author ? ('—— ' + q.author) : '';
  }

  // —— 布局：顺序 + 折叠 ——
  function applyHomeLayout() {
    if (!homeSections) return;
    const secs = Array.from(homeSections.querySelectorAll('.home-sec'));
    const order = (homeLayout.order && homeLayout.order.length) ? homeLayout.order : null;
    if (order) {
      order.forEach(key => {
        const el = secs.find(s => s.dataset.sec === key);
        if (el) homeSections.appendChild(el);
      });
      secs.forEach(s => { if (!order.includes(s.dataset.sec)) homeSections.appendChild(s); });
    }
    secs.forEach(s => {
      const k = s.dataset.sec;
      const fold = !!(homeLayout.folded && homeLayout.folded[k]);
      s.classList.toggle('folded', fold);
    });
  }
  function saveHomeOrder() {
    homeLayout.order = Array.from(homeSections.children).map(c => c.dataset.sec).filter(Boolean);
    saveLayout();
  }
  function getDragAfter(container, y) {
    const els = Array.from(container.querySelectorAll('.home-sec:not(.dragging)'));
    let closest = { offset: -Infinity, element: null };
    for (const child of els) {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) closest = { offset: offset, element: child };
    }
    return closest.element;
  }
  function initHomeDrag() {
    if (!homeSections) return;
    let dragEl = null;
    homeSections.querySelectorAll('.home-sec').forEach(sec => {
      sec.addEventListener('dragstart', e => {
        if (!e.target.closest('.drag-handle')) { e.preventDefault(); return; } // 仅手柄可拖动
        dragEl = sec; sec.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', sec.dataset.sec); } catch (_) {}
      });
      sec.addEventListener('dragend', () => {
        if (dragEl) dragEl.classList.remove('dragging');
        dragEl = null; saveHomeOrder();
      });
    });
    homeSections.addEventListener('dragover', e => {
      e.preventDefault();
      if (!dragEl) return;
      const after = getDragAfter(homeSections, e.clientY);
      if (after == null) homeSections.appendChild(dragEl);
      else if (after !== dragEl) homeSections.insertBefore(dragEl, after);
    });
    homeSections.querySelectorAll('.sec-fold').forEach(btn => {
      btn.addEventListener('click', () => {
        const sec = btn.closest('.home-sec');
        const k = sec.dataset.sec;
        const fold = !sec.classList.contains('folded');
        sec.classList.toggle('folded', fold);
        homeLayout.folded = homeLayout.folded || {};
        homeLayout.folded[k] = fold;
        saveLayout();
      });
    });
  }

  // —— 卡片点击跳转对应功能页（手柄/折叠/换句/爱心除外）——
  if (homeSections) {
    homeSections.addEventListener('click', e => {
      if (e.target.closest('.sec-tools')) return;
      if (e.target.closest('#homeQuoteShuffle')) return;
      if (e.target.closest('.happy-heart')) return;
      const sec = e.target.closest('.home-sec');
      const target = sec && sec.dataset.target;
      if (target) showScreen(target);
    });
    const qShuffle = document.getElementById('homeQuoteShuffle');
    if (qShuffle) qShuffle.addEventListener('click', () => {
      const q = HOME.shuffleDaily && HOME.shuffleDaily();
      const qt = document.getElementById('homeQuoteText');
      const qa = document.getElementById('homeQuoteAuthor');
      if (q) { if (qt) qt.textContent = q.text; if (qa) qa.textContent = q.author ? ('—— ' + q.author) : ''; }
      else { if (qt) qt.textContent = '还没有可抽取的语录，去语录锦囊添加吧～'; if (qa) qa.textContent = ''; }
    });
  }

  // —— 右上角头像 → 个人设置 ——
  const settingsBackdrop = document.getElementById('settingsBackdrop');
  const setNameI = document.getElementById('setName');
  const setAvatarPicker = document.getElementById('setAvatarPicker');
  const setSave = document.getElementById('setSave');
  const setCancel = document.getElementById('setCancel');
  const AVATAR_OPTS = ['婷', '🌸', '🐱', '⭐', '🌿', '☕', '🌈', '🍓'];
  let selAvatar = profile.avatar || '婷';
  function renderAvatarPicker() {
    if (!setAvatarPicker) return;
    setAvatarPicker.innerHTML = '';
    AVATAR_OPTS.forEach(a => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'av-opt' + (a === selAvatar ? ' on' : '');
      b.textContent = a;
      b.addEventListener('click', () => { selAvatar = a; renderAvatarPicker(); });
      setAvatarPicker.appendChild(b);
    });
  }
  function openSettings() {
    if (setNameI) setNameI.value = profile.name || '';
    selAvatar = profile.avatar || '婷';
    renderAvatarPicker();
    if (settingsBackdrop) settingsBackdrop.hidden = false;
  }
  function closeSettings() { if (settingsBackdrop) settingsBackdrop.hidden = true; }
  if (homeAvatar) homeAvatar.addEventListener('click', openSettings);
  if (setCancel) setCancel.addEventListener('click', closeSettings);
  if (settingsBackdrop) settingsBackdrop.addEventListener('click', e => { if (e.target === settingsBackdrop) closeSettings(); });
  if (setSave) setSave.addEventListener('click', () => {
    profile.name = (setNameI && setNameI.value || '').trim() || '路婷';
    profile.avatar = selAvatar;
    saveProfile();
    syncProfileUI();
    closeSettings();
    praise('设置已保存 🌟');
  });

  // —— 工作台级统一备份 / 还原 ——
  const BACKUP_KEYS = ['ting_profile_v1', 'ting_home_layout_v1', 'ting_plan_v1', 'ting_habits_v1', 'ting_quotes_v1', 'ting_quote_cats_v1', 'ting_qdaily', 'ting_ledger_v1', 'ting_ledger_cats_v1'];
  function exportAll() {
    try {
      if (typeof savePlan === 'function') savePlan();
      if (typeof saveHabits === 'function') saveHabits();
      if (typeof saveQuotes === 'function') saveQuotes();
      if (typeof saveCats === 'function') saveCats();
      saveProfile(); saveLayout(); saveLedger(); saveLedgerCats();
    } catch (e) {}
    const data = {};
    BACKUP_KEYS.forEach(k => { const v = localStorage.getItem(k); if (v != null) data[k] = v; });
    const payload = { app: 'ting-workbench', version: 1, exportedAt: new Date().toISOString(), data };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const ts = new Date(), pad = n => String(n).padStart(2, '0');
    a.href = url;
    a.download = 'ting-backup-' + ts.getFullYear() + pad(ts.getMonth() + 1) + pad(ts.getDate()) + '-' + pad(ts.getHours()) + pad(ts.getMinutes()) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    praise('已导出备份文件 💾');
  }
  function importAll(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const payload = JSON.parse(reader.result);
        const data = payload && payload.data;
        if (!data || typeof data !== 'object') { praise('文件格式不正确'); return; }
        Object.keys(data).forEach(k => { try { localStorage.setItem(k, data[k]); } catch (e) {} });
        praise('恢复成功，正在重新加载…');
        setTimeout(() => location.reload(), 700);
      } catch (e) { praise('恢复失败：' + (e && e.message || e)); }
    };
    reader.readAsText(file);
  }
  const backupBtn = document.getElementById('backupBtn');
  const restoreBtn = document.getElementById('restoreBtn');
  const restoreFile = document.getElementById('restoreFile');
  if (backupBtn) backupBtn.addEventListener('click', exportAll);
  const navBackupBtn = document.getElementById('navBackupBtn');
  if (navBackupBtn) navBackupBtn.addEventListener('click', () => { exportAll(); if (window.matchMedia('(max-width: 640px)').matches) sidebar.classList.remove('open'); });
  if (restoreBtn) restoreBtn.addEventListener('click', () => { if (restoreFile) restoreFile.click(); });
  // 每日计划页顶部「💾 备份」按钮：导出全部数据（含每日计划）
  const planBackupBtn = document.getElementById('planBackupBtn');
  if (planBackupBtn) planBackupBtn.addEventListener('click', exportAll);
  // 个人设置：🗑 清空所有数据（先提醒备份，确认后删除本应用全部 localStorage）
  const clearDataBtn = document.getElementById('clearDataBtn');
  if (clearDataBtn) clearDataBtn.addEventListener('click', () => {
    uiConfirm('确定清空全部数据吗？此操作不可恢复，建议先点上方「💾 备份数据」！', true).then(ok => {
      if (!ok) return;
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf('ting_') === 0) keys.push(k);
      }
      keys.forEach(k => localStorage.removeItem(k));
      praise('已清空全部数据 🗑');
      closeSettings();
      location.reload();
    });
  });
  if (restoreFile) restoreFile.addEventListener('change', () => {
    if (restoreFile.files && restoreFile.files[0]) {
      uiConfirm('恢复会覆盖当前所有记录，确定继续？', true).then(ok => {
        if (ok) importAll(restoreFile.files[0]);
        restoreFile.value = '';
      });
    }
  });

  // —— 手机首次打开：一次性备份引导弹窗 ——
  const backupHintBackdrop = document.getElementById('backupHintBackdrop');
  const backupHintLater = document.getElementById('backupHintLater');
  const backupHintGo = document.getElementById('backupHintGo');
  function closeBackupHint() { if (backupHintBackdrop) backupHintBackdrop.hidden = true; }
  if (backupHintLater) backupHintLater.addEventListener('click', closeBackupHint);
  if (backupHintGo) backupHintGo.addEventListener('click', function () { closeBackupHint(); openSettings(); });
  if (backupHintBackdrop) backupHintBackdrop.addEventListener('click', function (e) { if (e.target === backupHintBackdrop) closeBackupHint(); });
  function maybeShowBackupHint() {
    try {
      if (localStorage.getItem('ting_backup_hinted')) return;
      var isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      if (!isMobile) return;
      if (backupHintBackdrop) backupHintBackdrop.hidden = false;
      localStorage.setItem('ting_backup_hinted', '1');
    } catch (e) {}
  }
  maybeShowBackupHint();

  function syncProfileUI() {
    if (homeHello) homeHello.textContent = '嗨，' + (profile.name || '路婷');
    if (homeAvatar) homeAvatar.textContent = profile.avatar || '婷';
  }

  // 夸奖提示
  const praiseToast = document.getElementById('praiseToast');
  function praise(msg) {
    praiseToast.textContent = msg;
    praiseToast.hidden = false;
    requestAnimationFrame(() => praiseToast.classList.add('show'));
    clearTimeout(praiseToast._t);
    praiseToast._t = setTimeout(() => {
      praiseToast.classList.remove('show');
      setTimeout(() => { praiseToast.hidden = true; }, 300);
    }, 2200);
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  // ===== 自定义弹窗（替代原生 prompt / confirm，避免被预览沙箱拦截） =====
  const dialogBackdrop = document.getElementById('dialogBackdrop');
  const dialogBox = document.getElementById('dialogBox');
  const dialogTitle = document.getElementById('dialogTitle');
  const dialogInput = document.getElementById('dialogInput');
  const dialogMsg = document.getElementById('dialogMsg');
  const dialogOk = document.getElementById('dialogOk');
  const dialogCancel = document.getElementById('dialogCancel');
  let dialogIsPrompt = true, dialogResolve = null;
  function openDialog(opts) {
    return new Promise(resolve => {
      dialogResolve = resolve;
      dialogIsPrompt = opts.showInput !== false;
      dialogTitle.textContent = opts.title || '';
      if (opts.message) { dialogMsg.textContent = opts.message; dialogMsg.hidden = false; }
      else { dialogMsg.hidden = true; }
      dialogInput.hidden = dialogIsPrompt ? false : true;
      dialogInput.value = opts.value || '';
      dialogInput.placeholder = opts.placeholder || '';
      dialogOk.textContent = opts.okText || '确定';
      dialogOk.classList.toggle('danger', !!opts.danger);
      dialogBackdrop.hidden = false;
      if (dialogIsPrompt) setTimeout(() => { dialogInput.focus(); dialogInput.select(); }, 30);
    });
  }
  // confirm 替代：返回 Promise<boolean>
  function uiConfirm(title, danger) {
    return openDialog({ title: title, showInput: false, okText: danger ? '删除' : '确定', danger: !!danger });
  }
  function closeDialog(result) {
    dialogBackdrop.hidden = true;
    const r = dialogResolve; dialogResolve = null;
    if (r) r(result);
  }
  dialogBackdrop.addEventListener('click', e => { if (e.target === dialogBackdrop) closeDialog(dialogIsPrompt ? null : false); });
  dialogCancel.addEventListener('click', () => closeDialog(dialogIsPrompt ? null : false));
  dialogOk.addEventListener('click', () => {
    if (dialogIsPrompt) closeDialog(dialogInput.value);
    else closeDialog(true);
  });
  dialogInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); closeDialog(dialogInput.value); }
    else if (e.key === 'Escape') { closeDialog(dialogIsPrompt ? null : false); }
  });

  // ===== 任务完成 · 鼓励语录（纯文字提示，无语音） =====
  const CHEER_LINES = [
    '任务顺利通关，你真的超厉害！',
    '又拿下一件事，成就感拉满啦！',
    '完美收官，辛苦啦，好好歇一歇～',
    '搞定收工！稳步前进，越来越棒！',
    '成功完成目标，下一项继续冲！',
    '进度条又前进一格，表现超亮眼！',
    '任务圆满结束，给努力的你点个赞！',
    '太棒咯，又完成一项小计划～',
    '辛苦努力有回报，你超靠谱的！',
    '利落完成目标，执行力满分。',
    '阶段性任务落幕，节奏稳稳拿捏。',
    '又攻克一项事项，稳步奔赴目标。'
  ];
  let lastLineIdx = -1;
  function playCheer(taskTitle, suffix) {
    let i;
    do { i = Math.floor(Math.random() * CHEER_LINES.length); } while (i === lastLineIdx && CHEER_LINES.length > 1);
    lastLineIdx = i;
    const line = CHEER_LINES[i];
    let msg = '🎉 ' + line;
    if (taskTitle) msg += '「' + taskTitle + '」';
    if (suffix) msg += ' ' + suffix;
    praise(msg);
  }

  // ===== 小日历选择器（点日期胶囊弹出，可选 年月日 / 年月） =====
  const calPickerEl = document.getElementById('calPicker');
  const cpBackdropEl = document.getElementById('cpBackdrop');
  let cpMode = 'day', cpViewY = 2026, cpViewM = 6, cpSelY = 2026, cpSelM = 6, cpSelD = null, cpOnSelect = null;
  const cpDow = ['一', '二', '三', '四', '五', '六', '日'];
  const cpMonths = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

  function renderCalPicker() {
    const isDay = cpMode === 'day';
    let head = '<div class="cp-head">';
    if (isDay) {
      head += '<button class="cp-nav" data-nav="-12" type="button">«</button>';
      head += '<button class="cp-nav" data-nav="-1" type="button">‹</button>';
      head += '<span class="cp-title">' + cpViewY + '年' + (cpViewM + 1) + '月</span>';
      head += '<button class="cp-nav" data-nav="1" type="button">›</button>';
      head += '<button class="cp-nav" data-nav="12" type="button">»</button>';
    } else {
      head += '<button class="cp-nav" data-nav="-12" type="button">«</button>';
      head += '<span class="cp-title">' + cpViewY + '年</span>';
      head += '<button class="cp-nav" data-nav="12" type="button">»</button>';
    }
    head += '</div>';

    let body = '<div class="cp-body">';
    if (isDay) {
      body += '<div class="cp-dow">';
      cpDow.forEach(d => body += '<span>' + d + '</span>');
      body += '</div>';
      const off = (new Date(cpViewY, cpViewM, 1).getDay() + 6) % 7;
      const total = new Date(cpViewY, cpViewM + 1, 0).getDate();
      body += '<div class="cp-grid">';
      for (let i = 0; i < off; i++) body += '<span class="cp-cell empty"></span>';
      for (let d = 1; d <= total; d++) {
        const sel = (cpViewY === cpSelY && cpViewM === cpSelM && d === cpSelD) ? ' sel' : '';
        body += '<span class="cp-cell' + sel + '" data-d="' + d + '">' + d + '</span>';
      }
      const trailing = (7 - ((off + total) % 7)) % 7;
      for (let i = 0; i < trailing; i++) body += '<span class="cp-cell empty"></span>';
      body += '</div>';
    } else {
      body += '<div class="cp-month-grid">';
      cpMonths.forEach((mm, idx) => {
        const sel = (cpViewY === cpSelY && idx === cpSelM) ? ' sel' : '';
        body += '<span class="cp-month' + sel + '" data-m="' + idx + '">' + mm + '</span>';
      });
      body += '</div>';
    }
    body += '</div>';
    calPickerEl.innerHTML = head + body;
  }

  function openCalPicker(mode, anchor, selY, selM, selD, onSelect) {
    cpMode = mode;
    cpViewY = selY; cpViewM = selM;
    cpSelY = selY; cpSelM = selM; cpSelD = selD;
    cpOnSelect = onSelect;
    renderCalPicker();
    calPickerEl.hidden = false;
    cpBackdropEl.hidden = false;
  }
  function closeCalPicker() {
    calPickerEl.hidden = true;
    cpBackdropEl.hidden = true;
    calPickerEl.innerHTML = '';
  }
  if (cpBackdropEl) cpBackdropEl.addEventListener('click', closeCalPicker);
  if (calPickerEl) calPickerEl.addEventListener('click', e => {
    const nav = e.target.closest('.cp-nav');
    if (nav) {
      const delta = parseInt(nav.dataset.nav, 10);
      if (cpMode === 'day') {
        const d = new Date(cpViewY, cpViewM + delta, 1);
        cpViewY = d.getFullYear(); cpViewM = d.getMonth();
      } else {
        cpViewY += delta / 12;
      }
      renderCalPicker();
      return;
    }
    const cell = e.target.closest('.cp-cell');
    if (cell && !cell.classList.contains('empty')) {
      const d = parseInt(cell.dataset.d, 10);
      closeCalPicker();
      if (cpOnSelect) cpOnSelect(cpViewY, cpViewM, d);
      return;
    }
    const mon = e.target.closest('.cp-month');
    if (mon) {
      const m = parseInt(mon.dataset.m, 10);
      closeCalPicker();
      if (cpOnSelect) cpOnSelect(cpViewY, m);
    }
  });

  // ===== 每日计划 · 今日待办 =====
  const taskList = document.getElementById('taskList');
  const pgFill = document.getElementById('pgFill');
  const pgPct = document.getElementById('pgPct');
  const pgDone = document.getElementById('pgDone');
  const pgTotal = document.getElementById('pgTotal');
  const pgEmoji = document.getElementById('pgEmoji');
  let happySeq = 1; let inspSeq = 1;
  const prioText = p => ({ high: '高优', mid: '中优', low: '低优' }[p] || '中优');
  let taskSeq = 1;
  let fragSeq = 1;
  let planY = 2026, planM = 6, planD = 30;   // 当前查看日期（planM 为 0-indexed）
  const dayLabel = d => (planM + 1) + '月' + d + '日';
  // 每日计划数据：按天存储，切换日期互不干扰（持久化到 localStorage，刷新不丢）
  const PLAN_KEY = 'ting_plan_v1';
  let planStore = {};
  function ensureDay(d) {
    const k = dayLabel(d);
    if (!planStore[k]) planStore[k] = { tasks: [], frags: [], happy: [], insp: [] };
    if (!planStore[k].happy) planStore[k].happy = [];
    if (!planStore[k].insp) planStore[k].insp = [];
    return planStore[k];
  }
  function savePlan() { try { localStorage.setItem(PLAN_KEY, JSON.stringify(planStore)); } catch (e) {} }
  function seedToday() {
    const t = ensureDay(30).tasks;
    t.push({ id: taskSeq++, title: '完成工作周报', start: '09:00', end: '10:00', prio: 'high', done: true, record: null });
    t.push({ id: taskSeq++, title: '健身 30 分钟', start: '18:30', end: '19:00', prio: 'mid', done: false, record: null, note: '今天试试新路线 🏃' });
    t.push({ id: taskSeq++, title: '阅读《设计心理学》', start: '21:00', end: '21:30', prio: 'low', done: false, record: null });
    const f = ensureDay(30).frags;
    f.push({ id: fragSeq++, text: '喝够 8 杯水', done: true });
    f.push({ id: fragSeq++, text: '散步 20 分钟', done: false });
    const h = ensureDay(30).happy;
    h.push({ id: happySeq++, text: '今天喝到了超好喝的草莓奶昔🍓', fav: false });
    h.push({ id: happySeq++, text: '路过的猫猫主动蹭了我的手', fav: false });
    const ins = ensureDay(30).insp;
    ins.push({ id: inspSeq++, text: '给工作台加一个灵感收集区 ✨' });
  }
  function loadPlan() {
    try {
      const raw = localStorage.getItem(PLAN_KEY);
      if (raw) { planStore = JSON.parse(raw); }
    } catch (e) {}
    // 补全结构，保证老数据也能正常渲染
    Object.keys(planStore).forEach(k => {
      const d = planStore[k];
      if (!d.tasks) d.tasks = [];
      if (!d.frags) d.frags = [];
      if (!d.happy) d.happy = [];
      if (!d.insp) d.insp = [];
      d.happy.forEach(h => { if (h.fav === undefined) h.fav = false; });
    });
    if (!planStore[dayLabel(30)]) { seedToday(); savePlan(); }
  }
  loadPlan();
  let currentDay = dayLabel(30);
  // 暴露「首页当前日期」给各模块联动（待办 / 习惯 / 当日支出统一口径）
  HOME.getToday = () => ({ y: planY, m: planM, d: planD, label: currentDay });

  function renderTasks() {
    const tasks = planStore[currentDay].tasks;
    taskList.innerHTML = '';
    tasks.forEach(task => {
      const el = document.createElement('div');
      el.className = 'task' + (task.done ? ' done' : '') + (task.note ? ' has-note' : '');
      el.dataset.id = task.id;
      el.innerHTML =
        '<div class="cb ' + (task.done ? 'done' : '') + '" data-act="toggle"></div>' +
        '<div class="task-info">' +
          '<div class="t-title" data-act="title">' + esc(task.title) + '</div>' +
          '<div class="t-meta">' +
            '<span class="time-edit" data-act="time">🕐 ' + task.start + ' – ' + task.end + '</span>' +
            '<span class="prio ' + task.prio + '" data-act="prio">' + prioText(task.prio) + '</span>' +
          '</div>' +
          (task.record ? '<div class="t-record">✓ ' + esc(task.record) + '</div>' : '') +
        '</div>' +
        '<div class="task-tools">' +
          '<button class="note-btn" data-act="note" title="说点什么">💬</button>' +
          '<button class="timer-btn" data-act="timer" title="计时">⏱</button>' +
          '<button class="del-btn" data-act="del" title="删除">×</button>' +
        '</div>';
      taskList.appendChild(el);
    });
    updateProgress();
    savePlan();
  }

  taskList.addEventListener('click', async (e) => {
    const el = e.target.closest('.task');
    if (!el) return;
    const id = +el.dataset.id;
    const tasks = planStore[currentDay].tasks;
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.dataset.act;

    if (act === 'toggle') {
      const cb = el.querySelector('.cb');
      task.done = !task.done;
      if (task.done) {
        cb.classList.add('done', 'pop');
        cb.addEventListener('animationend', () => cb.classList.remove('pop'), { once: true });
        if (!task.record) {
          const now = new Date();
          const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
          task.record = '完成于 ' + hh + ':' + mm;
        }
        playCheer(task.title);
        el.classList.add('done');
      } else {
        cb.classList.remove('done');
        task.record = null;
        el.classList.remove('done');
      }
    } else if (act === 'title') {
      const name = await openDialog({ title: '修改待办名称', value: task.title });
      if (name && name.trim()) { task.title = name.trim(); renderTasks(); }
    } else if (act === 'prio') {
      task.prio = task.prio === 'high' ? 'mid' : task.prio === 'mid' ? 'low' : 'high';
      renderTasks();
    } else if (act === 'time') {
      openTimeEditor(task, el);
    } else if (act === 'timer') {
      openTimer(task);
    } else if (act === 'note') {
      toggleNote(el, task, 'task');
    } else if (act === 'del') {
      const ok = await uiConfirm('删除待办「' + task.title + '」？', true);
      if (ok) {
        planStore[currentDay].tasks = planStore[currentDay].tasks.filter(t => t.id !== id);
        renderTasks();
      }
    }
  });

  function openTimeEditor(task, el) {
    const span = el.querySelector('[data-act="time"]');
    const wrap = document.createElement('span');
    wrap.className = 'time-edit-wrap';
    wrap.innerHTML = '<input type="time" class="time-in" value="' + task.start + '"><span class="dash">–</span><input type="time" class="time-in" value="' + task.end + '">';
    span.replaceWith(wrap);
    const ins = wrap.querySelectorAll('input');
    const commit = () => {
      task.start = ins[0].value || task.start;
      task.end = ins[1].value || task.end;
      renderTasks();
    };
    ins[0].addEventListener('change', commit);
    ins[1].addEventListener('change', commit);
  }

  document.getElementById('addTaskBtn').addEventListener('click', async () => {
    const name = await openDialog({ title: '新待办事项', placeholder: '例如：写周报', okText: '添加' });
    if (name && name.trim()) {
      planStore[currentDay].tasks.push({ id: taskSeq++, title: name.trim(), start: '09:00', end: '10:00', prio: 'mid', done: false, record: null });
      renderTasks();
    }
  });

  // ===== 碎片小事 =====
  const fragList = document.getElementById('fragList');
  function renderFrags() {
    const frags = planStore[currentDay].frags;
    fragList.innerHTML = '';
    frags.forEach(f => {
      const el = document.createElement('div');
      el.className = 'frag-item' + (f.done ? ' done' : '') + (f.note ? ' has-note' : '');
      el.dataset.id = f.id;
      el.innerHTML = '<div class="cb-sm ' + (f.done ? 'done' : '') + '" data-act="ftoggle"></div>' +
        '<div class="frag-body">' +
          '<div class="frag-text" data-act="ftext">' + esc(f.text) + '</div>' +
          (f.note ? '<div class="f-note-preview" data-act="note">' + esc(f.note) + '</div>' : '') +
        '</div>' +
        '<div class="frag-tools">' +
          '<button class="note-btn" data-act="note" title="说点什么">💬</button>' +
          '<button class="del-btn" data-act="fdel" title="删除">×</button>' +
        '</div>';
      fragList.appendChild(el);
    });
    updateProgress();
    savePlan();
  }
  fragList.addEventListener('click', async (e) => {
    const el = e.target.closest('.frag-item');
    if (!el) return;
    const id = +el.dataset.id;
    const frags = planStore[currentDay].frags;
    const f = frags.find(x => x.id === id);
    if (!f) return;
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.dataset.act;
    if (act === 'ftoggle') {
      f.done = !f.done;
      el.classList.toggle('done', f.done);
      el.querySelector('.cb-sm').classList.toggle('done', f.done);
    } else if (act === 'ftext') {
      const t = await openDialog({ title: '修改碎片小事', value: f.text });
      if (t && t.trim()) { f.text = t.trim(); renderFrags(); }
    } else if (act === 'note') {
      toggleNote(el, f, 'frag');
    } else if (act === 'fdel') {
      const ok = await uiConfirm('删除「' + f.text + '」？', true);
      if (ok) { planStore[currentDay].frags = planStore[currentDay].frags.filter(x => x.id !== id); renderFrags(); }
    }
  });
  document.getElementById('addFragBtn').addEventListener('click', async () => {
    const t = await openDialog({ title: '新碎片小事', placeholder: '例如：喝够 8 杯水', okText: '添加' });
    if (t && t.trim()) {
      planStore[currentDay].frags.push({ id: fragSeq++, text: t.trim(), done: false });
      renderFrags();
    }
  });

  // ===== 事项备注「说点什么」：点 💬 就地展开输入，再次点击/保存收起并写回 =====
  function toggleNote(el, item, kind) {
    const existing = el.querySelector('.note-edit');
    if (existing) {
      const ta = existing.querySelector('textarea');
      item.note = (ta.value || '').trim();
      existing.remove();
      if (kind === 'task') renderTasks(); else renderFrags();
      return;
    }
    const box = document.createElement('div');
    box.className = 'note-edit';
    box.innerHTML = '<textarea class="note-ta" placeholder="说点什么…（想法、备注、临时记录）">' + esc(item.note || '') + '</textarea>' +
      '<div class="note-actions"><button class="note-save">保存</button></div>';
    el.appendChild(box);
    const ta = box.querySelector('textarea');
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    box.addEventListener('click', ev => ev.stopPropagation());
    box.querySelector('.note-save').addEventListener('click', () => {
      item.note = (ta.value || '').trim();
      box.remove();
      if (kind === 'task') renderTasks(); else renderFrags();
    });
  }

  // ===== 进度条：全局（限时待办，明亮蜜桃珊瑚）+ 待办迷你同步（同款）+ 表情/奖杯彩蛋 =====
  let lastWasFull = false;
  function updateProgress() {
    const p = planStore[currentDay] || { tasks: [], frags: [] };
    const tasks = p.tasks || [];
    const tTotal = tasks.length, tDone = tasks.filter(t => t.done).length;
    const tPct = tTotal ? Math.round(tDone / tTotal * 100) : 0;
    pgFill.style.width = tPct + '%';
    pgPct.textContent = tPct + '%';
    pgPct.style.color = tPct >= 50 ? '#fff' : 'var(--prog-num)';
    pgDone.textContent = tDone;
    pgTotal.textContent = tTotal;
    // 可爱小表情随进度变化 + 满进度彩蛋
    let emoji = '🌱';
    if (tPct === 0) emoji = '📝';
    else if (tPct < 50) emoji = '🌱';
    else if (tPct < 100) emoji = '🌸';
    else emoji = '🏆';
    if (pgEmoji) pgEmoji.textContent = emoji;
    if (tTotal > 0 && tPct === 100 && !lastWasFull) {
      praise('🏆 全部完成啦，你今天超棒！');
    }
    lastWasFull = (tTotal > 0 && tPct === 100);
  }

  // ===== 小烦恼树洞 · 翻篇（自动填充治愈短句）+ 隐私隐藏 + 历史记录 =====
  const worryArea = document.getElementById('worryArea');
  const worryHistory = document.getElementById('worryHistory');
  const historyToggle = document.getElementById('historyToggle');
  const flipBtn = document.getElementById('flipBtn');
  const worryCard = document.getElementById('worryCard');
  const worryStore = [];
  const HEALING_LINES = [
    '已经写下来了，情绪就有了出口。深呼吸，明天又是新的一天 🌿',
    '你愿意说出来，就已经很勇敢了。烦恼会过去，你不会。',
    '抱抱你，当下的难处只是暂时的，温柔待自己。',
    '把不开心留在这一页，轻装上阵吧 🍃',
    '你已经尽力了，允许自己偶尔脆弱，没关系的。',
    '风会吹散乌云，时间会抚平褶皱。先好好休息。',
    '说出来就轻松了一半，剩下的交给时间慢慢消化～',
    '你比自己以为的更坚强。翻篇，是为了更好地出发。'
  ];
  let lastHealIdx = -1;
  function pickHeal() {
    let i; do { i = Math.floor(Math.random() * HEALING_LINES.length); } while (i === lastHealIdx && HEALING_LINES.length > 1);
    lastHealIdx = i; return HEALING_LINES[i];
  }
  function renderWorryHistory() {
    worryHistory.innerHTML = '';
    if (!worryStore.length) { worryHistory.innerHTML = '<div class="history-empty">还没有翻篇的记录哦～</div>'; return; }
    worryStore.slice().reverse().forEach(h => {
      const it = document.createElement('div'); it.className = 'history-item';
      it.innerHTML = '<div class="history-date">' + esc(h.date) + '</div><div class="history-text">' + esc(h.text) + '</div>' + (h.heal ? '<div class="history-heal">🌿 ' + esc(h.heal) + '</div>' : '');
      worryHistory.appendChild(it);
    });
  }
  if (flipBtn) {
    flipBtn.addEventListener('click', () => {
      const txt = (worryArea.value || '').trim();
      if (!txt) { praise('先写点什么，再翻篇吧～'); return; }
      const d = new Date(), pad = n => String(n).padStart(2, '0');
      const date = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
      const heal = pickHeal();
      worryStore.push({ date, text: txt, heal });
      worryArea.value = heal;      // 自动填充治愈短句，完成情绪和解
      renderWorryHistory();
      praise('翻篇啦 🌿 已收进小抽屉，并送上治愈短句');
    });
  }
  if (historyToggle) {
    historyToggle.addEventListener('click', () => {
      const show = worryHistory.hidden;
      worryHistory.hidden = !show;
      if (show && !worryHistory.children.length) renderWorryHistory();
      historyToggle.textContent = show ? '收起翻篇记录 ▲' : '📜 看翻篇记录';
    });
  }

  // ===== 计时弹窗 =====
  const modal = document.getElementById('timerModal');
  const timerTaskName = document.getElementById('timerTaskName');
  const timerDisplay = document.getElementById('timerDisplay');
  const timerRec = document.getElementById('timerRec');
  const timerStart = document.getElementById('timerStart');
  const timerEnd = document.getElementById('timerEnd');
  const timerCancel = document.getElementById('timerCancel');
  const timer = { taskId: null, elapsed: 0, runStart: 0, running: false, iv: null };

  function fmt(ms) {
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    const pad = n => String(n).padStart(2, '0');
    return h > 0 ? (h + ':' + pad(m) + ':' + pad(sec)) : (pad(m) + ':' + pad(sec));
  }
  function hhmm(ts) {
    const d = new Date(ts), pad = n => String(n).padStart(2, '0');
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function openTimer(task) {
    timer.taskId = task.id; timer.elapsed = 0; timer.runStart = 0; timer.running = false;
    timerTaskName.textContent = task.title;
    timerDisplay.textContent = '00:00';
    timerRec.textContent = '';
    timerStart.textContent = '开始';
    timerStart.disabled = false;
    timerEnd.disabled = true;
    modal.hidden = false;
  }
  function tick() {
    timerDisplay.textContent = fmt(timer.elapsed + (timer.running ? Date.now() - timer.runStart : 0));
  }
  timerStart.addEventListener('click', () => {
    if (!timer.running) {
      timer.runStart = Date.now(); timer.running = true;
      timerStart.textContent = '暂停';
      timerEnd.disabled = false;
      timer.iv = setInterval(tick, 250);
    } else {
      timer.elapsed += Date.now() - timer.runStart;
      timer.running = false;
      timerStart.textContent = '开始';
      clearInterval(timer.iv);
      tick();
    }
  });
  function closeTimer() { timer.running = false; clearInterval(timer.iv); modal.hidden = true; }
  timerCancel.addEventListener('click', closeTimer);
  modal.addEventListener('click', e => { if (e.target === modal) closeTimer(); });
  timerEnd.addEventListener('click', () => {
    if (timer.running) { timer.elapsed += Date.now() - timer.runStart; timer.running = false; clearInterval(timer.iv); }
    const task = planStore[currentDay].tasks.find(t => t.id === timer.taskId);
    const end = Date.now();
    const minutes = Math.max(1, Math.round(timer.elapsed / 60000));
    if (task) {
      task.done = true;
      if (timer.elapsed >= 1000) {
        const start = end - timer.elapsed;
        task.record = '完成时段 ' + hhmm(start) + '–' + hhmm(end) + ' · 用时 ' + minutes + ' 分钟';
        playCheer(task.title, '用时 ' + minutes + ' 分钟 🎉');
      } else {
        task.record = '已完成 ✓';
        playCheer(task.title);
      }
      renderTasks();
    }
    closeTimer();
  });

  // ===== 习惯打卡（含月份切换） =====
  const habitList = document.getElementById('habitList');
  if (habitList) {
    const STORE_KEY = 'ting_habits_v1';
    const DOW = ['一', '二', '三', '四', '五', '六', '日'];
    const today = new Date();
    const TODAY = { y: today.getFullYear(), m: today.getMonth(), d: today.getDate() };
    let hY = TODAY.y, hM = TODAY.m;
    let viewMode = 'month';
    const HABIT_PALETTE = ['#9C7BD9', '#FF9EB5', '#7FC8A9', '#F4B860', '#6FB1E0', '#C9A0E0', '#FF8A8A', '#8FD3B0', '#E0A35E', '#88C0D0', '#B5D56A', '#F49AC2'];
    const ICON_POOL = ['💧', '📚', '🏃', '🌿', '🧘', '✍️', '🍎', '😴', '🎯', '🎸', '☕', '🧹', '💡', '🌸', '🐱', '🍵', '📝', '🎨', '🚶', '💊'];
    let iconPoolIdx = 0;
    const firstOffset = (y, m) => (new Date(y, m, 1).getDay() + 6) % 7;
    const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
    const mKey = (y, m) => y + '-' + (m + 1);
    const uid = () => 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
    function hexToRgb(hex) { const h = hex.replace('#', ''); return { r: parseInt(h.substr(0, 2), 16), g: parseInt(h.substr(2, 2), 16), b: parseInt(h.substr(4, 2), 16) }; }

    // —— 数据层（与 UI / 配色 / 布局完全解耦，localStorage 持久化）——
    function defaultHabits() {
      const july = '2026-7';
      return [
        { id: uid(), name: '喝水 8 杯', icon: '💧', color: '#9C7BD9', goal: 25, reminder: false, reminderTime: '21:00', order: 0, archived: false, months: { [july]: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27, 28, 29, 30, 31] } },
        { id: uid(), name: '阅读 30 分钟', icon: '📚', color: '#F4B860', goal: 20, reminder: false, reminderTime: '21:00', order: 1, archived: false, months: { [july]: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30] } },
        { id: uid(), name: '运动打卡', icon: '🏃', color: '#7FC8A9', goal: 15, reminder: false, reminderTime: '21:00', order: 2, archived: false, months: { [july]: [1, 3, 5, 8, 10, 12, 15, 17, 19, 22, 24, 26, 29, 31] } }
      ];
    }
    let HABITS = [];
    function loadHabits() {
      try { const raw = localStorage.getItem(STORE_KEY); if (raw) { HABITS = JSON.parse(raw); return; } } catch (e) {}
      HABITS = defaultHabits(); saveHabits();
    }
    function saveHabits() { try { localStorage.setItem(STORE_KEY, JSON.stringify(HABITS)); } catch (e) {} }
    function sortedHabits() { return HABITS.filter(h => !h.archived).slice().sort((a, b) => (a.order || 0) - (b.order || 0)); }
    function getMonthSet(h, y, m) { return new Set(h.months[mKey(y, m)] || []); }
    function setMonthSet(h, y, m, set) { h.months[mKey(y, m)] = Array.from(set).sort((a, b) => a - b); }
    function isCheckedOn(h, y, m, d) { return getMonthSet(h, y, m).has(d); }

    function currentStreak(h) {
      let s = 0;
      for (let off = 0; off < 400; off++) {
        const d = new Date(TODAY.y, TODAY.m, TODAY.d - off);
        if (isCheckedOn(h, d.getFullYear(), d.getMonth(), d.getDate())) s++; else break;
      }
      return s;
    }
    function breakGap(h) {
      let g = 0;
      for (let off = 0; off < 400; off++) {
        const d = new Date(TODAY.y, TODAY.m, TODAY.d - off);
        if (isCheckedOn(h, d.getFullYear(), d.getMonth(), d.getDate())) break;
        g++;
      }
      return g;
    }
    function monthLongest(h, y, m) {
      const total = daysInMonth(y, m), set = getMonthSet(h, y, m);
      let best = 0, run = 0;
      for (let d = 1; d <= total; d++) { if (set.has(d)) { run++; best = Math.max(best, run); } else run = 0; }
      return best;
    }
    function monthRatio(h, y, m) {
      const total = daysInMonth(y, m);
      return total ? getMonthSet(h, y, m).size / total : 0;
    }

    // —— 渲染 ——
    function renderHabits() {
      habitList.innerHTML = '';
      document.getElementById('habitMonthPill').textContent = hY + '年' + (hM + 1) + '月';
      setViewUI();
      if (viewMode === 'year') { habitList.appendChild(renderYearView()); return; }
      habitList.appendChild(buildSummaryCard());
      sortedHabits().forEach(h => habitList.appendChild(buildHabitCard(h)));
      const archived = HABITS.filter(h => h.archived);
      if (archived.length) habitList.appendChild(buildArchivedSection(archived));
      initDrag();
    }
    function buildSummaryCard() {
      const card = el('div', 'card summary-card');
      card.appendChild(buildCollapseHead('📊 本月习惯总览', 'habitSummaryBody', hY + '年' + (hM + 1) + '月'));
      const body = el('div', 'summary-body'); body.id = 'habitSummaryBody';
      const active = sortedHabits();
      if (!active.length) { body.appendChild(el('div', 'summary-empty', '还没有习惯，点右上角 ＋ 添加吧')); card.appendChild(body); return card; }
      let sum = 0, maxLong = 0, best = null, worst = null;
      const ratios = active.map(h => {
        const r = monthRatio(h, hY, hM); sum += r;
        const lg = monthLongest(h, hY, hM); maxLong = Math.max(maxLong, lg);
        if (best == null || r > best.r) best = { h, r };
        if (worst == null || r < worst.r) worst = { h, r };
        return { h, r };
      });
      const avg = Math.round(sum / active.length * 100);
      const stats = el('div', 'summary-stats');
      stats.innerHTML = '<div class="ss"><div class="ss-v">' + avg + '%</div><div class="ss-l">平均完成率</div></div>' +
        '<div class="ss"><div class="ss-v">' + maxLong + '<span class="ss-u">天</span></div><div class="ss-l">最高连续</div></div>';
      body.appendChild(stats);
      let txt = '';
      if (best && worst && best.h !== worst.h) txt = best.h.name + ' 坚持最好，' + worst.h.name + ' 偶尔中断';
      else if (active.length === 1) txt = active[0].name + ' 本月完成 ' + avg + '%';
      else txt = '继续加油，保持节奏～';
      body.appendChild(el('div', 'summary-text', txt));
      body.appendChild(buildMiniDonut(ratios));
      card.appendChild(body);
      return card;
    }
    function buildCollapseHead(title, bodyId, sub) {
      const head = el('div', 'card-title row-between summary-head');
      head.appendChild(el('span', null, title));
      const right = el('div', 'summary-head-right');
      if (sub) right.appendChild(el('span', 'summary-sub', sub));
      const fold = el('button', 'fold-btn'); fold.textContent = '⌄';
      fold.addEventListener('click', () => { const b = document.getElementById(bodyId); if (b) { b.hidden = !b.hidden; fold.classList.toggle('folded', b.hidden); } });
      right.appendChild(fold); head.appendChild(right);
      return head;
    }
    function buildMiniDonut(ratios) {
      const R = 42, SW = 12, C = 2 * Math.PI * R;
      const total = ratios.reduce((s, x) => s + x.r, 0) || 1;
      let acc = 0; let circles = '';
      ratios.forEach(({ h, r }) => {
        const len = (r / total) * C;
        circles += '<circle cx="56" cy="56" r="' + R + '" fill="none" stroke="' + h.color + '" stroke-width="' + SW + '" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-acc).toFixed(2) + '"/>';
        acc += len;
      });
      const cont = el('div', 'mini-donut-cont');
      const wrap = el('div', 'mini-donut'); wrap.innerHTML = '<svg width="112" height="112" viewBox="0 0 112 112">' + circles + '</svg>';
      const legend = el('div', 'mini-legend');
      ratios.forEach(({ h, r }) => {
        legend.appendChild(el('div', 'ml-row', '<span class="ml-dot" style="background:' + h.color + '"></span><span class="ml-name">' + h.icon + ' ' + esc(h.name) + '</span><span class="ml-pct">' + Math.round(r * 100) + '%</span>'));
      });
      cont.appendChild(wrap); cont.appendChild(legend);
      return cont;
    }
    function buildHabitCard(h) {
      const card = el('div', 'card habit-card'); card.dataset.id = h.id;
      const head = el('div', 'habit-head');
      const nm = el('div', 'habit-name', '<span class="habit-emoji">' + h.icon + '</span>' + esc(h.name));
      const acts = el('div', 'habit-actions');
      const st = el('span', 'habit-streak');
      const streak = currentStreak(h), broken = breakGap(h) >= 3;
      st.innerHTML = '🔥 ' + (streak || 0); if (broken) st.classList.add('broken');
      const more = el('button', 'habit-more'); more.textContent = '⋮'; more.title = '更多设置';
      more.addEventListener('click', e => { e.stopPropagation(); openHabitSettings(h); });
      acts.appendChild(st); acts.appendChild(more);
      head.appendChild(nm); head.appendChild(acts);
      card.appendChild(head);
      card.appendChild(buildCalendar(h));
      return card;
    }
    function buildCalendar(h) {
      const wrap = el('div', 'cal');
      const dow = el('div', 'cal-dow'); DOW.forEach(d => { const s = el('span'); s.textContent = d; dow.appendChild(s); }); wrap.appendChild(dow);
      const grid = el('div', 'cal-grid');
      const off = firstOffset(hY, hM), total = daysInMonth(hY, hM), set = getMonthSet(h, hY, hM);
      for (let i = 0; i < off; i++) grid.appendChild(el('span', 'cal-cell empty'));
      for (let d = 1; d <= total; d++) {
        const isToday = (hY === TODAY.y && hM === TODAY.m && d === TODAY.d);
        const c = el('span', 'cal-cell' + (set.has(d) ? ' checked' : '') + (isToday ? ' today' : ''));
        c.textContent = d;
        c.addEventListener('click', () => {
          const cur = getMonthSet(h, hY, hM);
          if (cur.has(d)) { cur.delete(d); c.classList.remove('checked'); }
          else { cur.add(d); c.classList.add('checked'); showBadge(h); }
          setMonthSet(h, hY, hM, cur); saveHabits(); updateStreakUI(h);
        });
        grid.appendChild(c);
      }
      const trailing = (7 - ((off + total) % 7)) % 7;
      for (let i = 0; i < trailing; i++) grid.appendChild(el('span', 'cal-cell empty'));
      wrap.appendChild(grid);
      return wrap;
    }
    function updateStreakUI(h) {
      const card = habitList.querySelector('.habit-card[data-id="' + h.id + '"]');
      if (!card) return;
      const st = card.querySelector('.habit-streak');
      const streak = currentStreak(h), broken = breakGap(h) >= 3;
      st.innerHTML = '🔥 ' + (streak || 0); st.classList.toggle('broken', broken);
    }
    function buildArchivedSection(list) {
      const card = el('div', 'card archived-card');
      card.appendChild(buildCollapseHead('📦 已归档习惯（' + list.length + '）', 'archivedBody', null));
      const body = el('div', 'archived-body'); body.id = 'archivedBody';
      list.forEach(h => {
        const row = el('div', 'archived-row');
        row.appendChild(el('span', 'ar-name', h.icon + ' ' + esc(h.name)));
        const btn = el('button', 'ar-restore', '恢复');
        btn.addEventListener('click', () => { h.archived = false; saveHabits(); renderHabits(); praise('已恢复「' + h.name + '」'); });
        row.appendChild(btn);
        body.appendChild(row);
      });
      card.appendChild(body);
      return card;
    }
    function renderYearView() {
      const wrap = el('div');
      wrap.appendChild(el('div', 'card-title', hY + '年 · 习惯热力图'));
      const list = sortedHabits().concat(HABITS.filter(h => h.archived));
      if (!list.length) { wrap.appendChild(el('div', 'summary-empty', '还没有习惯')); return wrap; }
      list.forEach(h => {
        const card = el('div', 'card heat-card');
        card.appendChild(el('div', 'habit-name', h.icon + ' ' + esc(h.name) + (h.archived ? ' <span class="ar-tag">已归档</span>' : '')));
        const row = el('div', 'heat-row');
        let yearDays = 0;
        for (let mo = 0; mo < 12; mo++) {
          const set = getMonthSet(h, hY, mo), total = daysInMonth(hY, mo);
          const r = total ? set.size / total : 0; yearDays += set.size;
          const cell = el('div', 'heat-cell');
          cell.style.background = heatColor(h.color, r);
          cell.title = (mo + 1) + '月 打卡 ' + set.size + '/' + total + ' 天';
          cell.appendChild(el('span', 'heat-mo', (mo + 1)));
          row.appendChild(cell);
        }
        card.appendChild(row);
        card.appendChild(el('div', 'heat-foot', '全年打卡 ' + yearDays + ' 天'));
        wrap.appendChild(card);
      });
      return wrap;
    }
    function heatColor(base, r) {
      if (r <= 0) return '#F4EFEA';
      const c = hexToRgb(base), mix = ch => Math.round(ch + (255 - ch) * (1 - r));
      return 'rgb(' + mix(c.r) + ',' + mix(c.g) + ',' + mix(c.b) + ')';
    }

    // —— 视图切换 ——
    function setViewUI() {
      document.getElementById('habitViewMonth').classList.toggle('active', viewMode === 'month');
      document.getElementById('habitViewYear').classList.toggle('active', viewMode === 'year');
      document.getElementById('habitDateNav').style.display = viewMode === 'year' ? 'none' : 'flex';
    }

    // —— 成就徽章 ——
    function showBadge(h) {
      const b = document.getElementById('habitBadge');
      document.getElementById('badgeText').innerHTML = h.icon + '<br>' + esc(h.name) + ' 打卡成功！';
      document.getElementById('badgeSub').textContent = '已坚持 ' + currentStreak(h) + ' 天 💪';
      b.hidden = false;
      clearTimeout(b._t);
      // 三道兜底：自动关、点击立刻关、清掉旧的 click 避免重复绑定
      b._t = setTimeout(() => { b.hidden = true; }, 1600);
      if (!b._bound) {
        const close = () => { b.hidden = true; clearTimeout(b._t); };
        b.addEventListener('click', close);
        b._bound = close;
      }
    }

    // —— 更多设置弹窗 ——
    function makeHsBtn(label, fn, danger) {
      const b = el('button', 'hs-btn' + (danger ? ' danger' : '')); b.textContent = label;
      b.addEventListener('click', fn); return b;
    }
    function openHabitSettings(h) {
      const modal = document.getElementById('habitSetBackdrop');
      document.getElementById('hsTitle').textContent = h.icon + ' ' + h.name;
      const box = document.getElementById('hsActions'); box.innerHTML = '';
      if (!h.archived) {
        box.appendChild(makeHsBtn('📦 归档习惯', () => { h.archived = true; saveHabits(); closeHabitSettings(); renderHabits(); praise('已归档「' + h.name + '」'); }));
        box.appendChild(makeHsBtn('🎯 修改打卡目标', () => editGoal(h)));
        box.appendChild(makeHsBtn('🎨 更换主题色', () => editColor(h)));
      } else {
        box.appendChild(makeHsBtn('♻️ 恢复展示', () => { h.archived = false; saveHabits(); closeHabitSettings(); renderHabits(); praise('已恢复「' + h.name + '」'); }));
      }
      box.appendChild(makeHsBtn('🗑 永久删除', () => delHabit(h), true));
      modal.hidden = false;
    }
    function closeHabitSettings() { document.getElementById('habitSetBackdrop').hidden = true; }
    async function editGoal(h) {
      const v = await openDialog({ title: '修改「' + h.name + '」月度目标', value: String(h.goal || 0), placeholder: '目标天数（本月）', okText: '保存' });
      if (v == null) return; const n = parseInt(v, 10); if (!(n > 0)) return;
      h.goal = n; saveHabits(); closeHabitSettings(); renderHabits(); praise('目标已更新');
    }
    function editColor(h) {
      const box = document.getElementById('hsActions'); box.innerHTML = '';
      const pal = el('div', 'color-palette');
      HABIT_PALETTE.forEach(col => {
        const sw = el('button', 'sw'); sw.style.background = col; if (col === h.color) sw.classList.add('sel');
        sw.addEventListener('click', () => { h.color = col; saveHabits(); closeHabitSettings(); renderHabits(); praise('主题色已更新'); });
        pal.appendChild(sw);
      });
      box.appendChild(pal);
      box.appendChild(makeHsBtn('← 返回', () => openHabitSettings(h)));
    }
    async function delHabit(h) {
      const ok = await uiConfirm('永久删除「' + h.icon + h.name + '」？历史打卡记录将一并清除且不可恢复。', true);
      if (!ok) return;
      HABITS = HABITS.filter(x => x !== h); saveHabits(); closeHabitSettings(); renderHabits(); praise('已删除');
    }
    document.getElementById('hsClose').addEventListener('click', closeHabitSettings);
    document.getElementById('habitSetBackdrop').addEventListener('click', e => { if (e.target === document.getElementById('habitSetBackdrop')) closeHabitSettings(); });

    // —— 新建习惯 ——
    let addHabitState = { icon: '💧', color: '#9C7BD9', reminder: false, time: '21:00' };
    function openAddHabit() {
      const modal = document.getElementById('addHabitBackdrop');
      addHabitState = { icon: ICON_POOL[iconPoolIdx++ % ICON_POOL.length], color: HABIT_PALETTE[0], reminder: false, time: '21:00' };
      document.getElementById('ahName').value = '';
      document.getElementById('ahRemind').checked = false;
      document.getElementById('ahTime').value = '21:00';
      renderAhIconGrid(); renderAhPalette();
      modal.hidden = false;
      setTimeout(() => document.getElementById('ahName').focus(), 30);
    }
    function renderAhIconGrid() {
      const g = document.getElementById('ahIconGrid'); g.innerHTML = '';
      ICON_POOL.forEach(em => {
        const b = el('button', 'ic' + (em === addHabitState.icon ? ' sel' : '')); b.textContent = em;
        b.addEventListener('click', () => { addHabitState.icon = em; renderAhIconGrid(); });
        g.appendChild(b);
      });
    }
    function renderAhPalette() {
      const g = document.getElementById('ahPalette'); g.innerHTML = '';
      HABIT_PALETTE.forEach(col => {
        const b = el('button', 'sw' + (col === addHabitState.color ? ' sel' : '')); b.style.background = col;
        b.addEventListener('click', () => { addHabitState.color = col; renderAhPalette(); });
        g.appendChild(b);
      });
    }
    document.getElementById('ahIconCustom').addEventListener('input', e => {
      const v = e.target.value.trim(); if (v) { addHabitState.icon = Array.from(v).slice(-2).join(''); renderAhIconGrid(); }
    });
    document.getElementById('ahRemind').addEventListener('change', e => { addHabitState.reminder = e.target.checked; });
    document.getElementById('ahTime').addEventListener('input', e => { addHabitState.time = e.target.value; });
    function saveNewHabit() {
      const name = document.getElementById('ahName').value.trim();
      if (!name) { document.getElementById('ahName').focus(); return; }
      const maxOrder = HABITS.reduce((m, h) => Math.max(m, h.order || 0), -1);
      HABITS.push({ id: uid(), name, icon: addHabitState.icon, color: addHabitState.color, goal: daysInMonth(hY, hM), reminder: addHabitState.reminder, reminderTime: addHabitState.time, order: maxOrder + 1, archived: false, months: {} });
      saveHabits(); closeAddHabit(); renderHabits(); praise('新习惯已添加 🎉');
    }
    function closeAddHabit() { document.getElementById('addHabitBackdrop').hidden = true; }
    document.getElementById('ahOk').addEventListener('click', saveNewHabit);
    document.getElementById('ahCancel').addEventListener('click', closeAddHabit);
    document.getElementById('addHabitBackdrop').addEventListener('click', e => { if (e.target === document.getElementById('addHabitBackdrop')) closeAddHabit(); });
    document.getElementById('addHabitBtn').addEventListener('click', openAddHabit);

    // —— 拖动排序（长按 / 指针拖动，桌面与触屏通用）——
    function initDrag() {
      [...habitList.querySelectorAll('.habit-card')].forEach(card => {
        let timer = null, sx = 0, sy = 0, active = false, placeholder = null;
        const down = e => {
          if (e.target.closest('.habit-more,.cal-cell,.fold-btn')) return;
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          sx = e.clientX; sy = e.clientY;
          timer = setTimeout(() => { active = true; card.classList.add('dragging'); placeholder = el('div', 'drag-placeholder'); card.parentNode.insertBefore(placeholder, card); }, 420);
        };
        const move = e => {
          if (timer && (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8)) { clearTimeout(timer); timer = null; }
          if (!active) return;
          card.style.transform = 'translateY(' + (e.clientY - sy) + 'px)';
          const y = e.clientY;
          const sibs = [...habitList.querySelectorAll('.habit-card:not(.dragging)')];
          let placed = false;
          for (const s of sibs) { const b = s.getBoundingClientRect(); if (y < b.top + b.height / 2) { habitList.insertBefore(placeholder, s); placed = true; break; } }
          if (!placed) habitList.appendChild(placeholder);
        };
        const up = () => {
          if (timer) { clearTimeout(timer); timer = null; }
          if (!active) return; active = false; card.classList.remove('dragging'); card.style.transform = '';
          if (placeholder) { habitList.insertBefore(card, placeholder); placeholder.remove(); placeholder = null; }
          commitOrder();
        };
        card.addEventListener('pointerdown', down);
        card.addEventListener('pointermove', move);
        card.addEventListener('pointerup', up);
        card.addEventListener('pointercancel', up);
      });
    }
    function commitOrder() {
      [...habitList.querySelectorAll('.habit-card')].forEach((c, i) => {
        const h = HABITS.find(x => x.id === c.dataset.id); if (h) h.order = i;
      });
      saveHabits();
    }

    // —— 月份 / 视图切换 ——
    function stepHabit(delta) {
      let m = hM + delta, y = hY;
      while (m < 0) { m += 12; y--; }
      while (m > 11) { m -= 12; y++; }
      hM = m; hY = y; renderHabits();
    }
    document.getElementById('habitPrev').addEventListener('click', () => stepHabit(-1));
    document.getElementById('habitNext').addEventListener('click', () => stepHabit(1));
    document.getElementById('habitMonthPill').addEventListener('click', () => {
      openCalPicker('month', document.getElementById('habitMonthPill'), hY, hM, null, (y, m) => { hY = y; hM = m; renderHabits(); });
    });
    document.getElementById('habitViewMonth').addEventListener('click', () => { viewMode = 'month'; renderHabits(); });
    document.getElementById('habitViewYear').addEventListener('click', () => { viewMode = 'year'; renderHabits(); });

    // —— 导出备份（下载 + 复制兜底）——
    document.getElementById('habitExportBtn').addEventListener('click', () => { openExport(buildHabitExportText(), '习惯打卡备份_' + hY + '.txt'); });
    function buildHabitExportText() {
      const lines = ['习惯打卡记录备份', '导出时间：' + new Date().toLocaleString('zh-CN'), '=============================='];
      HABITS.forEach(h => {
        lines.push('');
        lines.push(h.icon + ' ' + h.name + (h.archived ? '（已归档）' : ''));
        lines.push('主题色：' + h.color + '　目标：' + (h.goal || '-') + ' 天/月　提醒：' + (h.reminder ? ('开 ' + h.reminderTime) : '关'));
        Object.keys(h.months).sort().forEach(k => {
          const days = (h.months[k] || []).slice().sort((a, b) => a - b);
          lines.push('  ' + k + '：打卡 ' + days.length + ' 天 → ' + days.map(d => d + '日').join('、'));
        });
      });
      return lines.join('\n');
    }

    // —— 通用导出弹窗（下载 + 复制兜底）——
    function openExport(text, filename) {
      window._expText = text; window._expFile = filename;
      document.getElementById('genExpBackdrop').hidden = false;
    }
    document.getElementById('genExpMonth').addEventListener('click', () => {
      const text = window._expText, filename = window._expFile;
      try {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
        document.getElementById('genExpBackdrop').hidden = true;
      } catch (e) { showExpText(text); }
    });
    document.getElementById('genExpCancel').addEventListener('click', () => document.getElementById('genExpBackdrop').hidden = true);
    document.getElementById('genExpTextClose').addEventListener('click', () => document.getElementById('genExpTextBackdrop').hidden = true);
    function showExpText(text) {
      document.getElementById('genExpText').value = text;
      document.getElementById('genExpBackdrop').hidden = true;
      document.getElementById('genExpTextBackdrop').hidden = false;
    }
    document.getElementById('genExpCopy').addEventListener('click', async () => {
      const text = document.getElementById('genExpText').value; let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { try { document.getElementById('genExpText').select(); document.execCommand('copy'); ok = true; } catch (_) {} }
      if (ok) praise('已复制到剪贴板'); else document.getElementById('genExpText').select();
    });

    loadHabits();
    renderHabits();
    // 暴露「今日习惯」统计给首页联动（用每日计划的「今日」日期口径）
    HOME.todayHabits = function (y, m, d) {
      const active = sortedHabits();
      const done = active.filter(h => isCheckedOn(h, y, m, d)).length;
      return { done: done, total: active.length };
    };
  }

  // ===== 记账本（分类管理 / 双栏交易 / 圆环占比 / 周期趋势） =====
  const ledgerScreen = document.getElementById('screen-ledger');
  if (ledgerScreen) {
    const _lNow = new Date();
    let lY = _lNow.getFullYear(); let lM = _lNow.getMonth(); let lD = _lNow.getDate();  // 当前查看 年 / 月(0-indexed) / 日
    const money = n => '¥' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
    const hexA = (hex, a) => { const h = hex.replace('#', ''); const r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16); return `rgba(${r},${g},${b},${a})`; };

    // 暴露「当日支出」给首页联动（按首页当前日期口径匹配交易日的 d 字段）
    HOME.todayExpense = function () {
      if (!LEDGER) return 0;
      const td = (HOME.getToday && HOME.getToday()) || { y: 2026, m: 6, d: 30 };
      const d = LEDGER[td.y + '-' + (td.m + 1)];
      if (!d) return 0;
      let e = 0;
      (d.txns || []).forEach(t => { if (t.t === 'out' && t.d === td.d) e += t.a; });
      return e;
    };

    // —— 分类定义（可改名 / 删除 / 自定义新增；无兜底“其他”） ——
    const PALETTE = ['#FF6B9D', '#FFB14E', '#74D68A', '#FFD45E', '#9C7BD9', '#5BC8E0', '#FF8A8A', '#F49AC2', '#B5D56A', '#7E9BE8', '#5FC98A', '#8FD3B0', '#FF9E7A', '#6FB1E0', '#C9A0E0'];
    const ICON_POOL = ['🍜', '🚌', '🛍️', '🎮', '🏠', '📚', '💊', '🎁', '🐾', '📈', '💰', '💼', '🧧', '📊', '🧾', '☕', '✈️', '🍰', '👗', '💡', '🏥', '🎓', '📦', '🍱', '🌸'];
    let iconPoolIdx = 0;
    let EXPENSE_CATS = [
      { name: '餐饮', color: '#FF6B9D', icon: '🍜' },
      { name: '交通', color: '#FFB14E', icon: '🚌' },
      { name: '购物', color: '#74D68A', icon: '🛍️' },
      { name: '娱乐', color: '#FFD45E', icon: '🎮' },
      { name: '住房', color: '#9C7BD9', icon: '🏠' },
      { name: '学习', color: '#5BC8E0', icon: '📚' },
      { name: '医疗', color: '#FF8A8A', icon: '💊' },
      { name: '人情', color: '#F49AC2', icon: '🎁' },
      { name: '宠物', color: '#B5D56A', icon: '🐾' },
      { name: '理财', color: '#7E9BE8', icon: '📈' }
    ];
    let INCOME_CATS = [
      { name: '工资', color: '#5FC98A', icon: '💰' },
      { name: '兼职', color: '#8FD3B0', icon: '💼' },
      { name: '红包', color: '#FF9E7A', icon: '🧧' },
      { name: '理财收益', color: '#6FB1E0', icon: '📊' },
      { name: '报销', color: '#C9A0E0', icon: '🧾' }
    ];
    // 分类持久化（修复改/增/删分类刷新即丢失）
    const CAT_STORE_KEY = 'ting_ledger_cats_v1';
    function saveLedgerCats() { try { localStorage.setItem(CAT_STORE_KEY, JSON.stringify({ in: INCOME_CATS, out: EXPENSE_CATS })); } catch (e) {} }
    try {
      const raw = localStorage.getItem(CAT_STORE_KEY);
      if (raw) { const p = JSON.parse(raw); if (p && Array.isArray(p.out)) EXPENSE_CATS = p.out; if (p && Array.isArray(p.in)) INCOME_CATS = p.in; }
    } catch (e) {}
    const catList = type => type === 'in' ? INCOME_CATS : EXPENSE_CATS;
    function catByName(name) {
      let c = EXPENSE_CATS.find(x => x.name === name);
      if (c) return Object.assign({ type: 'out' }, c);
      c = INCOME_CATS.find(x => x.name === name);
      if (c) return Object.assign({ type: 'in' }, c);
      return { name: name, color: '#B3A89C', icon: '•', type: 'out' };
    }
    function usageCount(name) {
      let n = 0;
      Object.values(LEDGER).forEach(d => (d.txns || []).forEach(t => { if (t.c === name) n++; }));
      return n;
    }

    // —— 账本数据（按 年-N 存储；由交易实时汇总） ——
    LEDGER = {
      '2026-1': { txns: [
        { n: '工资到账', c: '工资', t: 'in', a: 5000, note: '', tags: ['工资'] },
        { n: '便利店早餐', c: '餐饮', t: 'out', a: 18, note: '', tags: [] },
        { n: '电影票', c: '娱乐', t: 'out', a: 80, note: '和同事', tags: ['娱乐'] },
        { n: '地铁通勤', c: '交通', t: 'out', a: 30, note: '', tags: ['通勤'] },
        { n: '买书', c: '学习', t: 'out', a: 60, note: '', tags: ['学习'] }
      ] },
      '2026-2': { txns: [
        { n: '工资到账', c: '工资', t: 'in', a: 4800, note: '', tags: ['工资'] },
        { n: '超市采购', c: '购物', t: 'out', a: 230, note: '周末囤货', tags: [] },
        { n: '打车', c: '交通', t: 'out', a: 32, note: '', tags: ['通勤'] },
        { n: '门诊', c: '医疗', t: 'out', a: 120, note: '感冒看诊', tags: ['医疗'] }
      ] },
      '2026-3': { txns: [
        { n: '工资到账', c: '工资', t: 'in', a: 6100, note: '', tags: ['工资'] },
        { n: '朋友聚餐', c: '餐饮', t: 'out', a: 260, note: '海底捞', tags: ['聚餐'] },
        { n: '健身月卡', c: '娱乐', t: 'out', a: 199, note: '', tags: [] },
        { n: '房租', c: '住房', t: 'out', a: 1500, note: '季度付的首月', tags: ['房租'] }
      ] },
      '2026-4': { txns: [
        { n: '工资到账', c: '工资', t: 'in', a: 5500, note: '', tags: ['工资'] },
        { n: '外卖', c: '餐饮', t: 'out', a: 45, note: '工作日午餐', tags: ['工作日午餐'] },
        { n: '买衣服', c: '购物', t: 'out', a: 128, note: '', tags: [] },
        { n: '猫粮', c: '宠物', t: 'out', a: 90, note: '橘猫专属', tags: ['猫猫'] }
      ] },
      '2026-5': { txns: [
        { n: '工资到账', c: '工资', t: 'in', a: 5900, note: '', tags: ['工资'] },
        { n: '咖啡', c: '餐饮', t: 'out', a: 36, note: '', tags: [] },
        { n: '旅行支出', c: '娱乐', t: 'out', a: 680, note: '周边游', tags: ['旅行'] },
        { n: '课程报名', c: '学习', t: 'out', a: 299, note: '线上课', tags: ['学习'] }
      ] },
      '2026-6': { txns: [
        { n: '工资到账', c: '工资', t: 'in', a: 4700, note: '', tags: ['工资'] },
        { n: '午饭', c: '餐饮', t: 'out', a: 52, note: '', tags: [] },
        { n: '地铁', c: '交通', t: 'out', a: 6, note: '', tags: ['通勤'] },
        { n: '人情红包', c: '人情', t: 'out', a: 200, note: '朋友婚礼', tags: ['红包'] }
      ] },
      '2026-7': { txns: [
        { n: '午餐·海底捞', c: '餐饮', t: 'out', a: 128, d: 30, note: '和闺蜜', tags: ['聚餐', '工作日午餐'] },
        { n: '地铁通勤', c: '交通', t: 'out', a: 6, d: 30, note: '往返', tags: ['通勤'] },
        { n: '工资到账', c: '工资', t: 'in', a: 8000, d: 1, note: '含季度奖金', tags: ['工资'] }
      ] }
    };

    // —— 账本持久化（修复刷新/换设备即丢失） ——
    const LEDGER_KEY = 'ting_ledger_v1';
    function saveLedger() { try { localStorage.setItem(LEDGER_KEY, JSON.stringify(LEDGER)); } catch (e) {} }
    // 启动时：若已有存档则覆盖种子（首次运行保留种子数据）
    try {
      const raw = localStorage.getItem(LEDGER_KEY);
      if (raw) { const p = JSON.parse(raw); if (p && typeof p === 'object') LEDGER = p; }
    } catch (e) {}

    // —— DOM ——
    const ovIncome = document.getElementById('ovIncome');
    const ovExpense = document.getElementById('ovExpense');
    const ovBalance = document.getElementById('ovBalance');
    const ledgerMonthPill = document.getElementById('ledgerMonthPill');
    const ledgerPrev = document.getElementById('ledgerPrev');
    const ledgerNext = document.getElementById('ledgerNext');
    const ledgerDayPill = document.getElementById('ledgerDayPill');
    const ledgerDayPrev = document.getElementById('ledgerDayPrev');
    const ledgerDayNext = document.getElementById('ledgerDayNext');
    const txnIncome = document.getElementById('txnIncome');
    const txnExpense = document.getElementById('txnExpense');
    const txnColIn = document.getElementById('txnColIn');
    const txnColOut = document.getElementById('txnColOut');
    const donutEl = document.getElementById('donut');
    const donutLegend = document.getElementById('donutLegend');
    const trendEl = document.getElementById('trend');
    const trendSummary = document.getElementById('trendSummary');
    const chartTip = document.getElementById('chartTip');

    function updateLedgerPill() { ledgerMonthPill.textContent = lY + '年' + (lM + 1) + '月'; }
    function stepLedger(delta) {
      let m = lM + delta, y = lY;
      while (m < 0) { m += 12; y--; }
      while (m > 11) { m -= 12; y++; }
      lM = m; lY = y; updateLedgerPill(); renderLedger();
    }
    // —— 日级导航：今日交易可按天切换（补记过往账单） ——
    function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
    function updateLedgerDayPill() {
      const now = new Date();
      const isToday = (lY === now.getFullYear() && lM === now.getMonth() && lD === now.getDate());
      if (isToday) { ledgerDayPill.textContent = '今天'; return; }
      const wd = ['日', '一', '二', '三', '四', '五', '六'][new Date(lY, lM, lD).getDay()];
      ledgerDayPill.textContent = (lM + 1) + '月' + lD + '日 周' + wd;
    }
    function stepLedgerDay(delta) {
      const nd = new Date(lY, lM, lD + delta);
      lY = nd.getFullYear(); lM = nd.getMonth(); lD = nd.getDate();
      updateLedgerPill(); updateLedgerDayPill(); renderLedger();
    }

    // —— 悬浮提示 ——
    function showChartTip(e, html) {
      chartTip.innerHTML = html; chartTip.hidden = false;
      const x = Math.min(e.clientX + 14, window.innerWidth - 170);
      const y = e.clientY + 14;
      chartTip.style.left = x + 'px'; chartTip.style.top = y + 'px';
    }
    function hideChartTip() { chartTip.hidden = true; }

    // —— 交易条目（含备注 / 标签 / emoji 图标） ——
    function txnMini(t, idx) {
      const in_ = t.t === 'in';
      const ci = catByName(t.c);
      const sign = in_ ? '+' : '-';
      return '<div class="txn-item" data-idx="' + idx + '">' +
        '<div class="txn-ico" style="background:' + hexA(ci.color, 0.14) + '"><span class="txn-emoji">' + ci.icon + '</span></div>' +
        '<div class="txn-info"><div class="tn-name">' + esc(t.n) + '</div><div class="tn-cat">' + esc(t.c) + '</div></div>' +
        '<div class="tn-amt" style="color:' + (in_ ? '#4FB37E' : ci.color) + '">' + sign + money(t.a) + '</div>' +
        '<button class="txn-note-btn' + (t.note ? ' has-note' : '') + '" data-act="note" title="备注" type="button">💬</button>' +
        '<button class="txn-del" data-idx="' + idx + '" title="删除">×</button>' +
        '<div class="txn-note-box" hidden>' +
          '<textarea class="txn-note-ta" rows="2" placeholder="点这里写点备注，比如午餐哪家店、地铁往返…"></textarea>' +
        '</div>' +
        '</div>';
    }
    function renderTxns(txns) {
      const inc = txns.filter(t => t.t === 'in'), out = txns.filter(t => t.t === 'out');
      txnIncome.innerHTML = inc.length ? inc.map(t => txnMini(t, txns.indexOf(t))).join('') : '<div class="txn-empty">当天暂无收入记录</div>';
      txnExpense.innerHTML = out.length ? out.map(t => txnMini(t, txns.indexOf(t))).join('') : '<div class="txn-empty">当天暂无支出记录</div>';
    }

    // —— 备注：点击展开/收起内联编辑 ——
    function toggleTxnNote(btn) {
      const item = btn.closest('.txn-item'); if (!item) return;
      const idx = +item.dataset.idx;
      const key = lY + '-' + (lM + 1);
      const d = LEDGER[key]; if (!d) return;
      const t = d.txns[idx]; if (!t) return;
      const box = item.querySelector('.txn-note-box');
      const ta = item.querySelector('.txn-note-ta');
      if (box.hidden) {
        box.hidden = false;
        btn.classList.add('active');
        ta.value = t.note || '';
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
        ta.onblur = () => {
          if (!box.hidden) { t.note = ta.value.trim(); btn.classList.toggle('has-note', !!t.note); }
        };
      } else {
        t.note = ta.value.trim();
        box.hidden = true;
        btn.classList.remove('active');
        btn.classList.toggle('has-note', !!t.note);
        ta.onblur = null;
      }
    }

    // —— 长按 / 右键 快捷操作 ——
    let longPressTimer = null;
    function bindTxnCol(col) {
      col.addEventListener('pointerdown', e => {
        if (e.target.closest('.txn-note-btn')) return; // 备注按钮不参与长按
        const item = e.target.closest('.txn-item'); if (!item) return;
        const idx = +item.dataset.idx;
        const key = lY + '-' + (lM + 1);
        const d = LEDGER[key]; if (!d) return;
        const t = d.txns[idx]; if (!t) return;
        longPressTimer = setTimeout(() => { showTxnSheet(t, key); }, 520);
      });
      const cancel = () => { if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; } };
      col.addEventListener('pointerup', cancel);
      col.addEventListener('pointerleave', cancel);
      col.addEventListener('pointercancel', cancel);
      col.addEventListener('contextmenu', e => {
        const item = e.target.closest('.txn-item'); if (!item) return;
        e.preventDefault();
        const idx = +item.dataset.idx;
        const key = lY + '-' + (lM + 1);
        const d = LEDGER[key]; const t = d && d.txns[idx];
        if (t) showTxnSheet(t, key);
      });
      col.addEventListener('click', async e => {
        const noteBtn = e.target.closest('.txn-note-btn');
        if (noteBtn) { e.stopPropagation(); toggleTxnNote(noteBtn); return; }
        const del = e.target.closest('.txn-del'); if (!del) return;
        const idx = +del.dataset.idx;
        const key = lY + '-' + (lM + 1);
        const d = LEDGER[key]; if (!d) return;
        const t = d.txns[idx]; if (!t) return;
        const ok = await uiConfirm('删除「' + t.n + '」这笔交易？', true);
        if (!ok) return;
        d.txns.splice(idx, 1); saveLedger(); renderLedger();
      });
    }

    // —— 圆环占比（自动 %，无消费隐藏，悬停提示） ——
    let donutHover = {};
    function renderDonut() {
      const key = lY + '-' + (lM + 1);
      const d = LEDGER[key] || { txns: [] };
      const byCat = {}; let exp = 0;
      (d.txns || []).forEach(t => { if (t.t === 'out') { byCat[t.c] = (byCat[t.c] || 0) + t.a; exp += t.a; } });
      const entries = Object.entries(byCat).filter(([n, v]) => v > 0).sort((a, b) => b[1] - a[1]);
      donutHover = {};
      if (!entries.length || exp <= 0) {
        donutEl.innerHTML = '<div class="donut-empty">本月暂无支出记录</div>';
        donutLegend.innerHTML = '';
        return;
      }
      let pcts = entries.map(([n, v]) => v / exp * 100);
      const rounded = pcts.map(p => Math.round(p * 10) / 10);
      let diff = Math.round((100 - rounded.reduce((s, x) => s + x, 0)) * 10) / 10;
      let li = 0; for (let i = 1; i < rounded.length; i++) if (rounded[i] > rounded[li]) li = i;
      rounded[li] = Math.round((rounded[li] + diff) * 10) / 10;
      pcts = rounded;
      const R = 50, SW = 16, cx = 65, cy = 65, C = 2 * Math.PI * R;
      let acc = 0; let circles = '';
      entries.forEach(([n, v], i) => {
        const len = v / exp * C;
        const col = catByName(n).color;
        circles += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="none" stroke="' + col + '" stroke-width="' + SW + '" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-acc).toFixed(2) + '" data-cat="' + esc(n) + '" style="cursor:pointer" onmouseenter="this.setAttribute(\'stroke-width\',\'20\')" onmouseleave="this.setAttribute(\'stroke-width\',\'' + SW + '\')"/>';
        acc += len;
        donutHover[n] = { icon: catByName(n).icon, amt: v, pct: pcts[i] };
      });
      donutEl.innerHTML = '<svg width="130" height="130" viewBox="0 0 ' + (cx * 2) + ' ' + (cy * 2) + '">' + circles + '</svg><div class="donut-center"><div class="donut-total">' + money(exp) + '</div><div class="donut-cap">本月支出</div></div>';
      donutLegend.innerHTML = entries.map(([n, v], i) => {
        const ci = catByName(n);
        return '<div class="legend-row"><span class="legend-ico">' + ci.icon + '</span><span class="legend-dot" style="background:' + ci.color + '"></span><span class="legend-name">' + esc(n) + '</span><span class="legend-amt">' + money(v) + '</span><span class="legend-pct">' + pcts[i] + '%</span></div>';
      }).join('');
    }
    donutEl.addEventListener('mousemove', e => {
      const seg = e.target.closest('[data-cat]'); if (!seg) return;
      const info = donutHover[seg.dataset.cat]; if (!info) return;
      showChartTip(e, info.icon + ' <b>' + esc(seg.dataset.cat) + '</b><br>¥' + info.amt.toLocaleString('en-US') + ' · ' + info.pct + '%');
    });
    donutEl.addEventListener('mouseleave', hideChartTip);

    // —— 趋势图（网格 / Y轴刻度 / 圆润曲线 / 悬停浮窗 / 周期切换） ——
    let trendPeriod = 'month';
    let trendTipData = [];
    function monthTotals() {
      const mt = {};
      Object.keys(LEDGER).forEach(k => {
        const d = LEDGER[k]; let inc = 0, exp = 0;
        (d.txns || []).forEach(t => { if (t.t === 'in') inc += t.a; else exp += t.a; });
        mt[k] = { inc, exp, balance: inc - exp };
      });
      return mt;
    }
    function buildSeries(period) {
      const mt = monthTotals();
      const keys = Object.keys(LEDGER).sort();
      if (period === 'month') {
        return keys.map(k => { const m = +k.split('-')[1]; return { label: m + '月', inc: mt[k].inc, exp: mt[k].exp, balance: mt[k].balance }; });
      }
      if (period === 'quarter') {
        const map = {};
        keys.forEach(k => {
          const [y, m] = k.split('-').map(Number);
          const q = Math.floor((m - 1) / 3) + 1;
          const key = y + 'Q' + q;
          if (!map[key]) map[key] = { label: 'Q' + q, inc: 0, exp: 0, year: y };
          map[key].inc += mt[k].inc; map[key].exp += mt[k].exp;
        });
        return Object.keys(map).sort().map(k => { const o = map[k]; o.balance = o.inc - o.exp; return o; });
      }
      const map = {};
      keys.forEach(k => {
        const y = +k.split('-')[0];
        if (!map[y]) map[y] = { label: y + '年', inc: 0, exp: 0 };
        map[y].inc += mt[k].inc; map[y].exp += mt[k].exp;
      });
      return Object.keys(map).sort().map(y => { const o = map[y]; o.balance = o.inc - o.exp; return o; });
    }
    function niceNum(v) {
      if (v <= 0) return 100;
      const e = Math.floor(Math.log10(v));
      const f = Math.pow(10, e);
      const n = v / f;
      let nf; if (n <= 1) nf = 1; else if (n <= 2) nf = 2; else if (n <= 2.5) nf = 2.5; else if (n <= 5) nf = 5; else nf = 10;
      return nf * f;
    }
    function fmtShort(v) {
      if (v >= 10000) return (v / 10000).toFixed(v % 10000 ? 1 : 0) + '万';
      if (v >= 1000) return (v / 1000).toFixed(v % 1000 ? 1 : 0) + '千';
      return '' + Math.round(v);
    }
    function smoothPath(pts) {
      if (pts.length < 2) return pts.length ? 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1) : '';
      let d = 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
        const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
        const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
        d += ' C ' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ', ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ', ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
      }
      return d;
    }
    function renderTrend() {
      const data = buildSeries(trendPeriod);
      const W = 320, H = 188, padL = 38, padR = 14, padT = 18, padB = 36;
      const maxV = Math.max(1, ...data.map(d => Math.max(d.inc, d.exp)));
      const niceMax = niceNum(maxV);
      const X = i => data.length < 2 ? (padL + (W - padL - padR) / 2) : padL + i * ((W - padL - padR) / (data.length - 1));
      const Y = v => padT + (1 - v / niceMax) * (H - padT - padB);
      let grid = '', ylab = '';
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        const val = niceMax * s / steps;
        const yy = Y(val);
        grid += '<line x1="' + padL + '" y1="' + yy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yy.toFixed(1) + '" stroke="#F0EAEA" stroke-width="1"/>';
        ylab += '<text x="' + (padL - 6) + '" y="' + (yy + 3).toFixed(1) + '" font-size="9" fill="#B3A89C" text-anchor="end" font-family="Noto Sans SC">' + fmtShort(val) + '</text>';
      }
      const xlab = data.map((d, i) => '<text x="' + X(i).toFixed(1) + '" y="' + (H - 9) + '" font-size="9" fill="#B3A89C" text-anchor="middle" font-family="Noto Sans SC">' + d.label + '</text>').join('');
      const incPts = data.map((d, i) => ({ x: X(i), y: Y(d.inc) }));
      const expPts = data.map((d, i) => ({ x: X(i), y: Y(d.exp) }));
      const incPath = smoothPath(incPts), expPath = smoothPath(expPts);
      const dots = (pts, col) => pts.map(p => '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="4" fill="#fff" stroke="' + col + '" stroke-width="2.5"/>').join('');
      const hits = pts => pts.map((p, i) => '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="14" fill="transparent" data-i="' + i + '" style="cursor:pointer"/>').join('');
      // 金额直接显示在图中：收入标在点的上方，支出标在点的下方
      const valLab = (p, v, col, dy) => '<text x="' + p.x.toFixed(1) + '" y="' + (p.y + dy).toFixed(1) + '" font-size="8.5" fill="' + col + '" text-anchor="middle" font-family="Noto Sans SC">' + fmtShort(v) + '</text>';
      const incLabs = data.map((d, i) => valLab(incPts[i], d.inc, '#3FAE7C', -8)).join('');
      const expLabs = data.map((d, i) => valLab(expPts[i], d.exp, '#FF7A93', 14)).join('');
      trendEl.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%">' +
        '<g>' + grid + ylab + '</g>' +
        '<path d="' + incPath + '" fill="none" stroke="#79D0A6" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>' +
        '<path d="' + expPath + '" fill="none" stroke="#FF8FA3" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>' +
        dots(incPts, '#79D0A6') + dots(expPts, '#FF8FA3') +
        incLabs + expLabs +
        xlab +
        hits(incPts) + hits(expPts) +
        '</svg>';
      trendTipData = data;
      renderSummary(data);
    }
    trendEl.addEventListener('mousemove', e => {
      const h = e.target.closest('.hit'); if (!h) return;
      const d = trendTipData[+h.dataset.i]; if (!d) return;
      showChartTip(e, '<b>' + d.label + '</b><br>收入 ' + money(d.inc) + '<br>支出 ' + money(d.exp) + '<br>结余 ' + money(d.balance));
    });
    trendEl.addEventListener('mouseleave', hideChartTip);
    function renderSummary(data) {
      if (!data.length) { trendSummary.innerHTML = ''; return; }
      const last = data[data.length - 1];
      if (data.length < 2) { trendSummary.innerHTML = last.label + ' · 收入 ' + money(last.inc) + ' / 支出 ' + money(last.exp) + ' / 结余 ' + money(last.balance); return; }
      const prev = data[data.length - 2];
      const di = prev.inc ? (last.inc - prev.inc) / prev.inc * 100 : (last.inc > 0 ? 100 : 0);
      const de = prev.exp ? (last.exp - prev.exp) / prev.exp * 100 : (last.exp > 0 ? 100 : 0);
      const fmtP = p => (p > 0 ? '+' : '') + p.toFixed(1) + '%';
      trendSummary.innerHTML = last.label + '收入环比 <b style="color:#4FB37E">' + fmtP(di) + '</b>，支出环比 <b style="color:#FF8FA3">' + fmtP(de) + '</b>';
    }

    // —— 总渲染 ——
    function renderLedger() {
      const key = lY + '-' + (lM + 1);
      if (!LEDGER[key]) { LEDGER[key] = { txns: [] }; saveLedger(); }
      const d = LEDGER[key];
      let inc = 0, exp = 0;
      (d.txns || []).forEach(t => { if (t.t === 'in') inc += t.a; else exp += t.a; });
      ovIncome.textContent = money(inc);
      ovExpense.textContent = money(exp);
      ovBalance.textContent = money(inc - exp);
      updateLedgerDayPill();
      renderTxns((d.txns || []).filter(t => t.d === lD));
      renderDonut();
      renderHomeSummary();
    }

    // —— 添加 / 修改交易弹窗 ——
    const txnBackdrop = document.getElementById('txnBackdrop');
    const txnTitle = document.getElementById('txnTitle');
    const txnName = document.getElementById('txnName');
    const txnCat = document.getElementById('txnCat');
    const txnAmt = document.getElementById('txnAmt');
    const txnNote = document.getElementById('txnNote');
    const txnOkBtn = document.getElementById('txnOk');
    const txnCancelBtn = document.getElementById('txnCancel');
    let txnType = 'out';
    let editingTxn = null;
    function fillTxnCats() {
      const list = catList(txnType);
      const sorted = list.slice().sort((a, b) => usageCount(b.name) - usageCount(a.name));
      txnCat.innerHTML = sorted.map(c => '<option value="' + esc(c.name) + '">' + esc(c.name) + '</option>').join('');
    }
    function openTxnDialog(txn) {
      editingTxn = txn || null;
      txnType = txn ? txn.t : 'out';
      txnBackdrop.querySelectorAll('#txnTypeSeg .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.type === txnType));
      fillTxnCats();
      txnName.value = txn ? txn.n : '';
      txnCat.value = txn ? txn.c : (txnCat.options[0] ? txnCat.options[0].value : '');
      txnAmt.value = txn ? txn.a : '';
      txnNote.value = txn ? (txn.note || '') : '';
      txnTitle.textContent = txn ? '修改交易' : '添加交易';
      txnOkBtn.textContent = txn ? '保存' : '添加';
      txnBackdrop.hidden = false;
      setTimeout(() => txnName.focus(), 30);
    }
    function closeTxnDialog() { txnBackdrop.hidden = true; }
    txnBackdrop.querySelectorAll('#txnTypeSeg .seg-btn').forEach(b => b.addEventListener('click', () => {
      txnBackdrop.querySelectorAll('#txnTypeSeg .seg-btn').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      txnType = b.dataset.type;
      fillTxnCats();
    }));
    txnCancelBtn.addEventListener('click', closeTxnDialog);
    txnBackdrop.addEventListener('click', e => { if (e.target === txnBackdrop) closeTxnDialog(); });
    txnOkBtn.addEventListener('click', () => {
      const n = txnName.value.trim();
      const a = parseFloat(txnAmt.value);
      if (!n) { txnName.focus(); return; }
      if (!(a > 0)) { txnAmt.focus(); return; }
      const c = txnCat.value;
      const tags = [];
      const key = lY + '-' + (lM + 1);
      if (!LEDGER[key]) LEDGER[key] = { txns: [] };
      if (editingTxn) {
        editingTxn.n = n; editingTxn.c = c; editingTxn.t = txnType;
        editingTxn.a = Math.round(a * 100) / 100; editingTxn.note = txnNote.value.trim(); editingTxn.tags = tags;
      } else {
        LEDGER[key].txns.push({ n: n, c: c, t: txnType, a: Math.round(a * 100) / 100, d: lD, note: txnNote.value.trim(), tags: tags });
      }
      closeTxnDialog();
      saveLedger();
      renderLedger();
    });
    document.getElementById('addTxnBtn').addEventListener('click', () => openTxnDialog(null));

    // ===== 账单导出备份（当月 / 全年，下载 + 复制 双重兜底） =====
    function money2(n) { return '¥' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    function pad2(n) { return String(n).padStart(2, '0'); }
    function monthBlock(y, m, d) {
      const txns = (d && d.txns) || [];
      let inc = 0, exp = 0; const out = [];
      const ins = txns.filter(t => t.t === 'in');
      const outs = txns.filter(t => t.t === 'out');
      out.push('【收入】');
      if (ins.length) ins.forEach(t => { inc += t.a; out.push('  ' + t.n + '    +' + money2(t.a) + '    [' + t.c + ']' + (t.note ? '    备注：' + t.note : '')); });
      else out.push('  （无）');
      out.push('【支出】');
      if (outs.length) outs.forEach(t => { exp += t.a; out.push('  ' + t.n + '    -' + money2(t.a) + '    [' + t.c + ']' + (t.note ? '    备注：' + t.note : '')); });
      else out.push('  （无）');
      out.push('────────────────────────');
      out.push('合计    收入 ' + money2(inc) + ' / 支出 ' + money2(exp) + ' / 结余 ' + money2(inc - exp));
      return out;
    }
    function buildExportText(range) {
      const now = new Date();
      const stamp = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate()) + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes());
      const lines = ['婷 · 账单备份', '导出时间：' + stamp];
      if (range === 'month') {
        const key = lY + '-' + (lM + 1);
        const d = LEDGER[key] || { txns: [] };
        lines.push('范围：' + lY + '年' + (lM + 1) + '月', '');
        lines.push.apply(lines, monthBlock(lY, lM + 1, d));
      } else {
        lines.push('范围：' + lY + '全年', '');
        const keys = Object.keys(LEDGER).filter(k => k.indexOf(lY + '-') === 0).sort();
        if (!keys.length) lines.push('（全年暂无账单记录）');
        else keys.forEach(k => {
          const mm = parseInt(k.split('-')[1], 10);
          lines.push('===== ' + lY + '年' + mm + '月 =====');
          lines.push.apply(lines, monthBlock(lY, mm, LEDGER[k]));
          lines.push('');
        });
      }
      return lines.join('\n');
    }
    function downloadText(filename, text) {
      try {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        return true;
      } catch (e) { return false; }
    }
    const exportBackdrop = document.getElementById('exportBackdrop');
    const exportTextBackdrop = document.getElementById('exportTextBackdrop');
    const exportTextArea = document.getElementById('exportTextArea');
    const exportTextTitle = document.getElementById('exportTextTitle');
    const exportMonthLabel = document.getElementById('exportMonthLabel');
    const exportYearLabel = document.getElementById('exportYearLabel');
    function openExport() {
      exportMonthLabel.textContent = lY + '年' + (lM + 1) + '月';
      exportYearLabel.textContent = lY + '年';
      exportBackdrop.hidden = false;
    }
    function doExport(range) {
      const text = buildExportText(range);
      const fname = (range === 'month' ? ('账单_' + lY + '-' + (lM + 1)) : ('账单_' + lY + '全年')) + '.txt';
      if (downloadText(fname, text)) { exportBackdrop.hidden = true; return; }
      // 兜底：下载被拦截时，展示纯文字版并支持一键复制
      exportTextTitle.textContent = '账单备份文字（' + (range === 'month' ? (lY + '年' + (lM + 1) + '月') : (lY + '全年')) + '）';
      exportTextArea.value = text;
      exportTextBackdrop.hidden = false;
      exportBackdrop.hidden = true;
    }
    document.getElementById('exportBtn').addEventListener('click', openExport);
    document.getElementById('exportMonth').addEventListener('click', () => doExport('month'));
    document.getElementById('exportYear').addEventListener('click', () => doExport('year'));
    document.getElementById('exportCancel').addEventListener('click', () => { exportBackdrop.hidden = true; });
    exportBackdrop.addEventListener('click', e => { if (e.target === exportBackdrop) exportBackdrop.hidden = true; });
    document.getElementById('exportTextClose').addEventListener('click', () => { exportTextBackdrop.hidden = true; });
    exportTextBackdrop.addEventListener('click', e => { if (e.target === exportTextBackdrop) exportTextBackdrop.hidden = true; });
    document.getElementById('exportCopyBtn').addEventListener('click', async () => {
      const text = exportTextArea.value;
      try {
        await navigator.clipboard.writeText(text);
        praise('已复制到剪贴板');
      } catch (e1) {
        exportTextArea.focus(); exportTextArea.select();
        try { document.execCommand('copy'); praise('已复制到剪贴板'); }
        catch (e2) { praise('请手动长按全选文字复制'); }
      }
    });

    // —— 分类管理 ——
    const catBackdrop = document.getElementById('catBackdrop');
    const catExpenseList = document.getElementById('catExpenseList');
    const catIncomeList = document.getElementById('catIncomeList');
    function renderCatMgr() {
      catExpenseList.innerHTML = EXPENSE_CATS.map(c => '<div class="cat-row-mgr"><span class="cm-ico" style="background:' + hexA(c.color, 0.14) + '">' + c.icon + '</span><span class="cm-name" data-type="out" data-name="' + esc(c.name) + '">' + esc(c.name) + '</span><button class="cm-del" data-type="out" data-name="' + esc(c.name) + '" title="删除">×</button></div>').join('');
      catIncomeList.innerHTML = INCOME_CATS.map(c => '<div class="cat-row-mgr"><span class="cm-ico" style="background:' + hexA(c.color, 0.14) + '">' + c.icon + '</span><span class="cm-name" data-type="in" data-name="' + esc(c.name) + '">' + esc(c.name) + '</span><button class="cm-del" data-type="in" data-name="' + esc(c.name) + '" title="删除">×</button></div>').join('');
    }
    function onCatClick(e, type) {
      const del = e.target.closest('.cm-del');
      if (del) { delCat(type, del.dataset.name); return; }
      const nm = e.target.closest('.cm-name');
      if (nm) renameCat(type, nm.dataset.name);
    }
    catExpenseList.addEventListener('click', e => onCatClick(e, 'out'));
    catIncomeList.addEventListener('click', e => onCatClick(e, 'in'));
    async function renameCat(type, name) {
      const nv = await openDialog({ title: '修改分类名称', value: name });
      if (!nv || !nv.trim()) return;
      const nn = nv.trim(); if (nn === name) return;
      const list = catList(type);
      if (list.some(c => c.name === nn)) { praise('已有同名分类'); return; }
      const c = list.find(x => x.name === name); if (c) c.name = nn;
      Object.values(LEDGER).forEach(d => (d.txns || []).forEach(t => { if (t.c === name) t.c = nn; }));
      renderCatMgr(); saveLedger(); saveLedgerCats(); renderLedger();
    }
    async function delCat(type, name) {
      const cnt = usageCount(name);
      let msg = '删除分类「' + name + '」？';
      if (cnt > 0) msg += '\n该分类下有 ' + cnt + ' 笔账单，将一并删除。';
      const ok = await uiConfirm(msg, true);
      if (!ok) return;
      const list = catList(type);
      const i = list.findIndex(x => x.name === name);
      if (i >= 0) list.splice(i, 1);
      if (cnt > 0) Object.keys(LEDGER).forEach(k => { const d = LEDGER[k]; if (d.txns) d.txns = d.txns.filter(t => t.c !== name); });
      renderCatMgr(); saveLedger(); saveLedgerCats(); renderLedger();
    }
    async function addCat(type) {
      const nv = await openDialog({ title: type === 'out' ? '新增支出分类' : '新增收入分类' });
      if (!nv || !nv.trim()) return;
      const nn = nv.trim();
      const list = catList(type);
      if (list.some(c => c.name === nn)) { praise('已有同名分类'); return; }
      const color = PALETTE[list.length % PALETTE.length];
      const icon = ICON_POOL[iconPoolIdx++ % ICON_POOL.length];
      list.push({ name: nn, color: color, icon: icon });
      renderCatMgr(); saveLedgerCats(); renderLedger(); praise('已新增分类「' + nn + '」');
    }
    document.getElementById('catMgrBtn').addEventListener('click', () => { renderCatMgr(); catBackdrop.hidden = false; });
    document.getElementById('catClose').addEventListener('click', () => catBackdrop.hidden = true);
    catBackdrop.addEventListener('click', e => { if (e.target === catBackdrop) catBackdrop.hidden = true; });
    document.getElementById('catAddExpense').addEventListener('click', () => addCat('out'));
    document.getElementById('catAddIncome').addEventListener('click', () => addCat('in'));

    // —— 长按快捷操作面板 ——
    const txnSheetBackdrop = document.getElementById('txnSheetBackdrop');
    const txnSheetTitle = document.getElementById('txnSheetTitle');
    let sheetTxn = null, sheetKey = null;
    function showTxnSheet(t, key) { sheetTxn = t; sheetKey = key; txnSheetTitle.textContent = t.n + ' · ' + money(t.a); txnSheetBackdrop.hidden = false; }
    document.getElementById('sheetCopy').addEventListener('click', () => {
      if (!sheetTxn) return;
      const key = lY + '-' + (lM + 1);
      if (!LEDGER[key]) LEDGER[key] = { txns: [] };
      LEDGER[key].txns.push(Object.assign({}, sheetTxn, { tags: [] }));
      txnSheetBackdrop.hidden = true; saveLedger(); renderLedger(); praise('已复制这笔账单');
    });
    document.getElementById('sheetEdit').addEventListener('click', () => { txnSheetBackdrop.hidden = true; openTxnDialog(sheetTxn); });
    document.getElementById('sheetDel').addEventListener('click', async () => {
      if (!sheetTxn) return;
      const ok = await uiConfirm('删除「' + sheetTxn.n + '」这笔交易？', true);
      if (!ok) return;
      const key = lY + '-' + (lM + 1);
      const d = LEDGER[key];
      if (d) d.txns = d.txns.filter(x => x !== sheetTxn);
      txnSheetBackdrop.hidden = true; saveLedger(); renderLedger();
    });
    document.getElementById('sheetCancel').addEventListener('click', () => txnSheetBackdrop.hidden = true);
    txnSheetBackdrop.addEventListener('click', e => { if (e.target === txnSheetBackdrop) txnSheetBackdrop.hidden = true; });

    // —— 周期切换 ——
    const periodSeg = document.getElementById('periodSeg');
    periodSeg.addEventListener('click', e => {
      const b = e.target.closest('.seg-btn'); if (!b) return;
      periodSeg.querySelectorAll('.seg-btn').forEach(x => x.classList.toggle('active', x === b));
      trendPeriod = b.dataset.period; renderTrend();
    });

    // —— 初始化 ——
    bindTxnCol(txnColIn);
    bindTxnCol(txnColOut);
    renderTrend();
    updateLedgerPill();
    updateLedgerDayPill();
    renderLedger();
    ledgerPrev.addEventListener('click', () => stepLedger(-1));
    ledgerNext.addEventListener('click', () => stepLedger(1));
    ledgerMonthPill.addEventListener('click', () => {
      openCalPicker('month', ledgerMonthPill, lY, lM, null, (y, m) => {
        lY = y; lM = m; updateLedgerPill(); renderLedger();
      });
    });
    ledgerDayPrev.addEventListener('click', () => stepLedgerDay(-1));
    ledgerDayNext.addEventListener('click', () => stepLedgerDay(1));
    ledgerDayPill.addEventListener('click', () => {
      openCalPicker('day', ledgerDayPill, lY, lM, lD, (y, m, dd) => {
        lY = y; lM = m; lD = dd; updateLedgerPill(); updateLedgerDayPill(); renderLedger();
      });
    });
  }

  // ===== 语录锦囊（好句摘抄收藏） =====
  const QKEY = 'ting_quotes_v1', CKEY = 'ting_quote_cats_v1', DKEY = 'ting_qdaily';
  const PRESET_CATS = ['治愈短句', '名人名言', '清醒感悟', '随笔摘抄'];
  const PRESET_ICON = { '治愈短句': '🌿', '名人名言': '📖', '清醒感悟': '💡', '随笔摘抄': '🎈' };
  const QCOLORS = ['奶白', '浅芋紫', '浅薄荷', '淡蜜桃'];
  const CARD_GRADS = ['linear-gradient(135deg,#F3EDFB,#E6DAF4)', 'linear-gradient(135deg,#FBF4E7,#F6E8D2)', 'linear-gradient(135deg,#EAF7EF,#DBF0E4)'];
  const MILESTONES = [10, 30, 50];

  let QUOTES = loadQuotes();
  let QCATS = loadCats();
  let jinView = 'list', jinFilter = '全部', jinTerm = '', jinSelColor = '浅芋紫', jinEditId = null, jinSheetId = null, justDragged = false;

  function loadQuotes() { try { const a = JSON.parse(localStorage.getItem(QKEY)); if (Array.isArray(a)) return a; } catch (e) {} return null; }
  function loadCats() { try { const a = JSON.parse(localStorage.getItem(CKEY)); if (Array.isArray(a)) return a; } catch (e) {} return []; }
  function saveQuotes() { try { localStorage.setItem(QKEY, JSON.stringify(QUOTES)); } catch (e) {} }
  function saveCats() { try { localStorage.setItem(CKEY, JSON.stringify(QCATS)); } catch (e) {} }
  function qid() { return 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function catIcon(c) { return PRESET_ICON[c] || '🏷️'; }
  function seedQuotes() {
    const base = [
      { text: '把普通的日子，过成自己喜欢的样子。', author: '', cat: '治愈短句', color: '浅芋紫', fav: true, pool: true, tags: ['日常'] },
      { text: '慢慢来，比较快。', author: '', cat: '清醒感悟', color: '奶白', fav: false, pool: true, tags: [] },
      { text: '我们终将上岸，阳光万里。', author: '', cat: '随笔摘抄', color: '浅薄荷', fav: false, pool: true, tags: ['低谷看'] },
      { text: '你若盛开，蝴蝶自来。', author: '', cat: '名人名言', color: '淡蜜桃', fav: false, pool: true, tags: [] }
    ];
    return base.map((b, i) => Object.assign({ id: qid(), order: i + 1, archived: false, created: Date.now() }, b));
  }
  if (!QUOTES) { QUOTES = seedQuotes(); saveQuotes(); }
  if (!QCATS) QCATS = [];

  const jinList = document.getElementById('jinList');
  const jinCats = document.getElementById('jinCats');
  const jinSearch = document.getElementById('jinSearch');
  const treasureBody = document.getElementById('treasureBody');

  function visibleQuotes() {
    const t = jinTerm.trim().toLowerCase();
    return QUOTES.filter(q => {
      if (q.archived) return false;
      if (jinFilter !== '全部' && q.cat !== jinFilter) return false;
      if (t) {
        const hay = (q.text + ' ' + (q.author || '') + ' ' + (q.tags || []).join(' ') + ' ' + (q.cat || '')).toLowerCase();
        if (!hay.includes(t)) return false;
      }
      return true;
    }).sort((a, b) => (a.order || 0) - (b.order || 0));
  }
  function cardInner(q) {
    const tags = (q.tags && q.tags.length) ? '<div class="q-tags">' + q.tags.map(x => '<span class="tag-chip">#' + esc(x) + '</span>').join('') + '</div>' : '';
    const author = q.author ? ('—— ' + esc(q.author)) : '<span class="muted">出处留白</span>';
    return '<div class="q-quote">' + esc(q.text) + '</div>' +
      '<div class="q-meta"><span class="q-author">' + author + '</span>' +
      '<span class="chip cat-pill mini">' + catIcon(q.cat) + ' ' + esc(q.cat) + '</span></div>' +
      tags +
      '<button class="more-btn" data-act="more" title="更多">⋯</button>';
  }
  function makeCard(q) {
    const c = document.createElement('div');
    c.className = 'card quote-card color-' + (QCOLORS.indexOf(q.color) >= 0 ? q.color : '浅芋紫');
    c.dataset.id = q.id;
    c.innerHTML = cardInner(q);
    return c;
  }
  function renderJinList() {
    const arr = visibleQuotes();
    jinList.className = 'jin-list ' + (jinView === 'grid' ? 'grid' : 'list');
    jinList.innerHTML = '';
    document.getElementById('jinCount').textContent = arr.length ? '（' + arr.length + '）' : '';
    if (!arr.length) { jinList.innerHTML = '<div class="summary-empty">没有匹配的语录，换个关键词或分类看看～</div>'; return; }
    arr.forEach(q => jinList.appendChild(makeCard(q)));
  }
  function renderTreasure() {
    const arr = QUOTES.filter(q => q.fav && !q.archived).sort((a, b) => (a.order || 0) - (b.order || 0));
    treasureBody.innerHTML = '';
    if (!arr.length) { treasureBody.innerHTML = '<div class="summary-empty">还没有收藏的语录，点卡片上的 🔖 收藏吧</div>'; return; }
    arr.forEach(q => treasureBody.appendChild(makeCard(q)));
  }
  function renderJinCats() {
    const all = ['全部'].concat(PRESET_CATS, QCATS);
    jinCats.innerHTML = all.map(c => '<button class="chip cat-pill' + (jinFilter === c ? ' active' : '') + '" data-cat="' + esc(c) + '">' + (c === '全部' ? '✨' : catIcon(c)) + ' ' + esc(c) + '</button>').join('')
      + '<button class="chip cat-pill add-cat" id="addCatBtn" title="新建分类">＋</button>';
  }

  // —— 拖动排序 ——
  function getDragAfter(container, y) {
    const els = [...container.querySelectorAll('.quote-card:not(.dragging)')];
    let closest = { offset: -Infinity, el: null };
    for (const child of els) {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) closest = { offset, el: child };
    }
    return closest.el;
  }
  function saveOrder(listEl) {
    const ids = [...listEl.querySelectorAll('.quote-card')].map(c => c.dataset.id);
    ids.forEach((id, i) => { const q = QUOTES.find(x => x.id === id); if (q) q.order = i + 1; });
    saveQuotes();
  }
  function bindDrag(listEl) {
    let dragEl = null, started = false, timer = null;
    listEl.addEventListener('pointerdown', e => {
      const card = e.target.closest('.quote-card'); if (!card) return;
      if (e.target.closest('[data-act]')) return;
      timer = setTimeout(() => { started = true; dragEl = card; card.classList.add('dragging'); }, 320);
      const move = ev => {
        if (!started) return;
        const after = getDragAfter(listEl, ev.clientY);
        if (after == null) listEl.appendChild(dragEl); else listEl.insertBefore(dragEl, after);
      };
      const up = () => {
        clearTimeout(timer);
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', up);
        if (started) { started = false; dragEl.classList.remove('dragging'); dragEl = null; justDragged = true; setTimeout(() => justDragged = false, 60); saveOrder(listEl); }
      };
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', up);
    });
    listEl.addEventListener('click', e => {
      if (e.target.closest('[data-act]')) return;
      const card = e.target.closest('.quote-card'); if (!card) return;
      if (justDragged) return;
      card.classList.toggle('expanded');
    });
  }
  bindDrag(jinList);
  bindDrag(treasureBody);

  // —— 更多操作弹窗 ——
  const jinSheet = document.getElementById('jinSheet');
  document.getElementById('jinSheetCancel').addEventListener('click', () => jinSheet.hidden = true);
  jinSheet.addEventListener('click', e => { if (e.target === jinSheet) jinSheet.hidden = true; });
  function openJinSheet() {
    const q = QUOTES.find(x => x.id === jinSheetId); if (!q) return;
    document.getElementById('jinSheetTitle').textContent = (q.text.length > 16 ? q.text.slice(0, 16) + '…' : q.text);
    document.getElementById('jinArchive').textContent = q.archived ? '📤 取消归档' : '🗄️ 归档';
    jinSheet.hidden = false;
  }
  [jinList, treasureBody].forEach(container => {
    container.addEventListener('click', e => {
      const more = e.target.closest('[data-act="more"]'); if (!more) return;
      const card = more.closest('.quote-card'); if (!card) return;
      jinSheetId = card.dataset.id; openJinSheet();
    });
  });
  document.getElementById('jinEdit').addEventListener('click', () => { jinSheet.hidden = true; openJinDialog(jinSheetId); });
  document.getElementById('jinTop').addEventListener('click', () => {
    const q = QUOTES.find(x => x.id === jinSheetId); if (q) { q.order = (QUOTES.reduce((m, x) => Math.max(m, x.order || 0), 0)) + 1; saveQuotes(); renderJinList(); renderTreasure(); }
    jinSheet.hidden = true;
  });
  document.getElementById('jinArchive').addEventListener('click', () => {
    const q = QUOTES.find(x => x.id === jinSheetId); if (!q) return;
    q.archived = !q.archived; saveQuotes(); jinSheet.hidden = true; renderJinList(); renderTreasure();
    praise(q.archived ? '已归档，文字永久保留' : '已恢复展示');
  });
  document.getElementById('jinDelete').addEventListener('click', async () => {
    const q = QUOTES.find(x => x.id === jinSheetId); if (!q) return;
    const ok = await uiConfirm('永久删除这句语录？', true);
    if (!ok) { jinSheet.hidden = true; return; }
    QUOTES = QUOTES.filter(x => x.id !== jinSheetId); saveQuotes(); jinSheet.hidden = true; renderJinList(); renderTreasure();
  });

  // —— 新增 / 编辑弹窗 ——
  const jinDialog = document.getElementById('jinDialog');
  const jinText = document.getElementById('jinText');
  const jinAuthor = document.getElementById('jinAuthor');
  const jinCat = document.getElementById('jinCat');
  const jinTags = document.getElementById('jinTags');
  const jinPool = document.getElementById('jinPool');
  const jinFav = document.getElementById('jinFav');
  const jinColors = document.getElementById('jinColors');
  function fillJinCats(sel) {
    const opts = PRESET_CATS.concat(QCATS).map(c => '<option value="' + esc(c) + '">' + catIcon(c) + ' ' + esc(c) + '</option>').join('');
    jinCat.innerHTML = opts + '<option value="__new__">＋ 新建分类…</option>';
    if (sel) jinCat.value = sel;
  }
  function renderJinColors() {
    jinColors.innerHTML = QCOLORS.map(c => '<span class="swatch' + (c === jinSelColor ? ' on' : '') + '" data-color="' + c + '" title="' + c + '" style="background:var(--qcol-' + c + ')"></span>').join('');
  }
  jinColors.addEventListener('click', e => { const s = e.target.closest('.swatch'); if (!s) return; jinSelColor = s.dataset.color; renderJinColors(); });
  function openJinDialog(id) {
    jinEditId = id || null;
    if (id) {
      const q = QUOTES.find(x => x.id === id); if (!q) return;
      document.getElementById('jinDialogTitle').textContent = '编辑语录';
      jinText.value = q.text; jinAuthor.value = q.author || ''; jinTags.value = (q.tags || []).join(', ');
      jinPool.checked = !!q.pool; jinFav.checked = !!q.fav; jinSelColor = q.color || '浅芋紫';
      fillJinCats(q.cat);
    } else {
      document.getElementById('jinDialogTitle').textContent = '新增语录';
      jinText.value = ''; jinAuthor.value = ''; jinTags.value = '';
      jinPool.checked = true; jinFav.checked = false; jinSelColor = '浅芋紫';
      fillJinCats(jinFilter !== '全部' ? jinFilter : '治愈短句');
    }
    renderJinColors();
    jinDialog.hidden = false;
    setTimeout(() => jinText.focus(), 30);
  }
  document.getElementById('addJinBtn').addEventListener('click', () => openJinDialog(null));
  document.getElementById('jinCancel').addEventListener('click', () => jinDialog.hidden = true);
  jinDialog.addEventListener('click', e => { if (e.target === jinDialog) jinDialog.hidden = true; });
  jinCat.addEventListener('change', async () => {
    if (jinCat.value === '__new__') {
      const name = await openDialog({ title: '新建分类名称', placeholder: '例如：深夜emo', okText: '创建' });
      if (name && name.trim()) { const n = name.trim(); if (!QCATS.includes(n) && !PRESET_CATS.includes(n)) { QCATS.push(n); saveCats(); } fillJinCats(n); renderJinCats(); }
      else fillJinCats(jinEditId ? (QUOTES.find(x => x.id === jinEditId) || {}).cat : '治愈短句');
    }
  });
  document.getElementById('jinOk').addEventListener('click', () => {
    const text = jinText.value.trim();
    if (!text) { jinText.focus(); return; }
    let cat = jinCat.value; if (cat === '__new__') cat = '治愈短句';
    const tags = jinTags.value.split(/[,，\s]+/).map(s => s.trim()).filter(Boolean);
    if (jinEditId) {
      const q = QUOTES.find(x => x.id === jinEditId);
      Object.assign(q, { text, author: jinAuthor.value.trim(), cat, tags, pool: jinPool.checked, fav: jinFav.checked, color: jinSelColor });
    } else {
      QUOTES.push({ id: qid(), text, author: jinAuthor.value.trim(), cat, tags, pool: jinPool.checked, fav: jinFav.checked, color: jinSelColor, order: (QUOTES.reduce((m, x) => Math.max(m, x.order || 0), 0)) + 1, archived: false, created: Date.now() });
      checkMilestone();
    }
    saveQuotes(); jinDialog.hidden = true; renderJinList(); renderTreasure(); renderJinCats();
    if (!jinEditId) praise('已收藏一句好句 🌿');
  });
  function checkMilestone() {
    const n = QUOTES.length;
    if (MILESTONES.indexOf(n) >= 0) showJinBadge('收藏 ' + n + ' 条语录', '字句渐成海，温柔有回声 🌟');
  }
  const jinBadge = document.getElementById('jinBadge');
  if (jinBadge && !jinBadge._bound) {
    const closeJinBadge = () => { jinBadge.hidden = true; clearTimeout(jinBadge._t); };
    jinBadge.addEventListener('click', closeJinBadge);
    jinBadge._bound = closeJinBadge;
  }
  function showJinBadge(text, sub) {
    if (!jinBadge) return;
    const jt = document.getElementById('jinBadgeText');
    const js = document.getElementById('jinBadgeSub');
    if (jt) jt.textContent = text || '';
    if (js) js.textContent = sub || '';
    jinBadge.hidden = false;
    clearTimeout(jinBadge._t);
    // 三道兜底：自动关、点背景/徽章关（全局只绑一次）
    jinBadge._t = setTimeout(() => { jinBadge.hidden = true; }, 1500);
  }

  // —— 今日随机语录 ——
  const todayCard = document.getElementById('todayCard');
  const todayText = document.getElementById('todayText');
  const todayAuthor = document.getElementById('todayAuthor');
  const todayFav = document.getElementById('todayFav');
  function renderTodayCard(q, now) {
    if (!q) { todayText.textContent = '还没有可抽取的语录，点右上角 ＋ 添加吧'; todayAuthor.textContent = ''; todayCard.style.background = CARD_GRADS[0]; todayCard.dataset.id = ''; return; }
    todayText.textContent = q.text;
    todayAuthor.textContent = q.author ? ('—— ' + q.author) : '';
    todayCard.style.background = CARD_GRADS[(now.getDate() + now.getMonth()) % CARD_GRADS.length];
    todayCard.dataset.id = q.id;
    todayFav.classList.toggle('on', !!q.fav);
    todayFav.textContent = q.fav ? '🔖 已收藏' : '🔖 收藏';
  }
  function pickDaily() {
    const pool = QUOTES.filter(q => q.pool && !q.archived);
    const now = new Date();
    const dayKey = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();
    let stored = null; try { stored = JSON.parse(localStorage.getItem(DKEY) || 'null'); } catch (e) {}
    let q = null;
    if (stored && stored.date === dayKey) q = QUOTES.find(x => x.id === stored.id && x.pool && !x.archived) || null;
    if (!q && pool.length) {
      q = pool[Math.floor(Math.random() * pool.length)];
      try { localStorage.setItem(DKEY, JSON.stringify({ date: dayKey, id: q.id })); } catch (e) {}
    }
    renderTodayCard(q, now);
  }
  todayFav.addEventListener('click', () => {
    const id = todayCard.dataset.id; if (!id) return;
    const q = QUOTES.find(x => x.id === id); if (!q) return;
    q.fav = !q.fav; saveQuotes(); renderTreasure(); renderJinList();
    todayFav.classList.toggle('on', q.fav);
    todayFav.textContent = q.fav ? '🔖 已收藏' : '🔖 收藏';
    praise(q.fav ? '已加入我的珍藏 💖' : '已取消收藏');
  });
  document.getElementById('todayShuffle').addEventListener('click', () => {
    const pool = QUOTES.filter(q => q.pool && !q.archived);
    if (!pool.length) return;
    const cur = todayCard.dataset.id;
    let q = pool[Math.floor(Math.random() * pool.length)];
    if (pool.length > 1) { let g = 0; while (q.id === cur && g++ < 8) q = pool[Math.floor(Math.random() * pool.length)]; }
    const now = new Date(); const dayKey = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();
    try { localStorage.setItem(DKEY, JSON.stringify({ date: dayKey, id: q.id })); } catch (e) {}
    renderTodayCard(q, now);
  });

  // —— 搜索 / 分类 / 视图 / 折叠 ——
  jinSearch.addEventListener('input', () => { jinTerm = jinSearch.value; renderJinList(); });
  jinCats.addEventListener('click', async e => {
    const add = e.target.closest('#addCatBtn');
    if (add) {
      const name = await openDialog({ title: '新建分类名称', placeholder: '例如：深夜emo', okText: '创建' });
      if (name && name.trim()) { const n = name.trim(); if (!QCATS.includes(n) && !PRESET_CATS.includes(n)) { QCATS.push(n); saveCats(); } jinFilter = n; renderJinCats(); renderJinList(); }
      return;
    }
    const pill = e.target.closest('[data-cat]'); if (!pill) return;
    jinFilter = pill.dataset.cat; renderJinCats(); renderJinList();
  });
  document.getElementById('viewList').addEventListener('click', () => { jinView = 'list'; document.getElementById('viewList').classList.add('active'); document.getElementById('viewGrid').classList.remove('active'); renderJinList(); });
  document.getElementById('viewGrid').addEventListener('click', () => { jinView = 'grid'; document.getElementById('viewGrid').classList.add('active'); document.getElementById('viewList').classList.remove('active'); renderJinList(); });
  document.getElementById('treasureHead').addEventListener('click', () => document.getElementById('treasureCard').classList.toggle('open'));

  // —— 导出备份（下载 + 复制兜底）——
  function doQuoteExport(text, filename) {
    try {
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch (e) {
      document.getElementById('genExpText').value = text;
      document.getElementById('genExpTextBackdrop').hidden = false;
    }
  }
  document.getElementById('jinExportBtn').addEventListener('click', () => {
    const n = new Date();
    const ts = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0') + ' ' + String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
    const lines = ['婷 · 语录锦囊备份', '导出时间：' + ts, '共 ' + QUOTES.length + ' 条语录', ''];
    QUOTES.forEach((q, i) => {
      lines.push((i + 1) + '. ' + q.text);
      if (q.author) lines.push('   —— ' + q.author);
      lines.push('   [' + q.cat + ']' + (q.tags && q.tags.length ? ' #' + q.tags.join(' #') : '') + (q.archived ? ' (已归档)' : '') + (q.fav ? ' ★珍藏' : ''));
    });
    doQuoteExport(lines.join('\n'), '语录锦囊_' + n.getFullYear() + '.txt');
  });

  // 暴露「今日金句 / 换句 / 导入语录」给首页联动
  HOME.getDaily = function () {
    const pool = QUOTES.filter(q => q.pool && !q.archived);
    const now = new Date();
    const dayKey = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();
    let stored = null; try { stored = JSON.parse(localStorage.getItem(DKEY) || 'null'); } catch (e) {}
    let q = null;
    if (stored && stored.date === dayKey) q = QUOTES.find(x => x.id === stored.id && x.pool && !x.archived) || null;
    if (!q && pool.length) q = pool[Math.floor(Math.random() * pool.length)];
    return q ? { text: q.text, author: q.author || '' } : null;
  };
  HOME.shuffleDaily = function () {
    const pool = QUOTES.filter(q => q.pool && !q.archived);
    if (!pool.length) return null;
    const q = pool[Math.floor(Math.random() * pool.length)];
    return { text: q.text, author: q.author || '' };
  };
  HOME.importQuote = function (text) {
    text = (text || '').trim(); if (!text) return null;
    const maxOrder = QUOTES.reduce((m, q) => Math.max(m, q.order || 0), 0);
    const id = qid();
    QUOTES.push({ id: id, text: text, author: '', cat: '随笔摘抄', tags: [], pool: true, fav: false, color: '浅芋紫', order: maxOrder + 1, archived: false, created: Date.now() });
    saveQuotes();
    if (typeof renderJinList === 'function') renderJinList();
    if (typeof renderTreasure === 'function') renderTreasure();
    return id;  // 返回新条目 id，便于取消收藏时精确删除
  };
  // 取消收藏：根据导入时记录的 quote id 精确删除，避免误删同名语录
  HOME.removeQuote = function (id) {
    if (!id) return false;
    const i = QUOTES.findIndex(q => q.id === id);
    if (i < 0) return false;
    QUOTES.splice(i, 1);
    saveQuotes();
    if (typeof renderJinList === 'function') renderJinList();
    if (typeof renderTreasure === 'function') renderTreasure();
    return true;
  };

  renderJinCats(); renderJinList(); renderTreasure(); pickDaily();


  // ===== 开心碎碎念（多条目 / 美好存档 / 可折叠） =====
  const happyCard = document.getElementById('happyCard');
  const happyHead = document.getElementById('happyHead');
  const happyList = document.getElementById('happyList');
  const happyEmpty = document.getElementById('happyEmpty');
  function renderHappy() {
    const hs = (planStore[currentDay] && planStore[currentDay].happy) || [];
    happyList.innerHTML = '';
    happyEmpty.style.display = hs.length ? 'none' : 'block';
    hs.forEach(h => {
      const el = document.createElement('div');
      el.className = 'happy-item';
      el.dataset.id = h.id;
      el.innerHTML = '<div class="happy-dot">♥</div><div class="happy-text">' + esc(h.text) + '</div><button class="del-btn happy-del" data-act="hdel" title="删除">×</button>';
      happyList.appendChild(el);
    });
    savePlan();
  }
  happyList.addEventListener('click', async (e) => {
    const el = e.target.closest('.happy-item');
    if (!el) return;
    const actEl = e.target.closest('[data-act]');
    if (!actEl || actEl.dataset.act !== 'hdel') return;
    const id = +el.dataset.id;
    const ok = await uiConfirm('删除这条开心记录？', true);
    if (ok) {
      planStore[currentDay].happy = planStore[currentDay].happy.filter(x => x.id !== id);
      renderHappy();
    }
  });
  document.getElementById('addHappyBtn').addEventListener('click', async () => {
    const t = await openDialog({ title: '记一笔开心小事', placeholder: '例如：今天喝到了超好喝的草莓奶昔🍓', okText: '保存' });
    if (t && t.trim()) {
      const p = planStore[currentDay]; if (!p.happy) p.happy = [];
      p.happy.push({ id: happySeq++, text: t.trim() });
      renderHappy();
    }
  });
  // 点标题区域折叠/展开（点按钮不触发）
  happyHead.addEventListener('click', (e) => { if (e.target.closest('button')) return; happyCard.classList.toggle('folded'); });
  document.getElementById('happyFoldBtn').addEventListener('click', () => happyCard.classList.toggle('folded'));

  // ===== 灵感小记（多条目 / 浅紫可折叠 / 纯记录，不计入任何进度） =====
  const inspCard = document.getElementById('inspCard');
  const inspHead = document.getElementById('inspHead');
  const inspList = document.getElementById('inspList');
  const inspEmpty = document.getElementById('inspEmpty');
  function renderInsp() {
    const ps = planStore[currentDay] || {};
    const arr = ps.insp || [];
    inspList.innerHTML = '';
    inspEmpty.style.display = arr.length ? 'none' : 'block';
    arr.forEach(h => {
      const el = document.createElement('div');
      el.className = 'insp-item';
      el.dataset.id = h.id;
      el.innerHTML = '<div class="insp-dot">✦</div><div class="insp-text">' + esc(h.text) + '</div><button class="del-btn insp-del" data-act="idel" title="删除">×</button>';
      inspList.appendChild(el);
    });
    savePlan();
  }
  inspList.addEventListener('click', async (e) => {
    const el = e.target.closest('.insp-item');
    if (!el) return;
    const actEl = e.target.closest('[data-act]');
    if (!actEl || actEl.dataset.act !== 'idel') return;
    const id = +el.dataset.id;
    const ok = await uiConfirm('删除这条灵感？', true);
    if (ok) {
      const ps = planStore[currentDay];
      ps.insp = (ps.insp || []).filter(x => x.id !== id);
      renderInsp();
    }
  });
  document.getElementById('addInspBtn').addEventListener('click', async () => {
    const t = await openDialog({ title: '记一笔灵感', placeholder: '一闪而过的灵感、创意点子、临时想法…', okText: '保存' });
    if (t && t.trim()) {
      const p = planStore[currentDay];
      if (!p.insp) p.insp = [];
      p.insp.push({ id: inspSeq++, text: t.trim() });
      renderInsp();
    }
  });
  inspHead.addEventListener('click', (e) => { if (e.target.closest('button')) return; inspCard.classList.toggle('folded'); });
  document.getElementById('inspFoldBtn').addEventListener('click', () => inspCard.classList.toggle('folded'));

  // 美好存档：汇总所有日期的开心记录，逐条翻看
  const happyArchiveModal = document.getElementById('happyArchiveModal');
  const archiveCard = document.getElementById('archiveCard');
  const archiveCounter = document.getElementById('archiveCounter');
  const archPrev = document.getElementById('archPrev');
  const archNext = document.getElementById('archNext');
  let archiveAll = [], archiveIdx = 0;
  function collectHappy() {
    const arr = [];
    Object.keys(planStore).forEach(k => {
      (planStore[k].happy || []).forEach(h => arr.push({ day: k, text: h.text }));
    });
    return arr;
  }
  function renderArchive() {
    const it = archiveAll[archiveIdx];
    archiveCard.textContent = it.text;
    archiveCounter.textContent = (archiveIdx + 1) + ' / ' + archiveAll.length + ' · ' + it.day;
    archPrev.disabled = archiveIdx === 0;
    archNext.disabled = archiveIdx === archiveAll.length - 1;
  }
  document.getElementById('happyArchiveBtn').addEventListener('click', () => {
    archiveAll = collectHappy();
    if (!archiveAll.length) { praise('还没有开心记录哦～'); return; }
    archiveIdx = 0; renderArchive(); happyArchiveModal.hidden = false;
  });
  archPrev.addEventListener('click', () => { if (archiveIdx > 0) { archiveIdx--; renderArchive(); } });
  archNext.addEventListener('click', () => { if (archiveIdx < archiveAll.length - 1) { archiveIdx++; renderArchive(); } });
  document.getElementById('archClose').addEventListener('click', () => { happyArchiveModal.hidden = true; });
  happyArchiveModal.addEventListener('click', (e) => { if (e.target === happyArchiveModal) happyArchiveModal.hidden = true; });

  // 每日计划 · 日期导航（逐天箭头 + 点日期弹小日历）
  const planDayPill = document.getElementById('planDayPill');
  const planPrev = document.getElementById('planPrev');
  const planNext = document.getElementById('planNext');
  function updatePlan() {
    currentDay = dayLabel(planD);
    const p = planStore[currentDay];
    if (!p) planStore[currentDay] = { tasks: [], frags: [], happy: [], insp: [] };
    else { if (!p.happy) p.happy = []; if (!p.insp) p.insp = []; }
    planDayPill.textContent = planY + '年' + (planM + 1) + '月' + planD + '日';
    renderTasks();
    renderFrags();
    renderHappy();
    renderInsp();
    updateProgress();
  }
  function stepPlanDay(delta) {
    const d = new Date(planY, planM, planD + delta);
    planY = d.getFullYear(); planM = d.getMonth(); planD = d.getDate();
    updatePlan();
  }
  if (planDayPill) {
    planPrev.addEventListener('click', () => stepPlanDay(-1));
    planNext.addEventListener('click', () => stepPlanDay(1));
    planDayPill.addEventListener('click', () => {
      openCalPicker('day', planDayPill, planY, planM, planD, (y, m, d) => {
        planY = y; planM = m; planD = d; updatePlan();
      });
    });
    updatePlan();
  }

  // ===== 首页「本月收支」动态联动 =====
  function renderHomeSummary() {
    const homeIncome = document.getElementById('homeIncome');
    if (!homeIncome || !LEDGER) return;
    const homeMonthLabel = document.getElementById('homeMonthLabel');
    const homeExpense = document.getElementById('homeExpense');
    const homeBar = document.getElementById('homeBar');
    const homeBarCap = document.getElementById('homeBarCap');
    const money = n => '¥' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

    // 优先取真实当前月；若当月无交易，则回退到最近一个有数据的月份
    const now = new Date();
    let key = now.getFullYear() + '-' + (now.getMonth() + 1);
    if (!LEDGER[key] || !(LEDGER[key].txns && LEDGER[key].txns.length)) {
      const ks = Object.keys(LEDGER)
        .filter(x => LEDGER[x].txns && LEDGER[x].txns.length)
        .sort();
      if (ks.length) key = ks[ks.length - 1];
    }
    const d = LEDGER[key] || { txns: [] };
    let inc = 0, exp = 0;
    (d.txns || []).forEach(t => { if (t.t === 'in') inc += t.a; else exp += t.a; });

    const m = key.split('-')[1];
    if (homeMonthLabel) homeMonthLabel.textContent = m + '月';
    homeIncome.textContent = money(inc);
    if (homeExpense) homeExpense.textContent = money(exp);
    const ratio = inc > 0 ? Math.min(100, exp / inc * 100) : 0;
    if (homeBar) homeBar.style.width = ratio.toFixed(1) + '%';
    if (homeBarCap) homeBarCap.textContent = '支出占收入 ' + ratio.toFixed(0) + '%';
  }
  renderHomeSummary();
  // 首页初始渲染（home 为默认激活页，需主动渲染一次）
  applyHomeLayout();
  initHomeDrag();
  syncProfileUI();
  renderHome();
})();
