/**
 * ILove2KEDU v2.0 App Controller
 * Tối ưu điện thoại • Checklist 15 mục • Admin Đánh giá ABCD & Huy hiệu Lương • Định vị < 20m = Đã đến 2KEDU
 */
(function () {
  const Data = window.ILoveData;
  const TM = window.TimemarkEngine;
  const $ = (id) => document.getElementById(id);

  let state = Data.load();
  let currentGps = null;
  let capturedPhotoUrl = '';
  let reportMode = 'month'; // Mặc định mở tab Theo Tháng để xem Huy hiệu Lương ABCD ngay
  let isAdminUnlocked = false;
  let activeAdminTab = 'evaluate';

  // Trạng thái Checklist hiện tại của nhân viên trên trang chủ
  let selectedChecklistIds = new Set();
  let optionalChecklistOpened = false;
  let syncEvalTimer = null;

  const DAYS_VI = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getInitials(name) {
    const parts = String(name || '2K').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '2K';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function toast(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    $('toastBox').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.22s';
      setTimeout(() => el.remove(), 240);
    }, 3200);
  }

  function getCurrentUser() {
    const p = Data.normalizePhone(state.currentPhone);
    if (!p) return null;
    const all = Data.getAllMergedAccounts(state);
    return all.find((a) => Data.normalizePhone(a.phone) === p) || null;
  }

  function getStatusBadge(status) {
    if (status === 'late') return '<span class="badge badge-late">🔴 Đi muộn</span>';
    if (status === 'early') return '<span class="badge badge-early">🔵 Đi sớm</span>';
    return '<span class="badge badge-on_time">✅ Đúng giờ</span>';
  }

  function getGradeChipHtml(letter) {
    if (!letter || letter === '—') return '<span class="grade-chip grade-none">—</span>';
    return `<span class="grade-chip grade-${esc(letter)}">${esc(letter)}</span>`;
  }

  /* ==========================================================================
   * 1. ĐĂNG KÝ / ĐĂNG NHẬP & ĐỒNG BỘ ĐÁM MÂY GOOGLE SHEETS CŨ
   * ========================================================================== */
  function renderQuickAccounts() {
    const wrapper = $('quickAccountChips').closest('.quick-accounts');
    if (state.sheetsUrl && state.sheetsUrl.startsWith('http')) {
      if (wrapper) wrapper.style.display = 'none';
      return;
    }
    if (wrapper) wrapper.style.display = state.accounts.length ? 'block' : 'none';
    $('quickAccountChips').innerHTML = state.accounts.slice(0, 6).map((a) => `
      <button type="button" class="quick-chip" data-quick-phone="${esc(a.phone)}">
        ${esc(a.name)} • ${esc(a.phone)}
      </button>
    `).join('');
  }

  function showAuthScreen() {
    TM.stopCamera($('tmVideo'));
    $('authScreen').style.display = 'flex';
    $('appShell').classList.remove('active');
    renderQuickAccounts();
  }

  function updateSyncStatusUI() {
    const connected = Boolean(state.sheetsUrl && state.sheetsUrl.startsWith('http'));
    const statusEl = $('sheetsSyncStatusText');
    const copyBtn = $('btnCopyShareLink');
    if (statusEl) {
      statusEl.innerHTML = connected
        ? '<strong style="color:var(--emerald-dark);">🟢 Đang giữ nguyên liên kết với file Google Sheets chung!</strong> Dữ liệu cũ, Checklist & Đánh giá ABCD tự động đồng bộ đa thiết bị.'
        : '<strong style="color:var(--amber-dark);">🟡 Chưa kết nối Google Sheets!</strong> Hiện chỉ lưu trên trình duyệt máy này.';
    }
    if (copyBtn) {
      copyBtn.style.display = connected ? 'inline-flex' : 'none';
    }
  }

  async function syncFromCloud(showNotification = false) {
    if (!state.sheetsUrl || !state.sheetsUrl.startsWith('http')) {
      if (showNotification) {
        toast('Chưa kết nối Google Sheets nên chỉ hiển thị dữ liệu cục bộ.', 'warning');
      }
      return false;
    }
    try {
      const remote = await Data.fetchFromGoogleSheets(state.sheetsUrl);
      if (remote && remote.ok) {
        Data.ingestRemoteData(state, remote, getCurrentUser());
        Data.save(state);

        // Cập nhật lại khoảng cách 20m tới 2KEDU nếu tọa độ gốc vừa đồng bộ về
        if (currentGps) {
          currentGps = TM.applyCenterProximity(currentGps, Data.resolveCenterCoords(state));
          renderGpsUI();
        }

        renderQuickAccounts();
        renderChecklistUI();
        renderMyRecentFeed();
        renderReports();
        renderMembersTable();
        populateStaffFilters();
        if (isAdminUnlocked) {
          renderAdminAll();
        }
        if (showNotification) {
          toast(`Đã đồng bộ ${Data.getAllMergedAccounts(state).length} nhân sự & ${state.checkins.length} lượt điểm danh!`, 'success');
        }
        return true;
      }
    } catch (err) {
      if (showNotification) {
        toast(`Không tải được từ Google Sheets: ${err.message}`, 'error');
      }
    }
    return false;
  }

  function enterApp() {
    const user = getCurrentUser();
    if (!user) {
      showAuthScreen();
      return;
    }
    $('authScreen').style.display = 'none';
    $('appShell').classList.add('active');
    $('topUserName').textContent = user.name;
    $('topUserAvatar').textContent = getInitials(user.name);
    $('homeUserName').textContent = user.name;
    $('homeRoleSub').textContent = `${user.role} • ${user.subject}`;

    optionalChecklistOpened = false;
    updateSyncStatusUI();
    renderProfileUI();
    renderChecklistUI();
    renderMyRecentFeed();
    renderReports();
    renderMembersTable();
    populateStaffFilters();
    refreshGPS();
    syncFromCloud(false);
  }

  /* ==========================================================================
   * 2. ĐỊNH VỊ GPS (< 20M = "ĐÃ ĐẾN 2KEDU") & WATERMARK TIMEMARK
   * ========================================================================== */
  function getLiveTimestampInfo() {
    const now = new Date();
    const user = getCurrentUser();
    const timeText = Data.formatHMS(now);
    const dateText = `${DAYS_VI[now.getDay()]}, ${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    const userLine = user
      ? `👤 ${user.name} (${user.phone}) • ${user.role} • ${user.subject}`
      : '👤 Thành viên ILove2KEDU';

    let gpsLine = '📍 Đang thu thập vị trí GPS...';
    let isAt2KEdu = false;
    if (currentGps) {
      isAt2KEdu = Boolean(currentGps.isAt2KEdu);
      gpsLine = isAt2KEdu
        ? `✅ Đã đến 2KEDU (${currentGps.lat}, ${currentGps.lng})`
        : `📍 ${currentGps.locationText} (${currentGps.lat}, ${currentGps.lng})`;
    }
    return { now, timeText, dateText, userLine, gpsLine, isAt2KEdu };
  }

  function startTimemarkClock() {
    function tick() {
      const info = getLiveTimestampInfo();
      $('wmLiveTime').textContent = info.timeText;
      $('wmLiveDate').textContent = info.dateText;
      $('wmLiveUser').textContent = info.userLine;
      $('wmLiveGps').textContent = info.gpsLine;
      $('tmLiveOverlay').classList.toggle('at-2kedu', info.isAt2KEdu);
    }
    tick();
    setInterval(tick, 1000);
  }

  function renderGpsUI() {
    const pill = $('camGpsStatusPill');
    const card = $('gpsDetailCard');
    const titleEl = $('gpsTitleBadge');
    const detailEl = $('gpsDetailText');

    card.classList.remove('ready', 'at-2kedu');
    pill.classList.remove('at-2kedu');

    if (!currentGps) {
      pill.textContent = '⚠️ Chưa có GPS';
      titleEl.textContent = '📍 Trạng thái vị trí';
      return;
    }

    if (currentGps.isAt2KEdu) {
      pill.classList.add('at-2kedu');
      pill.textContent = `✅ Đã đến 2KEDU (${currentGps.distanceMeters}m)`;
      card.classList.add('at-2kedu');
      titleEl.innerHTML = `<span style="color:var(--emerald-dark);">✅ Đã đến 2KEDU (Cách ${currentGps.distanceMeters}m &le; 20m)</span>`;
      detailEl.innerHTML = `
        <div>Vị trí điểm danh sẽ hiển thị: <strong style="color:var(--emerald-dark);">Đã đến 2KEDU</strong></div>
        <div>Tọa độ: ${currentGps.lat}, ${currentGps.lng} (±${currentGps.accuracy}m) • <a href="${esc(currentGps.mapsUrl)}" target="_blank" style="color:var(--primary); font-weight:700;">Bản đồ</a></div>
      `;
    } else {
      const distNote = currentGps.distanceMeters != null ? ` • Cách 2KEDU ${currentGps.distanceMeters}m` : '';
      pill.textContent = `📍 GPS sẵn sàng (±${currentGps.accuracy}m)`;
      card.classList.add('ready');
      titleEl.textContent = `📍 Vị trí hiện tại${distNote}`;
      detailEl.innerHTML = `
        <div><strong>${esc(currentGps.locationText)}</strong></div>
        <div>Tọa độ: ${currentGps.lat}, ${currentGps.lng} • <a href="${esc(currentGps.mapsUrl)}" target="_blank" style="color:var(--primary); font-weight:700;">Xem Google Maps</a></div>
      `;
    }
  }

  async function refreshGPS() {
    $('camGpsStatusPill').classList.remove('at-2kedu');
    $('camGpsStatusPill').textContent = '📍 Đang dò GPS...';
    $('gpsDetailCard').classList.remove('ready', 'at-2kedu');
    $('gpsTitleBadge').textContent = '📍 Đang xác định khoảng cách tới 2KEDU...';
    $('gpsDetailText').textContent = 'Vui lòng chờ giây lát...';

    try {
      const center = Data.resolveCenterCoords(state);
      const gps = await TM.fetchGPS(center);
      currentGps = gps;
      renderGpsUI();
      if (isAdminUnlocked) renderAdminSettings();
    } catch (err) {
      currentGps = null;
      $('camGpsStatusPill').textContent = '⚠️ Chưa có GPS';
      $('gpsTitleBadge').textContent = '⚠️ Không lấy được GPS';
      $('gpsDetailText').innerHTML = `<span style="color:var(--red); font-weight:600;">${esc(err.message)}</span>`;
    }
  }

  /* ==========================================================================
   * 3. CHECKLIST 15 MỤC "BUỔI TRƯỚC BẠN ĐÃ?" (TRANG CHỦ & MODAL KHI ẤN ĐIỂM DANH)
   * ========================================================================== */
  function buildChecklistGroupsHtml() {
    return Data.CHECKLIST_GROUPS.map((grp) => {
      const grpItems = Data.CHECKLIST_ITEMS.filter((i) => i.group === grp.id);
      const doneInGrp = grpItems.filter((i) => selectedChecklistIds.has(i.id)).length;
      return `
        <div class="cl-group-box cl-group-${esc(grp.id)}">
          <div class="cl-group-title">
            <span>${grp.icon} ${esc(grp.title)}</span>
            <span>${doneInGrp}/${grpItems.length}</span>
          </div>
          <div class="cl-items-grid">
            ${grpItems.map((item) => {
              const checked = selectedChecklistIds.has(item.id);
              return `
                <div class="cl-check-item ${checked ? 'checked' : ''}" data-cl-toggle="${esc(item.id)}">
                  <div class="cl-box-ui">${checked ? '✓' : ''}</div>
                  <div class="cl-item-label">${esc(item.label)}</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');
  }

  function renderChecklistUI() {
    const user = getCurrentUser();
    const required = user ? Data.isChecklistRequired(state, user.phone) : true;

    const exemptCard = $('checklistExemptCard');
    const homeCard = $('homeChecklistCard');

    if (!required && !optionalChecklistOpened) {
      exemptCard.style.display = 'block';
      homeCard.style.display = 'none';
    } else {
      exemptCard.style.display = !required ? 'block' : 'none';
      homeCard.style.display = 'block';
    }

    const total = Data.CHECKLIST_ITEMS.length;
    const done = selectedChecklistIds.size;
    const pct = Math.round((done / total) * 100);
    const allSelected = done === total;

    const html = buildChecklistGroupsHtml();
    $('homeChecklistGroups').innerHTML = html;
    $('modalChecklistGroups').innerHTML = html;

    $('homeClProgressBar').style.width = `${pct}%`;
    $('homeClProgressText').textContent = `${done}/${total} hoàn thành (${pct}%)`;
    $('modalClProgressBar').style.width = `${pct}%`;
    $('modalClProgressText').textContent = `${done}/${total} hoàn thành (${pct}%)`;

    $('btnHomeToggleAllChecklist').textContent = allSelected ? 'Bỏ chọn hết' : 'Chọn tất cả';
    $('btnModalToggleAllChecklist').textContent = allSelected ? 'Bỏ chọn hết' : 'Chọn tất cả';

    const missingItems = Data.CHECKLIST_ITEMS.filter((i) => !selectedChecklistIds.has(i.id));
    const noticeEl = $('modalMissingNotice');
    if (missingItems.length === 0) {
      noticeEl.className = 'missing-live-notice all-good';
      noticeEl.innerHTML = '🎉 Tuyệt vời! Bạn đã hoàn thành đầy đủ 15/15 đầu việc buổi trước.';
    } else {
      const previewMissing = missingItems.slice(0, 4).map((i) => i.label).join(', ');
      const more = missingItems.length > 4 ? ` và ${missingItems.length - 4} mục khác` : '';
      noticeEl.className = 'missing-live-notice has-missing';
      noticeEl.innerHTML = `⚠️ Đang để trống <strong>${missingItems.length} mục chưa làm</strong> (${esc(previewMissing)}${more}). Các mục chưa tick sẽ được báo cáo về Admin.`;
    }
  }

  function toggleChecklistItem(itemId) {
    if (selectedChecklistIds.has(itemId)) {
      selectedChecklistIds.delete(itemId);
    } else {
      selectedChecklistIds.add(itemId);
    }
    renderChecklistUI();
  }

  function toggleAllChecklist() {
    if (selectedChecklistIds.size === Data.CHECKLIST_ITEMS.length) {
      selectedChecklistIds.clear();
    } else {
      Data.CHECKLIST_ITEMS.forEach((i) => selectedChecklistIds.add(i.id));
    }
    renderChecklistUI();
  }

  /* ==========================================================================
   * 4. CAMERA TIMEMARK & GỬI ĐIỂM DANH
   * ========================================================================== */
  function resetCameraToIdle() {
    capturedPhotoUrl = '';
    TM.stopCamera($('tmVideo'));
    $('tmVideo').style.display = 'none';
    $('tmPreviewImg').style.display = 'none';
    $('tmPlaceholder').style.display = 'block';
    $('tmLiveOverlay').style.display = 'block';
    $('shutterRow').style.display = 'flex';
    $('afterCaptureBar').style.display = 'none';
    $('shutterIcon').textContent = '📷';
    $('camHintText').textContent = 'Bấm nút tròn ở giữa để mở Camera & chụp ảnh chấm công';
  }

  function showCapturedPreview(dataUrl) {
    capturedPhotoUrl = dataUrl;
    TM.stopCamera($('tmVideo'));
    $('tmVideo').style.display = 'none';
    $('tmPlaceholder').style.display = 'none';
    $('tmLiveOverlay').style.display = 'none';
    $('tmPreviewImg').src = dataUrl;
    $('tmPreviewImg').style.display = 'block';
    $('shutterRow').style.display = 'none';
    $('afterCaptureBar').style.display = 'grid';
    $('camHintText').innerHTML = '<strong style="color:var(--emerald-dark);">✨ Đã chụp xong! Bấm "Ấn Điểm Danh Ngay" để hoàn tất.</strong>';
  }

  async function handleShutterClick() {
    if (!TM.isCameraRunning()) {
      try {
        await TM.startCamera($('tmVideo'));
        $('tmPlaceholder').style.display = 'none';
        $('tmPreviewImg').style.display = 'none';
        $('tmVideo').style.display = 'block';
        $('tmLiveOverlay').style.display = 'block';
        $('shutterIcon').textContent = '📸';
        $('camHintText').textContent = 'Camera sẵn sàng — bấm nút tròn một lần nữa để chụp!';
      } catch (err) {
        toast(err.message, 'warning');
      }
      return;
    }

    const info = getLiveTimestampInfo();
    const photoUrl = TM.captureFromVideo($('tmVideo'), $('tmCanvas'), info);
    showCapturedPreview(photoUrl);
    toast('Đã chụp ảnh Timemark!', 'success');
  }

  /**
   * Khi nhân viên bấm "Ấn Điểm Danh Ngay":
   * - Nếu thuộc nhóm Phải tick Checklist: bật Bottom-Sheet xác nhận "Checklist: Buổi trước bạn đã?"
   * - Nếu được Admin cho phép bỏ qua: gửi điểm danh ngay lập tức!
   */
  function handlePressCheckinBtn() {
    const user = getCurrentUser();
    if (!user) return;
    if (!capturedPhotoUrl) {
      toast('Vui lòng chụp ảnh điểm danh trước!', 'error');
      return;
    }
    if (!currentGps) {
      $('camHintText').innerHTML = '<strong style="color:var(--red);">⚠️ Cần định vị GPS để điểm danh! Hãy cho phép quyền vị trí rồi bấm "Định vị lại".</strong>';
      toast('Vui lòng bật GPS rồi bấm "Định vị lại"!', 'error');
      refreshGPS();
      return;
    }

    const required = Data.isChecklistRequired(state, user.phone);
    if (required || optionalChecklistOpened) {
      renderChecklistUI();
      $('checklistModal').classList.add('open');
      return;
    }

    // Nhân viên được miễn Checklist -> gửi luôn
    executeCheckinSubmit(true);
  }

  async function executeCheckinSubmit(isExempt) {
    const user = getCurrentUser();
    if (!user || !capturedPhotoUrl || !currentGps) return;

    $('checklistModal').classList.remove('open');

    // Đảm bảo kiểm tra lại khoảng cách 20m lần cuối
    const checkedGps = TM.applyCenterProximity(currentGps, Data.resolveCenterCoords(state));
    const finalLocationText = checkedGps.isAt2KEdu ? 'Đã đến 2KEDU' : checkedGps.locationText;

    const userCleanNote = $('checkinNote').value.trim();
    const checkedArray = Array.from(selectedChecklistIds);
    const encodedNote = Data.encodeNoteWithChecklist(userCleanNote, checkedArray, Boolean(isExempt));

    const now = new Date();
    const rawRecord = {
      id: `TM-${Date.now()}`,
      phone: user.phone,
      name: user.name,
      role: user.role,
      subject: user.subject,
      age: user.age,
      date: Data.formatYMD(now),
      time: Data.formatHMS(now),
      lat: checkedGps.lat,
      lng: checkedGps.lng,
      locationText: finalLocationText,
      mapsUrl: checkedGps.mapsUrl,
      status: 'on_time',
      note: encodedNote,
      photoUrl: capturedPhotoUrl
    };

    const hydrated = Data.hydrateCheckin(rawRecord);

    const btnMain = $('btnSubmitPhoto');
    const btnConfirm = $('btnConfirmChecklistAndSend');
    btnMain.disabled = true;
    btnConfirm.disabled = true;
    btnMain.textContent = '⏳ Đang gửi...';

    try {
      if (state.sheetsUrl) {
        const res = await Data.pushToGoogleSheets(state.sheetsUrl, 'checkin', { record: rawRecord });
        if (res && res.photoUrl) hydrated.photoUrl = res.photoUrl;
        if (res && (Array.isArray(res.checkins) || Array.isArray(res.accounts))) {
          Data.ingestRemoteData(state, res, user);
        } else {
          state.checkins.unshift(hydrated);
        }
      } else {
        state.checkins.unshift(hydrated);
      }
      Data.save(state);

      $('checkinNote').value = '';
      selectedChecklistIds.clear();
      optionalChecklistOpened = false;
      resetCameraToIdle();
      renderChecklistUI();
      renderMyRecentFeed();
      renderReports();
      if (isAdminUnlocked) renderAdminAll();
      toast(`✅ Điểm danh thành công lúc ${rawRecord.time} (${finalLocationText})!`, 'success');
    } catch (err) {
      toast(`Đã lưu trên máy (chưa đồng bộ Google Sheet: ${err.message})`, 'warning');
      state.checkins.unshift(hydrated);
      Data.save(state);
      $('checkinNote').value = '';
      selectedChecklistIds.clear();
      resetCameraToIdle();
      renderChecklistUI();
      renderMyRecentFeed();
      renderReports();
    } finally {
      btnMain.disabled = false;
      btnConfirm.disabled = false;
      btnMain.textContent = '✅ Ấn Điểm Danh Ngay';
    }
  }

  /* ==========================================================================
   * 5. HỒ SƠ & LỊCH SỬ CÁ NHÂN TRANG CHỦ
   * ========================================================================== */
  function renderProfileUI() {
    const user = getCurrentUser();
    if (!user) return;
    const req = Data.isChecklistRequired(state, user.phone);
    $('myProfileStrip').innerHTML = `
      <span class="profile-tag">📱 <strong>${esc(user.phone)}</strong></span>
      <span class="profile-tag">💼 <strong>${esc(user.role)}</strong></span>
      <span class="profile-tag">📚 <strong>${esc(user.subject)}</strong></span>
      <span class="profile-tag">${req ? '📋 Phải tick Checklist' : '⏭️ Miễn Checklist'}</span>
    `;

    $('profPhone').value = user.phone;
    $('profName').value = user.name;
    $('profRole').value = user.role;
    $('profSubject').value = user.subject;
    $('profAge').value = user.age || 22;
  }

  function renderChecklistMiniTag(c) {
    const cl = c.checklist;
    if (!cl || !cl.hasChecklist) return '';
    if (cl.exempt) return '<span class="badge badge-neutral">⏭️ Miễn Checklist</span>';
    if (cl.missingItems.length === 0) {
      return `<span class="badge badge-on_time">📋 Checklist: ${cl.doneCount}/${cl.totalCount} ✅</span>`;
    }
    return `<span class="badge badge-bee-warn">📋 Checklist: ${cl.doneCount}/${cl.totalCount} (Thiếu ${cl.missingItems.length})</span>`;
  }

  function renderMyRecentFeed() {
    const user = getCurrentUser();
    if (!user) return;
    const today = Data.formatYMD(new Date());
    const myItems = state.checkins.filter((c) => Data.normalizePhone(c.phone) === Data.normalizePhone(user.phone));
    const todayCount = myItems.filter((c) => c.date === today).length;
    $('myTodayBadge').textContent = `${todayCount} lượt hôm nay`;

    if (!myItems.length) {
      $('myRecentFeed').innerHTML = '<div class="empty">Bạn chưa có lượt chấm công nào. Hãy mở Camera chụp ảnh bên trên!</div>';
      return;
    }

    $('myRecentFeed').innerHTML = myItems.slice(0, 6).map((c) => {
      const ev = state.evaluations[c.id];
      const evSum = Data.getSingleEvalSummary(ev);
      const isAtCenter = String(c.locationText || '').includes('Đã đến 2KEDU');
      return `
        <div class="checkin-item">
          <img class="checkin-thumb" src="${esc(c.photoUrl)}" alt="Ảnh chấm công" data-photo-id="${esc(c.id)}" />
          <div>
            <div class="item-head">
              <div>
                <strong style="font-size:13.5px;">${esc(c.date)} • ${esc(c.time)}</strong>
                <div class="muted" style="${isAtCenter ? 'color:var(--emerald-dark); font-weight:700;' : ''}">
                  ${isAtCenter ? '✅' : '📍'} ${esc(c.locationText)}
                </div>
              </div>
              ${getStatusBadge(c.status)}
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:6px;">
              ${renderChecklistMiniTag(c)}
              ${evSum ? `<span class="badge ${evSum.badge.cls}">⭐ Admin chấm: Hạng ${evSum.grade}</span>` : ''}
            </div>
            ${c.cleanNote ? `<div class="muted" style="margin-top:5px;">📝 ${esc(c.cleanNote)}</div>` : ''}
            ${ev && ev.comment ? `<div class="muted" style="margin-top:3px; color:var(--indigo);">💬 Admin: ${esc(ev.comment)}</div>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  /* ==========================================================================
   * 6. BÁO CÁO CUỐI THÁNG & HUY HIỆU LƯƠNG ABCD (THẺ MOBILE + BẢNG DESKTOP)
   * ========================================================================== */
  function renderReports() {
    const weekStr = $('repWeekInput').value;
    const monthStr = $('repMonthInput').value;
    const scope = $('repScopeSelect').value;
    const query = $('repSearchInput').value;

    const report = Data.buildReport(state, reportMode, weekStr, monthStr, scope, query);

    $('repCountRankA').textContent = report.totals.rankCounts.A;
    $('repCountRankB').textContent = report.totals.rankCounts.B;
    $('repCountRankC').textContent = report.totals.rankCounts.C;
    $('repCountRankD').textContent = report.totals.rankCounts.D;

    $('repTotalSessions').textContent = report.totals.sessions;
    $('repPeriodLabel').textContent = report.periodLabel;
    $('repTotalLate').textContent = report.totals.late;
    $('repOnTimeSub').textContent = `${report.totals.onTime} đúng giờ / sớm`;
    $('repBusyBees').textContent = report.totals.busyBees;
    $('repLazyBees').textContent = report.totals.lazyBees;

    if (!report.rows.length) {
      $('reportMobileCards').innerHTML = '<div class="empty">Chưa có dữ liệu nhân sự phù hợp.</div>';
      $('reportTableBody').innerHTML = '<tr><td colspan="7" class="empty">Chưa có dữ liệu nhân sự phù hợp.</td></tr>';
      return;
    }

    // 1. Giao diện Thẻ tối ưu cho Điện thoại
    $('reportMobileCards').innerHTML = report.rows.map((r) => {
      const clText = r.checklistPct != null
        ? `${r.checklistPct}% hoàn thành (${r.missingTaskCount} mục thiếu)`
        : (r.exemptCount > 0 ? 'Được miễn Checklist' : 'Chưa có dữ liệu Checklist');
      const barPct = r.checklistPct != null ? r.checklistPct : (r.exemptCount > 0 ? 100 : 0);

      return `
        <div class="rep-mcard ${r.payrollBadge.grade === 'A' ? 'rank-a-border' : ''}">
          <div class="rep-mcard-top">
            <div class="rep-mcard-user">
              <div class="rep-avatar">${esc(getInitials(r.account.name))}</div>
              <div>
                <strong style="font-size:14.5px;">${esc(r.account.name)}</strong>
                <div class="muted">${esc(r.account.role)} • ${esc(r.account.subject)}</div>
              </div>
            </div>
            <span class="badge ${r.payrollBadge.cls}">${r.payrollBadge.shortLabel}</span>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; font-size:12.5px;">
            <span>Đi làm: <strong>${r.totalSessions} buổi</strong> (${r.lateCount} muộn)</span>
            <span class="badge ${r.rating.cls}">${r.rating.label}</span>
          </div>

          <div class="mini-bar-wrap">
            <div style="display:flex; justify-content:space-between; font-size:11.5px; color:var(--muted);">
              <span>📋 Checklist buổi trước</span>
              <strong>${esc(clText)}</strong>
            </div>
            <div class="mini-bar-track">
              <div class="mini-bar-fill" style="width:${barPct}%;"></div>
            </div>
          </div>

          <div class="rep-mcard-metrics">
            <div class="rep-mini-crit">
              <small>🧹 Vệ sinh lớp</small>
              ${getGradeChipHtml(r.letterHygiene)}
            </div>
            <div class="rep-mini-crit">
              <small>🎓 Hỗ trợ HV</small>
              ${getGradeChipHtml(r.letterStudent)}
            </div>
            <div class="rep-mini-crit">
              <small>🤝 Hỗ trợ GV</small>
              ${getGradeChipHtml(r.letterTeacher)}
            </div>
          </div>
          ${r.avgOverall != null ? `<div class="muted" style="text-align:right; margin-top:7px; font-size:11.5px;">Điểm TB tháng: <strong>${r.avgOverall}/4.0</strong> (${r.evalSessionCount} buổi được chấm)</div>` : ''}
        </div>
      `;
    }).join('');

    // 2. Bảng đầy đủ cho Màn hình lớn (PC / Tablet ngang)
    $('reportTableBody').innerHTML = report.rows.map((r) => {
      const clCell = r.checklistPct != null
        ? `
          <div><strong>${r.checklistPct}%</strong> <span class="muted">(${r.missingTaskCount} mục thiếu)</span></div>
          <div class="mini-bar-track" style="max-width:130px;"><div class="mini-bar-fill" style="width:${r.checklistPct}%;"></div></div>
        `
        : (r.exemptCount > 0 ? '<span class="badge badge-neutral">⏭️ Được miễn</span>' : '<span class="muted">—</span>');

      return `
        <tr>
          <td>
            <strong>${esc(r.account.name)}</strong>
            <div class="muted">${esc(r.account.phone)} • ${esc(r.account.role)} (${esc(r.account.subject)})</div>
          </td>
          <td>
            <div><strong>${r.totalSessions} buổi</strong> (${r.lateCount} muộn)</div>
            <div style="margin-top:3px;"><span class="badge ${r.rating.cls}">${r.rating.label}</span></div>
          </td>
          <td>${clCell}</td>
          <td>${getGradeChipHtml(r.letterHygiene)}</td>
          <td>${getGradeChipHtml(r.letterStudent)}</td>
          <td>${getGradeChipHtml(r.letterTeacher)}</td>
          <td>
            <span class="badge ${r.payrollBadge.cls}">${r.payrollBadge.shortLabel}</span>
            ${r.avgOverall != null ? `<div class="muted" style="margin-top:3px;">TB: <strong>${r.avgOverall}/4.0</strong></div>` : ''}
          </td>
        </tr>
      `;
    }).join('');
  }

  /* ==========================================================================
   * 7. QUẢN TRỊ VIÊN ADMIN: CHẤM ABCD, BÁO CÁO CHƯA LÀM, PHÂN QUYỀN & GPS 20M
   * ========================================================================== */
  function populateStaffFilters() {
    const accounts = Data.getAllMergedAccounts(state);
    const opts = ['<option value="">👤 Tất cả nhân viên</option>'].concat(
      accounts.map((a) => `<option value="${esc(Data.normalizePhone(a.phone))}">${esc(a.name)} (${esc(a.phone)})</option>`)
    ).join('');

    const cur1 = $('adminFilterStaff').value;
    const cur2 = $('missingFilterStaff').value;
    $('adminFilterStaff').innerHTML = opts;
    $('missingFilterStaff').innerHTML = opts;
    $('adminFilterStaff').value = cur1;
    $('missingFilterStaff').value = cur2;
  }

  function switchAdminSubtab(tabName) {
    activeAdminTab = tabName;
    document.querySelectorAll('.admin-subtab').forEach((b) => {
      b.classList.toggle('active', b.dataset.adminTab === tabName);
    });
    document.querySelectorAll('.admin-pane').forEach((p) => p.classList.remove('active'));
    const pane = $(`adminPane-${tabName}`);
    if (pane) pane.classList.add('active');
    renderAdminAll();
  }

  function renderAdminAll() {
    if (!isAdminUnlocked) return;
    renderAdminFeed();
    renderAdminChecklistAndPermissions();
    renderAdminSettings();
  }

  function renderAdminChecklistBox(c) {
    const cl = c.checklist;
    if (!cl || !cl.hasChecklist) {
      return `<div class="admin-cl-box"><span class="muted">📋 Lượt điểm danh cũ (trước khi áp dụng Checklist 15 mục)</span></div>`;
    }
    if (cl.exempt) {
      return `<div class="admin-cl-box"><span class="badge badge-early">⏭️ Nhân viên được Admin miễn tick Checklist</span></div>`;
    }
    if (cl.missingItems.length === 0) {
      return `
        <div class="admin-cl-box cl-ok">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <strong style="color:var(--emerald-dark);">✅ Checklist buổi trước: Hoàn thành đủ ${cl.doneCount}/${cl.totalCount} mục</strong>
            <button type="button" class="btn btn-ghost btn-xs" data-toggle-cl-detail="${esc(c.id)}">Xem chi tiết</button>
          </div>
          <div id="clDetail-${esc(c.id)}" class="missing-tags-wrap" style="display:none;">
            ${cl.doneItems.map((i) => `<span class="done-tag">✓ ${esc(i.label)}</span>`).join('')}
          </div>
        </div>
      `;
    }

    return `
      <div class="admin-cl-box cl-missing">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
          <strong style="color:#be123c;">⚠️ Đã làm ${cl.doneCount}/${cl.totalCount} • Chưa làm ${cl.missingItems.length} mục:</strong>
          ${cl.doneItems.length ? `<button type="button" class="btn btn-ghost btn-xs" data-toggle-cl-detail="${esc(c.id)}">Xem ${cl.doneCount} mục đã làm</button>` : ''}
        </div>
        <div class="missing-tags-wrap">
          ${cl.missingItems.map((i) => `<span class="missing-tag">❌ ${esc(i.label)}</span>`).join('')}
        </div>
        <div id="clDetail-${esc(c.id)}" class="missing-tags-wrap" style="display:none; padding-top:6px; border-top:1px dashed #fecdd3; margin-top:7px;">
          ${cl.doneItems.map((i) => `<span class="done-tag">✓ ${esc(i.label)}</span>`).join('')}
        </div>
      </div>
    `;
  }

  function renderAdminFeed() {
    if (!isAdminUnlocked) return;
    const fDate = $('adminFilterDate').value;
    const fStaff = $('adminFilterStaff').value;
    const fStatus = $('adminFilterStatus').value;

    const list = state.checkins.filter((c) => {
      if (fDate && c.date !== fDate) return false;
      if (fStaff && Data.normalizePhone(c.phone) !== fStaff) return false;
      if (fStatus === 'missing_cl') {
        return c.checklist && c.checklist.hasChecklist && !c.checklist.exempt && c.checklist.missingItems.length > 0;
      }
      if (fStatus === 'unrated') {
        return !Data.getSingleEvalSummary(state.evaluations[c.id]);
      }
      if (fStatus && c.status !== fStatus) return false;
      return true;
    });

    if (!list.length) {
      $('adminCheckinFeed').innerHTML = '<div class="empty">Không có lượt điểm danh nào khớp bộ lọc hiện tại.</div>';
      return;
    }

    $('adminCheckinFeed').innerHTML = list.map((c) => {
      const ev = state.evaluations[c.id] || {};
      const evSum = Data.getSingleEvalSummary(ev);
      const isAtCenter = String(c.locationText || '').includes('Đã đến 2KEDU');

      return `
        <div class="admin-eval-card">
          <div class="admin-eval-grid">
            <!-- BÊN TRÁI: THÔNG TIN CHẤM CÔNG + ẢNH + CHECKLIST CHƯA LÀM -->
            <div class="admin-checkin-side">
              <div class="admin-photo-row">
                <img class="admin-thumb" src="${esc(c.photoUrl)}" alt="Ảnh" data-photo-id="${esc(c.id)}" />
                <div>
                  <div class="item-head">
                    <div>
                      <strong style="font-size:15px;">${esc(c.name)}</strong>
                      <span class="muted">(${esc(c.phone)})</span>
                    </div>
                    ${getStatusBadge(c.status)}
                  </div>
                  <div class="muted">${esc(c.role)} • ${esc(c.subject)} • ${esc(c.age)}t</div>
                  <div style="font-size:13px; font-weight:700; margin-top:4px;">🕒 ${esc(c.date)} lúc ${esc(c.time)}</div>
                  <div class="muted" style="margin-top:2px; ${isAtCenter ? 'color:var(--emerald-dark); font-weight:700;' : ''}">
                    ${isAtCenter ? '✅' : '📍'} ${esc(c.locationText)}
                    ${c.mapsUrl ? ` • <a href="${esc(c.mapsUrl)}" target="_blank" style="color:var(--primary); font-weight:600;">Maps</a>` : ''}
                  </div>
                  ${c.cleanNote ? `<div class="muted" style="margin-top:3px;">📝 ${esc(c.cleanNote)}</div>` : ''}
                </div>
              </div>

              <div class="item-actions">
                <button type="button" class="mark-btn ${c.status === 'on_time' ? 'active-on_time' : ''}" data-mark-id="${esc(c.id)}" data-mark-status="on_time">✅ Đúng giờ</button>
                <button type="button" class="mark-btn ${c.status === 'late' ? 'active-late' : ''}" data-mark-id="${esc(c.id)}" data-mark-status="late">🔴 Đi muộn</button>
                <button type="button" class="mark-btn ${c.status === 'early' ? 'active-early' : ''}" data-mark-id="${esc(c.id)}" data-mark-status="early">🔵 Đi sớm</button>
                <button type="button" class="mark-btn" data-del-checkin="${esc(c.id)}" title="Xóa lượt này">🗑️</button>
              </div>

              ${renderAdminChecklistBox(c)}
            </div>

            <!-- BÊN PHẢI: ĐÁNH GIÁ NHÂN VIÊN TRONG NGÀY THEO ABCD -->
            <div class="abcd-panel">
              <div class="abcd-panel-head">
                <span class="abcd-panel-title">⭐ Đánh giá nhân viên (ABCD)</span>
                ${evSum
                  ? `<span class="badge ${evSum.badge.cls}">Tổng kết: Hạng ${evSum.grade} (${evSum.avg}đ)</span>`
                  : '<span class="badge badge-neutral">Chưa chấm</span>'}
              </div>

              ${Data.EVAL_CRITERIA.map((crit) => {
                const curGrade = ev[crit.key] || '';
                return `
                  <div class="abcd-crit-row">
                    <div class="abcd-crit-label">${crit.icon} ${esc(crit.label)}</div>
                    <div class="abcd-btn-group">
                      ${['A', 'B', 'C', 'D'].map((g) => `
                        <button
                          type="button"
                          class="abcd-btn ${curGrade === g ? 'active-' + g : ''}"
                          data-eval-id="${esc(c.id)}"
                          data-eval-key="${esc(crit.key)}"
                          data-eval-grade="${g}"
                        >${g}</button>
                      `).join('')}
                    </div>
                  </div>
                `;
              }).join('')}

              <div class="abcd-note-row">
                <input
                  type="text"
                  class="form-control"
                  id="evalComment-${esc(c.id)}"
                  value="${esc(ev.comment || '')}"
                  placeholder="Nhận xét nhanh của Admin..."
                />
                <button type="button" class="btn btn-primary btn-sm" data-save-eval-comment="${esc(c.id)}">💾 Lưu</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function handleAdminGradeTap(checkinId, critKey, gradeLetter) {
    if (!isAdminUnlocked) return;
    const rec = state.checkins.find((c) => c.id === checkinId);
    if (!rec) return;

    const existing = state.evaluations[checkinId] || {};
    // Bấm lại cùng chữ cái đang chọn sẽ bỏ chọn, bấm chữ khác sẽ cập nhật
    const nextVal = existing[critKey] === gradeLetter ? '' : gradeLetter;
    const commentInput = $(`evalComment-${checkinId}`);

    state.evaluations[checkinId] = Object.assign({}, existing, {
      [critKey]: nextVal,
      comment: commentInput ? commentInput.value.trim() : (existing.comment || ''),
      ym: String(rec.date || '').slice(0, 7),
      updatedAt: Date.now()
    });

    Data.save(state);
    renderAdminFeed();
    renderMyRecentFeed();
    renderReports();

    // Gom các thao tác bấm liên tiếp trong 1.2s để đồng bộ mượt lên Google Sheets
    clearTimeout(syncEvalTimer);
    const targetDate = rec.date;
    syncEvalTimer = setTimeout(async () => {
      try {
        await Data.syncEvaluationToCloud(state, targetDate);
      } catch (_) {}
    }, 1200);
  }

  async function handleSaveEvalComment(checkinId) {
    if (!isAdminUnlocked) return;
    const rec = state.checkins.find((c) => c.id === checkinId);
    if (!rec) return;
    const input = $(`evalComment-${checkinId}`);
    const comment = input ? input.value.trim() : '';

    const existing = state.evaluations[checkinId] || {};
    state.evaluations[checkinId] = Object.assign({}, existing, {
      comment,
      ym: String(rec.date || '').slice(0, 7),
      updatedAt: Date.now()
    });

    Data.save(state);
    renderAdminFeed();
    renderMyRecentFeed();
    renderReports();
    toast(`Đã lưu đánh giá cho ${rec.name}!`, 'success');

    try {
      await Data.syncEvaluationToCloud(state, rec.date);
    } catch (_) {}
  }

  function renderAdminChecklistAndPermissions() {
    if (!isAdminUnlocked) return;

    // 1. Báo cáo mục chưa làm
    const mDate = $('missingFilterDate').value;
    const mStaff = $('missingFilterStaff').value;
    const mRep = Data.buildMissingChecklistReport(state, mDate, mStaff);

    $('adminMissingSummaryStrip').innerHTML = `
      <div class="ms-pill-box">
        <strong style="color:var(--primary);">${mRep.checkedSessions}</strong>
        <span>Lượt khai Checklist</span>
      </div>
      <div class="ms-pill-box">
        <strong style="color:var(--emerald-dark);">${mRep.fullSessions}</strong>
        <span>Đủ 15/15 mục</span>
      </div>
      <div class="ms-pill-box">
        <strong style="color:var(--red);">${mRep.incompleteSessions}</strong>
        <span>Còn mục chưa làm</span>
      </div>
    `;

    if (mRep.topMissed.length > 0) {
      $('adminTopMissedBox').innerHTML = `
        <div class="admin-cl-box" style="background:#fffbeb; border-color:#fde68a;">
          <strong style="color:#92400e;">🔥 Các đầu việc nhân viên hay bỏ sót nhất:</strong>
          <div class="missing-tags-wrap">
            ${mRep.topMissed.map((t) => `<span class="missing-tag" style="border-color:#fcd34d; color:#92400e;">${esc(t.label)} (${t.count} lần)</span>`).join('')}
          </div>
        </div>
      `;
    } else {
      $('adminTopMissedBox').innerHTML = '';
    }

    if (!mRep.incompleteEntries.length) {
      $('adminMissingList').innerHTML = '<div class="empty">🎉 Không có lượt điểm danh nào bị thiếu mục Checklist trong bộ lọc này!</div>';
    } else {
      $('adminMissingList').innerHTML = mRep.incompleteEntries.map((item) => `
        <div class="missing-entry-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <div>
              <strong>${esc(item.name)}</strong> <span class="muted">(${esc(item.phone)} • ${esc(item.role)})</span>
              <div class="muted">🕒 ${esc(item.date)} lúc ${esc(item.time)}</div>
            </div>
            <span class="badge badge-late">Chưa làm ${item.missingItems.length}/${item.totalCount} mục</span>
          </div>
          <div class="missing-tags-wrap">
            ${item.missingItems.map((m) => `<span class="missing-tag">❌ ${esc(m.label)}</span>`).join('')}
          </div>
        </div>
      `).join('');
    }

    // 2. Phân quyền nhân viên Phải tick / Được bỏ qua
    const allStaff = Data.getAllMergedAccounts(state);
    if (!allStaff.length) {
      $('adminPermissionList').innerHTML = '<div class="empty">Chưa có nhân viên nào đăng ký.</div>';
      return;
    }

    $('adminPermissionList').innerHTML = allStaff.map((acc) => {
      const req = Data.isChecklistRequired(state, acc.phone);
      return `
        <div class="perm-item ${req ? 'is-required' : ''}">
          <div>
            <strong style="font-size:14px;">${esc(acc.name)}</strong>
            <div class="muted">${esc(acc.phone)} • ${esc(acc.role)} (${esc(acc.subject)})</div>
          </div>
          <button
            type="button"
            class="perm-toggle-btn ${req ? 'req' : 'skip'}"
            data-toggle-perm-phone="${esc(acc.phone)}"
          >
            ${req ? '📋 Phải tick' : '⏭️ Được bỏ qua'}
          </button>
        </div>
      `;
    }).join('');
  }

  async function toggleStaffChecklistPermission(phone) {
    if (!isAdminUnlocked) return;
    const current = Data.isChecklistRequired(state, phone);
    Data.setChecklistPermission(state, phone, !current);
    Data.save(state);
    renderAdminChecklistAndPermissions();
    renderChecklistUI();
    renderProfileUI();
    renderMembersTable();

    const acc = Data.getAllMergedAccounts(state).find((a) => Data.normalizePhone(a.phone) === Data.normalizePhone(phone));
    const who = acc ? acc.name : phone;
    toast(`Đã chuyển ${who} sang: ${!current ? 'Phải tick Checklist' : 'Được bỏ qua Checklist'}`, 'success');

    try {
      await Data.syncConfigToCloud(state);
    } catch (_) {}
  }

  async function setAllStaffChecklistPermission(required) {
    if (!isAdminUnlocked) return;
    state.config.defaultChecklistRequired = Boolean(required);
    Data.getAllMergedAccounts(state).forEach((acc) => {
      Data.setChecklistPermission(state, acc.phone, required);
    });
    state.config.updatedAt = Date.now();
    Data.save(state);
    renderAdminChecklistAndPermissions();
    renderChecklistUI();
    renderProfileUI();
    renderMembersTable();
    toast(required ? 'Đã đặt Bắt buộc tick Checklist cho tất cả nhân sự!' : 'Đã cho phép Bỏ qua Checklist cho tất cả nhân sự!', 'success');

    try {
      await Data.syncConfigToCloud(state);
    } catch (_) {}
  }

  function renderAdminSettings() {
    if (!isAdminUnlocked) return;
    $('sheetsUrlInput').value = state.sheetsUrl || '';
    updateSyncStatusUI();

    const center = Data.resolveCenterCoords(state);
    if (!$('centerLatInput').value || document.activeElement !== $('centerLatInput')) {
      $('centerLatInput').value = center.lat;
    }
    if (!$('centerLngInput').value || document.activeElement !== $('centerLngInput')) {
      $('centerLngInput').value = center.lng;
    }

    const srcLabel = center.source === 'pinned'
      ? '📌 Đã ghim chính thức bởi Admin'
      : (center.source === 'auto' ? '🤖 Tự động nhận diện từ tọa độ nhân sự đã điểm danh' : '⚙️ Tọa độ mặc định (hãy bấm Ghim vị trí 2KEDU)');

    let myDistHtml = '';
    if (currentGps) {
      const d = TM.haversineMeters(currentGps.lat, currentGps.lng, center.lat, center.lng);
      myDistHtml = `<div style="margin-top:4px;">Khoảng cách từ máy bạn hiện tại: <strong>${d}m</strong> (${d <= 20 ? '<span style="color:var(--emerald-dark); font-weight:700;">✅ Đã đến 2KEDU</span>' : 'Ngoài bán kính 20m'})</div>`;
    }

    $('adminCenterStatusBox').innerHTML = `
      <div><strong>${srcLabel}</strong></div>
      <div class="muted" style="margin-top:3px;">Tọa độ gốc 2KEDU: <strong>${center.lat}, ${center.lng}</strong> • Bán kính tự nhận "Đã đến 2KEDU": <strong>&le; 20m</strong></div>
      ${myDistHtml}
    `;

    // Đổ danh sách các lượt chấm công có tọa độ thật để Admin có thể chọn làm gốc 1 chạm
    const withCoords = state.checkins.filter((c) => typeof c.lat === 'number' && typeof c.lng === 'number' && !isNaN(c.lat)).slice(0, 15);
    $('selectCheckinCoords').innerHTML = ['<option value="">📌 Hoặc chọn tọa độ từ lượt chấm công có sẵn...</option>'].concat(
      withCoords.map((c) => `<option value="${c.lat},${c.lng}">${esc(c.name)} • ${esc(c.date)} ${esc(c.time)} (${c.lat}, ${c.lng})</option>`)
    ).join('');
  }

  async function save2KEduCoords(lat, lng) {
    if (!isAdminUnlocked) return;
    const nLat = Number(parseFloat(lat).toFixed(6));
    const nLng = Number(parseFloat(lng).toFixed(6));
    if (isNaN(nLat) || isNaN(nLng)) {
      toast('Tọa độ Vĩ độ / Kinh độ không hợp lệ!', 'error');
      return;
    }
    state.config.centerLat = nLat;
    state.config.centerLng = nLng;
    state.config.centerPinned = true;
    state.config.radiusMeters = 20;
    state.config.updatedAt = Date.now();
    Data.save(state);

    if (currentGps) {
      currentGps = TM.applyCenterProximity(currentGps, Data.resolveCenterCoords(state));
      renderGpsUI();
    }
    renderAdminSettings();
    toast(`Đã lưu tọa độ gốc 2KEDU (${nLat}, ${nLng})! Dưới 20m sẽ hiện "Đã đến 2KEDU".`, 'success');

    try {
      await Data.syncConfigToCloud(state);
    } catch (_) {}
  }

  async function markCheckinStatus(id, status) {
    if (!isAdminUnlocked) {
      toast('Bạn cần đăng nhập quyền Admin!', 'error');
      return;
    }
    const target = state.checkins.find((c) => c.id === id);
    if (!target) return;
    target.status = status;
    Data.save(state);

    if (state.sheetsUrl) {
      try {
        await Data.pushToGoogleSheets(state.sheetsUrl, 'update_status', { id, status });
      } catch (_) {}
    }

    renderAdminFeed();
    renderMyRecentFeed();
    renderReports();
    const label = status === 'late' ? 'Đi muộn' : (status === 'early' ? 'Đi sớm' : 'Đúng giờ');
    toast(`Đã đánh dấu "${label}" cho ${target.name}`, 'success');
  }

  function renderMembersTable() {
    const all = Data.getAllMergedAccounts(state);
    if (!all.length) {
      $('membersTableBody').innerHTML = '<tr><td colspan="4" class="empty">Chưa có thành viên nào.</td></tr>';
      return;
    }
    $('membersTableBody').innerHTML = all.map((a) => {
      const req = Data.isChecklistRequired(state, a.phone);
      return `
        <tr>
          <td>
            <strong>${esc(a.name)}</strong>
            <div class="muted">${esc(a.phone)}</div>
          </td>
          <td>
            ${esc(a.role)}
            <div class="muted">${esc(a.subject)}</div>
          </td>
          <td>
            <span class="badge ${req ? 'badge-early' : 'badge-neutral'}">${req ? '📋 Phải tick' : '⏭️ Được bỏ qua'}</span>
          </td>
          <td>${esc(a.age)}</td>
        </tr>
      `;
    }).join('');
  }

  /* ==========================================================================
   * 8. ĐIỀU HƯỚNG MÀN HÌNH & SỰ KIỆN TƯƠNG TÁC
   * ========================================================================== */
  function switchScreen(name) {
    if (name !== 'camera') TM.stopCamera($('tmVideo'));
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    document.querySelectorAll('.bnav-btn').forEach((b) => b.classList.remove('active'));
    $(`screen-${name}`).classList.add('active');
    const activeBtn = document.querySelector(`.bnav-btn[data-screen="${name}"]`);
    if (activeBtn) activeBtn.classList.add('active');

    const titles = {
      camera: 'Điểm danh & Checklist',
      reports: 'Huy hiệu & Lương ABCD',
      admin: 'Quản trị viên 2KEDU',
      profile: 'Hồ sơ & Nhân sự'
    };
    $('topSubTitle').textContent = titles[name] || 'ILove2KEDU';
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (name === 'camera') {
      renderChecklistUI();
      renderMyRecentFeed();
    }
    if (name === 'reports') {
      renderReports();
      syncFromCloud(false);
    }
    if (name === 'admin') {
      updateSyncStatusUI();
      if (isAdminUnlocked) {
        $('adminLockBox').style.display = 'none';
        $('adminContent').style.display = 'block';
        renderAdminAll();
        syncFromCloud(false);
      } else {
        $('adminLockBox').style.display = 'block';
        $('adminContent').style.display = 'none';
        $('adminPinField').value = '';
      }
    }
    if (name === 'profile') {
      renderProfileUI();
      renderMembersTable();
    }
  }

  function bindEvents() {
    // Auth Tabs
    $('tabRegisterBtn').addEventListener('click', () => {
      $('tabRegisterBtn').classList.add('active');
      $('tabLoginBtn').classList.remove('active');
      $('registerForm').style.display = 'block';
      $('loginForm').style.display = 'none';
    });
    $('tabLoginBtn').addEventListener('click', () => {
      $('tabLoginBtn').classList.add('active');
      $('tabRegisterBtn').classList.remove('active');
      $('loginForm').style.display = 'block';
      $('registerForm').style.display = 'none';
    });

    // Register
    $('registerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const phone = Data.normalizePhone($('regPhone').value);
      const name = $('regName').value.trim();
      const role = $('regRole').value.trim();
      const subject = $('regSubject').value.trim();
      const age = parseInt($('regAge').value, 10);

      if (phone.length < 9) {
        toast('Số điện thoại cần ít nhất 9 chữ số!', 'error');
        return;
      }

      const acc = { phone, name, role, subject, age };
      const idx = state.accounts.findIndex((a) => Data.normalizePhone(a.phone) === phone);
      if (idx >= 0) state.accounts[idx] = acc;
      else state.accounts.unshift(acc);

      state.currentPhone = phone;
      Data.save(state);
      if (state.sheetsUrl) {
        try {
          await Data.pushToGoogleSheets(state.sheetsUrl, 'register_account', { account: acc });
        } catch (_) {}
      }
      toast(`Chào mừng ${name} đến với ILove2KEDU!`, 'success');
      enterApp();
    });

    // Login
    $('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const phone = Data.normalizePhone($('loginPhone').value);
      let all = Data.getAllMergedAccounts(state);
      let found = all.find((a) => Data.normalizePhone(a.phone) === phone);
      if (!found && state.sheetsUrl) {
        await syncFromCloud(false);
        all = Data.getAllMergedAccounts(state);
        found = all.find((a) => Data.normalizePhone(a.phone) === phone);
      }
      if (!found) {
        toast('SĐT chưa đăng ký! Hãy chọn tab "Tạo tài khoản".', 'error');
        return;
      }
      state.currentPhone = found.phone;
      Data.save(state);
      toast(`Xin chào ${found.name}!`, 'success');
      enterApp();
    });

    $('quickAccountChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-quick-phone]');
      if (!btn) return;
      state.currentPhone = btn.dataset.quickPhone;
      Data.save(state);
      enterApp();
    });

    const lockAdminSession = () => {
      isAdminUnlocked = false;
      $('adminContent').style.display = 'none';
      $('adminLockBox').style.display = 'block';
      $('adminPinField').value = '';
    };

    $('btnSwitchAccount').addEventListener('click', () => {
      lockAdminSession();
      showAuthScreen();
    });
    $('btnLogout').addEventListener('click', () => {
      lockAdminSession();
      state.currentPhone = '';
      Data.save(state);
      showAuthScreen();
    });
    $('btnEditMyProfile').addEventListener('click', () => switchScreen('profile'));

    // Bottom Navigation
    document.querySelectorAll('.bnav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchScreen(btn.dataset.screen));
    });

    // Camera & GPS
    $('btnRefreshGps').addEventListener('click', refreshGPS);
    $('btnRefreshGpsTop').addEventListener('click', refreshGPS);
    $('btnShutter').addEventListener('click', handleShutterClick);
    $('btnFlipCam').addEventListener('click', async () => {
      try {
        await TM.flipCamera($('tmVideo'));
      } catch (err) {
        toast(err.message, 'warning');
      }
    });
    $('btnFileCam').addEventListener('click', () => $('tmFileInput').click());
    $('tmFileInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const photoUrl = await TM.captureFromFile(file, $('tmCanvas'), getLiveTimestampInfo());
        showCapturedPreview(photoUrl);
        toast('Đã đóng dấu Timemark lên ảnh!', 'success');
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        e.target.value = '';
      }
    });
    $('btnRetake').addEventListener('click', () => {
      resetCameraToIdle();
      handleShutterClick();
    });
    $('btnSubmitPhoto').addEventListener('click', handlePressCheckinBtn);

    // Checklist Interactions
    $('btnHomeToggleAllChecklist').addEventListener('click', toggleAllChecklist);
    $('btnModalToggleAllChecklist').addEventListener('click', toggleAllChecklist);
    $('btnShowOptionalChecklist').addEventListener('click', () => {
      optionalChecklistOpened = true;
      renderChecklistUI();
    });
    $('btnCloseChecklistModal').addEventListener('click', () => {
      $('checklistModal').classList.remove('open');
    });
    $('checklistModal').addEventListener('click', (e) => {
      if (e.target === $('checklistModal')) $('checklistModal').classList.remove('open');
    });
    $('btnConfirmChecklistAndSend').addEventListener('click', () => {
      executeCheckinSubmit(false);
    });

    // Reports & Badges
    $('repModeMonth').addEventListener('click', () => {
      reportMode = 'month';
      $('repModeMonth').classList.add('active');
      $('repModeWeek').classList.remove('active');
      $('repMonthInput').style.display = 'inline-block';
      $('repWeekInput').style.display = 'none';
      renderReports();
    });
    $('repModeWeek').addEventListener('click', () => {
      reportMode = 'week';
      $('repModeWeek').classList.add('active');
      $('repModeMonth').classList.remove('active');
      $('repWeekInput').style.display = 'inline-block';
      $('repMonthInput').style.display = 'none';
      renderReports();
    });
    $('repWeekInput').addEventListener('change', renderReports);
    $('repMonthInput').addEventListener('change', renderReports);
    $('repScopeSelect').addEventListener('change', renderReports);
    $('repSearchInput').addEventListener('input', renderReports);
    $('btnExportReportExcel').addEventListener('click', () => {
      const w = $('repWeekInput').value;
      const m = $('repMonthInput').value;
      const report = Data.buildReport(state, reportMode, w, m, $('repScopeSelect').value, $('repSearchInput').value);
      Data.exportReportExcel(report, reportMode === 'week' ? w : m);
      toast('Đã tải xuống file Excel chốt lương & Huy hiệu ABCD!', 'success');
    });

    $('btnSyncReports').addEventListener('click', () => syncFromCloud(true));
    $('btnAdminSyncNow').addEventListener('click', () => syncFromCloud(true));
    $('btnCopyShareLink').addEventListener('click', async () => {
      if (!state.sheetsUrl) return;
      const base = window.location.origin + window.location.pathname;
      const shareUrl = `${base}?api=${encodeURIComponent(state.sheetsUrl)}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        toast('Đã copy link gửi cho nhân viên 2KEDU!', 'success');
      } catch (_) {
        window.prompt('Copy link gửi nhân viên:', shareUrl);
      }
    });

    // Admin Login & Subtabs
    $('adminLoginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inputVal = $('adminPinField').value;
      const ok = await Data.verifyAdminPassword(inputVal);
      $('adminPinField').value = '';
      if (ok) {
        isAdminUnlocked = true;
        $('adminLockBox').style.display = 'none';
        $('adminContent').style.display = 'block';
        populateStaffFilters();
        renderAdminAll();
        syncFromCloud(false);
        toast('Mở khóa Quản trị viên thành công!', 'success');
      } else {
        toast('Mật khẩu Admin không chính xác!', 'error');
      }
    });

    $('btnLockAdmin').addEventListener('click', () => {
      lockAdminSession();
      toast('Đã khóa phiên Quản trị viên.', 'info');
    });

    document.querySelectorAll('.admin-subtab').forEach((btn) => {
      btn.addEventListener('click', () => switchAdminSubtab(btn.dataset.adminTab));
    });

    // Admin Filters
    $('adminFilterDate').addEventListener('change', renderAdminFeed);
    $('adminFilterStaff').addEventListener('change', renderAdminFeed);
    $('adminFilterStatus').addEventListener('change', renderAdminFeed);
    $('btnAdminClearFilter').addEventListener('click', () => {
      $('adminFilterDate').value = '';
      $('adminFilterStaff').value = '';
      $('adminFilterStatus').value = '';
      renderAdminFeed();
    });

    $('missingFilterDate').addEventListener('change', renderAdminChecklistAndPermissions);
    $('missingFilterStaff').addEventListener('change', renderAdminChecklistAndPermissions);
    $('btnClearMissingFilter').addEventListener('click', () => {
      $('missingFilterDate').value = '';
      $('missingFilterStaff').value = '';
      renderAdminChecklistAndPermissions();
    });

    $('btnAllRequireChecklist').addEventListener('click', () => setAllStaffChecklistPermission(true));
    $('btnAllSkipChecklist').addEventListener('click', () => setAllStaffChecklistPermission(false));

    // Admin 20m GPS Coords & Sheets Settings
    $('btnPinCurrentAs2KEdu').addEventListener('click', async () => {
      if (!isAdminUnlocked) return;
      toast('Đang lấy tọa độ GPS chính xác nơi bạn đứng...', 'info');
      await refreshGPS();
      if (currentGps) {
        await save2KEduCoords(currentGps.lat, currentGps.lng);
      }
    });

    $('selectCheckinCoords').addEventListener('change', async (e) => {
      const val = e.target.value;
      if (!val) return;
      const parts = val.split(',');
      if (parts.length === 2) {
        $('centerLatInput').value = parts[0];
        $('centerLngInput').value = parts[1];
        await save2KEduCoords(parts[0], parts[1]);
      }
      e.target.value = '';
    });

    $('btnSaveCenterCoords').addEventListener('click', () => {
      save2KEduCoords($('centerLatInput').value, $('centerLngInput').value);
    });

    $('btnSaveSheetsUrl').addEventListener('click', async () => {
      if (!isAdminUnlocked) return;
      state.sheetsUrl = $('sheetsUrlInput').value.trim();
      Data.save(state);
      updateSyncStatusUI();
      if (state.sheetsUrl) {
        toast('Đang đồng bộ dữ liệu từ Google Sheets...', 'info');
        await syncFromCloud(true);
      } else {
        toast('Đã ngắt liên kết Google Sheets.', 'info');
      }
    });

    // Profile Update
    $('editProfileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = getCurrentUser();
      if (!user) return;
      const updated = {
        phone: Data.normalizePhone(user.phone),
        name: $('profName').value.trim(),
        role: $('profRole').value.trim(),
        subject: $('profSubject').value.trim(),
        age: parseInt($('profAge').value, 10) || user.age || 22
      };
      const idx = state.accounts.findIndex((a) => Data.normalizePhone(a.phone) === updated.phone);
      if (idx >= 0) state.accounts[idx] = updated;
      else state.accounts.unshift(updated);

      Data.save(state);
      if (state.sheetsUrl) {
        try {
          await Data.pushToGoogleSheets(state.sheetsUrl, 'register_account', { account: updated });
        } catch (_) {}
      }
      $('topUserName').textContent = updated.name;
      $('topUserAvatar').textContent = getInitials(updated.name);
      $('homeUserName').textContent = updated.name;
      $('homeRoleSub').textContent = `${updated.role} • ${updated.subject}`;
      renderProfileUI();
      renderMembersTable();
      renderReports();
      toast('Đã lưu thông tin cá nhân!', 'success');
    });

    // Delegated Clicks (Checklist toggle, ABCD grading, Mark status, Delete, Lightbox)
    document.body.addEventListener('click', async (e) => {
      const clItem = e.target.closest('[data-cl-toggle]');
      if (clItem) {
        toggleChecklistItem(clItem.dataset.clToggle);
        return;
      }

      const evalBtn = e.target.closest('[data-eval-id]');
      if (evalBtn) {
        handleAdminGradeTap(evalBtn.dataset.evalId, evalBtn.dataset.evalKey, evalBtn.dataset.evalGrade);
        return;
      }

      const saveCommentBtn = e.target.closest('[data-save-eval-comment]');
      if (saveCommentBtn) {
        handleSaveEvalComment(saveCommentBtn.dataset.saveEvalComment);
        return;
      }

      const toggleClDetailBtn = e.target.closest('[data-toggle-cl-detail]');
      if (toggleClDetailBtn) {
        const box = $(`clDetail-${toggleClDetailBtn.dataset.toggleClDetail}`);
        if (box) {
          box.style.display = box.style.display === 'none' ? 'flex' : 'none';
        }
        return;
      }

      const permBtn = e.target.closest('[data-toggle-perm-phone]');
      if (permBtn) {
        toggleStaffChecklistPermission(permBtn.dataset.togglePermPhone);
        return;
      }

      const markBtn = e.target.closest('[data-mark-id]');
      if (markBtn) {
        markCheckinStatus(markBtn.dataset.markId, markBtn.dataset.markStatus);
        return;
      }

      const delBtn = e.target.closest('[data-del-checkin]');
      if (delBtn) {
        if (!isAdminUnlocked) return;
        if (!window.confirm('Xóa lượt chấm công này?')) return;
        const delId = delBtn.dataset.delCheckin;
        state.checkins = state.checkins.filter((c) => c.id !== delId);
        Data.save(state);
        if (state.sheetsUrl) {
          try {
            await Data.pushToGoogleSheets(state.sheetsUrl, 'delete_checkin', { id: delId });
          } catch (_) {}
        }
        renderAdminAll();
        renderMyRecentFeed();
        renderReports();
        toast('Đã xóa lượt chấm công.', 'info');
        return;
      }

      const photoEl = e.target.closest('[data-photo-id]');
      if (photoEl) {
        const rec = state.checkins.find((c) => c.id === photoEl.dataset.photoId);
        if (!rec) return;
        const ev = state.evaluations[rec.id];
        const evSum = Data.getSingleEvalSummary(ev);
        $('photoModalTitle').textContent = `${rec.name} • ${rec.date} ${rec.time}`;
        $('photoModalImg').src = rec.photoUrl;
        $('photoModalInfo').innerHTML = `
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
            ${getStatusBadge(rec.status)}
            ${renderChecklistMiniTag(rec)}
            ${evSum ? `<span class="badge ${evSum.badge.cls}">⭐ Hạng ${evSum.grade} (${evSum.avg}đ)</span>` : ''}
          </div>
          <div>${esc(rec.role)} • Môn: ${esc(rec.subject)} • 📍 <strong>${esc(rec.locationText)}</strong>
          ${rec.mapsUrl ? ` • <a href="${esc(rec.mapsUrl)}" target="_blank" style="color:var(--primary); font-weight:700;">Google Maps</a>` : ''}</div>
          ${rec.cleanNote ? `<div style="margin-top:4px;">📝 ${esc(rec.cleanNote)}</div>` : ''}
        `;
        $('photoModal').classList.add('open');
      }
    });

    $('btnClosePhotoModal').addEventListener('click', () => $('photoModal').classList.remove('open'));
    $('photoModal').addEventListener('click', (e) => {
      if (e.target === $('photoModal')) $('photoModal').classList.remove('open');
    });
  }

  function init() {
    const now = new Date();
    $('repWeekInput').value = Data.getISOWeekString(now);
    $('repMonthInput').value = Data.formatYM(now);
    $('adminPinField').value = '';

    startTimemarkClock();
    bindEvents();

    if (getCurrentUser()) {
      enterApp();
    } else {
      showAuthScreen();
      syncFromCloud(false);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
