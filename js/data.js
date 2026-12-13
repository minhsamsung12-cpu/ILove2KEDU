/**
 * Data Store, Checklist 15 mục, Đánh giá ABCD & Báo cáo Huy hiệu Lương cho ILove2KEDU v2.0
 * Giữ nguyên 100% tương thích dữ liệu & liên kết Google Sheets cũ (ilove2kedu_app_state_v3)
 */
window.ILoveData = (function () {
  const STORAGE_KEY = 'ilove2kedu_app_state_v3';
  // URL Google Apps Script chung của trung tâm 2KEDU (giữ nguyên liên kết dữ liệu cũ)
  const DEFAULT_SHEETS_URL = 'https://script.google.com/macros/s/AKfycby5WUgXppZ6CxhE7atYujAJiTqNV5_2Li_ifIv4a6xza583ZB_iEucXi1Oqw5dRDqLI7g/exec';
  // SHA-256 của mật khẩu Admin bảo mật (không lưu dạng chữ thường trong mã nguồn)
  const ADMIN_PASS_HASH = '62b3f3d4be6e3fac7be3fe4f699b24446204be23cd13479c8546a148356ef4d9';

  const META_CONFIG_ID = '__2K_CONFIG__';
  const META_EVAL_PREFIX = '__2K_EVALS_';

  const DEFAULT_CENTER = {
    lat: 21.028511,
    lng: 105.804817,
    radiusMeters: 20
  };

  /**
   * 15 mục "Checklist: Buổi trước bạn đã?" chia 3 nhóm trực quan trên điện thoại
   */
  const CHECKLIST_GROUPS = [
    { id: 'study', icon: '📚', title: 'Học tập & Báo cáo', color: 'blue' },
    { id: 'hygiene', icon: '🧹', title: 'Vệ sinh & Trật tự lớp', color: 'emerald' },
    { id: 'safety', icon: '🔒', title: 'An toàn khi ra về', color: 'rose' }
  ];

  const CHECKLIST_ITEMS = [
    // Nhóm 1: Học tập & Báo cáo (5 mục)
    { bit: 0, id: 'check_hw', group: 'study', label: 'Kiểm tra BTVN' },
    { bit: 1, id: 'check_notebook', group: 'study', label: 'Kiểm tra vở' },
    { bit: 2, id: 'session_report', group: 'study', label: 'Làm báo cáo buổi học' },
    { bit: 3, id: 'remind_hw_before', group: 'study', label: 'Nhắc BTVN trước buổi học' },
    { bit: 4, id: 'remind_hw_after', group: 'study', label: 'Nhắc BTVN sau buổi học' },

    // Nhóm 2: Vệ sinh & Trật tự lớp (7 mục)
    { bit: 5, id: 'arrange_bikes', group: 'hygiene', label: 'Sắp xếp xe' },
    { bit: 6, id: 'slippers_rack', group: 'hygiene', label: 'Nhắc để dép lên kệ' },
    { bit: 7, id: 'sweep_class', group: 'hygiene', label: 'Quét dọn lớp' },
    { bit: 8, id: 'arrange_desks', group: 'hygiene', label: 'Kê lại bàn ghế' },
    { bit: 9, id: 'empty_trash', group: 'hygiene', label: 'Vứt rác' },
    { bit: 10, id: 'clean_board', group: 'hygiene', label: 'Lau bảng trước và sau buổi học' },
    { bit: 11, id: 'wash_rag', group: 'hygiene', label: 'Giặt giẻ trước và sau buổi học' },

    // Nhóm 3: An toàn khi ra về (3 mục)
    { bit: 12, id: 'turn_off_power', group: 'safety', label: 'Tắt thiết bị điện' },
    { bit: 13, id: 'close_gate', group: 'safety', label: 'Đóng cổng' },
    { bit: 14, id: 'close_door', group: 'safety', label: 'Đóng cửa khi ra về' }
  ];

  const FULL_CHECKLIST_MASK = (1 << CHECKLIST_ITEMS.length) - 1; // 32767

  /**
   * 3 tiêu chí Admin đánh giá nhân viên trong ngày theo thang ABCD
   */
  const EVAL_CRITERIA = [
    { key: 'hygiene', icon: '🧹', label: 'Đánh giá vệ sinh lớp học trong ngày', shortLabel: 'Vệ sinh lớp' },
    { key: 'studentSupport', icon: '🎓', label: 'Hỗ trợ học viên', shortLabel: 'Hỗ trợ HV' },
    { key: 'teacherSupport', icon: '🤝', label: 'Hỗ trợ giáo viên', shortLabel: 'Hỗ trợ GV' }
  ];

  const GRADE_POINTS = { A: 4, B: 3, C: 2, D: 1 };

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function normalizePhone(phone) {
    let digits = String(phone || '').replace(/[^\d]/g, '').trim();
    if (digits.startsWith('84') && digits.length === 11) {
      digits = '0' + digits.slice(2);
    } else if (digits.length === 9 && /^[35789]/.test(digits)) {
      digits = '0' + digits;
    }
    return digits;
  }

  function formatYMD(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function formatYM(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  }

  function formatHMS(d) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  async function verifyAdminPassword(input) {
    const clean = String(input || '').trim();
    if (!clean) return false;
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(clean));
      const hex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      return hex === ADMIN_PASS_HASH;
    }
    return btoa(clean) === 'MmtlZHVAMQ==';
  }

  function getISOWeekString(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${d.getUTCFullYear()}-W${pad(weekNo)}`;
  }

  function getWeekRange(weekStr) {
    const match = String(weekStr || '').match(/^(\d{4})-W(\d{2})$/);
    if (!match) {
      return getWeekRange(getISOWeekString(new Date()));
    }
    const year = parseInt(match[1], 10);
    const week = parseInt(match[2], 10);
    const simple = new Date(Date.UTC(year, 0, 1 + (week - 1) * 7));
    const dow = simple.getUTCDay();
    const monday = new Date(simple);
    if (dow <= 4) monday.setUTCDate(simple.getUTCDate() - (dow === 0 ? 6 : dow - 1));
    else monday.setUTCDate(simple.getUTCDate() + 8 - dow);

    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);

    const startYMD = `${monday.getUTCFullYear()}-${pad(monday.getUTCMonth() + 1)}-${pad(monday.getUTCDate())}`;
    const endYMD = `${sunday.getUTCFullYear()}-${pad(sunday.getUTCMonth() + 1)}-${pad(sunday.getUTCDate())}`;
    return {
      startYMD,
      endYMD,
      label: `Tuần ${week}/${year} (${startYMD.slice(8)}/${startYMD.slice(5, 7)} – ${endYMD.slice(8)}/${endYMD.slice(5, 7)})`
    };
  }

  function isDateInPeriod(dateYMD, mode, weekStr, monthStr) {
    if (!dateYMD) return false;
    if (mode === 'week') {
      const range = getWeekRange(weekStr);
      return dateYMD >= range.startYMD && dateYMD <= range.endYMD;
    }
    return String(dateYMD).startsWith(monthStr);
  }

  /* ==========================================================================
   * CHECKLIST BITMASK & MÃ HÓA TƯƠNG THÍCH CỘT GHI CHÚ GOOGLE SHEETS CŨ
   * ========================================================================== */
  function idsToBitmask(checkedIds) {
    const set = new Set(checkedIds || []);
    let mask = 0;
    CHECKLIST_ITEMS.forEach((item) => {
      if (set.has(item.id)) mask |= (1 << item.bit);
    });
    return mask;
  }

  function bitmaskToDetail(mask, exempt) {
    if (exempt) {
      return {
        hasChecklist: true,
        exempt: true,
        mask: 0,
        doneCount: 0,
        totalCount: CHECKLIST_ITEMS.length,
        pct: 100,
        doneItems: [],
        missingItems: []
      };
    }
    const safeMask = Number(mask) || 0;
    const doneItems = [];
    const missingItems = [];
    CHECKLIST_ITEMS.forEach((item) => {
      if ((safeMask & (1 << item.bit)) !== 0) doneItems.push(item);
      else missingItems.push(item);
    });
    const totalCount = CHECKLIST_ITEMS.length;
    const doneCount = doneItems.length;
    const pct = Math.round((doneCount / totalCount) * 100);
    return {
      hasChecklist: true,
      exempt: false,
      mask: safeMask,
      doneCount,
      totalCount,
      pct,
      doneItems,
      missingItems
    };
  }

  /**
   * Ghép thông tin Checklist dễ đọc cho file Excel/Google Sheet cũ + mã compact {#2K:...}
   */
  function encodeNoteWithChecklist(userNote, checkedIds, exempt) {
    const clean = String(userNote || '').trim();
    if (exempt) {
      const meta = JSON.stringify({ ex: 1 });
      const human = '[Checklist: Được miễn]';
      return `${clean ? clean + ' | ' : ''}${human} {#2K:${meta}}`;
    }
    const mask = idsToBitmask(checkedIds);
    const detail = bitmaskToDetail(mask, false);
    const missingNames = detail.missingItems.map((i) => i.label);
    const human = missingNames.length === 0
      ? `[Checklist: Đủ ${detail.doneCount}/${detail.totalCount}]`
      : `[Checklist: ${detail.doneCount}/${detail.totalCount} - Chưa làm: ${missingNames.join(', ')}]`;
    const meta = JSON.stringify({ cl: mask });
    return `${clean ? clean + ' | ' : ''}${human} {#2K:${meta}}`;
  }

  /**
   * Tách ghi chú gốc của nhân viên và khôi phục chi tiết 15 mục Checklist từ dữ liệu Google Sheet
   */
  function parseNoteAndChecklist(rawNote) {
    const str = String(rawNote || '');
    const tagIdx = str.lastIndexOf('{#2K:');
    if (tagIdx === -1) {
      return {
        cleanNote: str.trim(),
        checklist: {
          hasChecklist: false,
          exempt: false,
          mask: 0,
          doneCount: 0,
          totalCount: CHECKLIST_ITEMS.length,
          pct: null,
          doneItems: [],
          missingItems: []
        }
      };
    }

    const endIdx = str.lastIndexOf('}');
    let parsedMeta = null;
    if (endIdx > tagIdx) {
      try {
        parsedMeta = JSON.parse(str.slice(tagIdx + 5, endIdx));
      } catch (_) {}
    }

    let before = str.slice(0, tagIdx).trim();
    // Gỡ phần tóm tắt tự động "[Checklist: ...]" để không bị lặp trên giao diện web
    before = before.replace(/\s*\|\s*\[Checklist:[^\]]*\]\s*$/, '').replace(/^\[Checklist:[^\]]*\]\s*$/, '').trim();

    if (parsedMeta && parsedMeta.ex === 1) {
      return {
        cleanNote: before,
        checklist: bitmaskToDetail(0, true)
      };
    }
    if (parsedMeta && typeof parsedMeta.cl === 'number') {
      return {
        cleanNote: before,
        checklist: bitmaskToDetail(parsedMeta.cl, false)
      };
    }

    return {
      cleanNote: before,
      checklist: {
        hasChecklist: false,
        exempt: false,
        mask: 0,
        doneCount: 0,
        totalCount: CHECKLIST_ITEMS.length,
        pct: null,
        doneItems: [],
        missingItems: []
      }
    };
  }

  function hydrateCheckin(raw) {
    const copy = Object.assign({}, raw);
    const parsed = parseNoteAndChecklist(copy.rawNote != null ? copy.rawNote : copy.note);
    copy.rawNote = copy.rawNote != null ? copy.rawNote : (copy.note || '');
    copy.cleanNote = parsed.cleanNote;
    copy.checklist = parsed.checklist;
    return copy;
  }

  /* ==========================================================================
   * ĐÁNH GIÁ ABCD & HUY HIỆU CUỐI THÁNG TRẢ LƯƠNG
   * ========================================================================== */
  function scoreToGradeLetter(score) {
    if (score == null || isNaN(score)) return '—';
    if (score >= 3.6) return 'A';
    if (score >= 2.8) return 'B';
    if (score >= 2.0) return 'C';
    return 'D';
  }

  function getPayrollBadge(avgScore, evalCount) {
    if (!evalCount || avgScore == null || isNaN(avgScore)) {
      return {
        grade: '—',
        title: 'Chưa chấm ABCD',
        label: '⏳ Chưa đánh giá',
        shortLabel: '⏳ Chưa chấm',
        cls: 'badge-neutral',
        cardCls: 'rank-card-none',
        icon: '⏳',
        desc: 'Chờ Admin chấm điểm ABCD'
      };
    }
    if (avgScore >= 3.6) {
      return {
        grade: 'A',
        title: 'Kim Cương Xuất Sắc',
        label: '💎 Hạng A • Kim Cương Xuất Sắc',
        shortLabel: '💎 Hạng A • Kim Cương',
        cls: 'badge-rank-a',
        cardCls: 'rank-card-a',
        icon: '💎',
        desc: 'Thưởng tối đa • Điểm TB ≥ 3.6'
      };
    }
    if (avgScore >= 2.8) {
      return {
        grade: 'B',
        title: 'Ngôi Sao Tận Tâm',
        label: '🥇 Hạng B • Ngôi Sao Tận Tâm',
        shortLabel: '🥇 Hạng B • Ngôi Sao',
        cls: 'badge-rank-b',
        cardCls: 'rank-card-b',
        icon: '🥇',
        desc: 'Thưởng tốt • Điểm TB ≥ 2.8'
      };
    }
    if (avgScore >= 2.0) {
      return {
        grade: 'C',
        title: 'Ong Cần Cù',
        label: '🥈 Hạng C • Ong Cần Cù',
        shortLabel: '🥈 Hạng C • Ong Cần Cù',
        cls: 'badge-rank-c',
        cardCls: 'rank-card-c',
        icon: '🥈',
        desc: 'Đạt chuẩn lương • Điểm TB ≥ 2.0'
      };
    }
    return {
      grade: 'D',
      title: 'Cần Cố Gắng',
      label: '⚠️ Hạng D • Cần Cố Gắng',
      shortLabel: '⚠️ Hạng D • Cần Cố Gắng',
      cls: 'badge-rank-d',
      cardCls: 'rank-card-d',
      icon: '⚠️',
      desc: 'Nhắc nhở / Xem xét • Điểm TB < 2.0'
    };
  }

  function getSingleEvalSummary(evalObj) {
    if (!evalObj) return null;
    const pts = [];
    EVAL_CRITERIA.forEach((c) => {
      const g = evalObj[c.key];
      if (g && GRADE_POINTS[g]) pts.push(GRADE_POINTS[g]);
    });
    if (!pts.length) return null;
    const avg = pts.reduce((a, b) => a + b, 0) / pts.length;
    const badge = getPayrollBadge(avg, 1);
    return {
      avg: Number(avg.toFixed(2)),
      grade: badge.grade,
      badge,
      complete: pts.length === EVAL_CRITERIA.length
    };
  }

  /* ==========================================================================
   * CẤU HÌNH PHÂN QUYỀN CHECKLIST & TỌA ĐỘ 2KEDU (< 20M = ĐÃ ĐẾN 2KEDU)
   * ========================================================================== */
  function ensureConfig(state) {
    if (!state.config || typeof state.config !== 'object') {
      state.config = {};
    }
    if (typeof state.config.defaultChecklistRequired !== 'boolean') {
      state.config.defaultChecklistRequired = true;
    }
    if (!state.config.checklistMap || typeof state.config.checklistMap !== 'object') {
      state.config.checklistMap = {};
    }
    if (!state.evaluations || typeof state.evaluations !== 'object') {
      state.evaluations = {};
    }
    return state.config;
  }

  function isChecklistRequired(state, phone) {
    const cfg = ensureConfig(state);
    const p = normalizePhone(phone);
    if (!p) return true;
    if (Object.prototype.hasOwnProperty.call(cfg.checklistMap, p)) {
      return Boolean(cfg.checklistMap[p]);
    }
    return cfg.defaultChecklistRequired !== false;
  }

  function setChecklistPermission(state, phone, required) {
    const cfg = ensureConfig(state);
    const p = normalizePhone(phone);
    if (!p) return;
    cfg.checklistMap[p] = Boolean(required);
    cfg.updatedAt = Date.now();
  }

  /**
   * Tự động xác định tọa độ trung tâm 2KEDU:
   * 1. Ưu tiên tọa độ do Admin ghim chính thức
   * 2. Nếu chưa ghim, tự động lấy trung vị (median) tọa độ thực tế từ các lượt đã chấm công ở trung tâm
   * 3. Fallback tọa độ mặc định
   */
  function resolveCenterCoords(state) {
    const cfg = ensureConfig(state);
    if (cfg.centerPinned && typeof cfg.centerLat === 'number' && typeof cfg.centerLng === 'number') {
      return {
        lat: cfg.centerLat,
        lng: cfg.centerLng,
        radiusMeters: Number(cfg.radiusMeters) || 20,
        source: 'pinned'
      };
    }

    const validLats = [];
    const validLngs = [];
    (state.checkins || []).forEach((c) => {
      if (c && !String(c.id || '').startsWith('__2K_') && typeof c.lat === 'number' && typeof c.lng === 'number') {
        if (!isNaN(c.lat) && !isNaN(c.lng) && Math.abs(c.lat) > 1 && Math.abs(c.lng) > 1) {
          validLats.push(c.lat);
          validLngs.push(c.lng);
        }
      }
    });

    if (validLats.length >= 1) {
      validLats.sort((a, b) => a - b);
      validLngs.sort((a, b) => a - b);
      const mid = Math.floor(validLats.length / 2);
      return {
        lat: Number(validLats[mid].toFixed(6)),
        lng: Number(validLngs[mid].toFixed(6)),
        radiusMeters: 20,
        source: 'auto'
      };
    }

    return {
      lat: DEFAULT_CENTER.lat,
      lng: DEFAULT_CENTER.lng,
      radiusMeters: 20,
      source: 'default'
    };
  }

  /* ==========================================================================
   * KHỞI TẠO & LƯU TRỮ LOCALSTORAGE (GIỮ NGUYÊN DỮ LIỆU CŨ)
   * ========================================================================== */
  function buildInitialState() {
    return {
      currentPhone: '',
      sheetsUrl: DEFAULT_SHEETS_URL,
      accounts: [],
      checkins: [],
      evaluations: {},
      config: {
        defaultChecklistRequired: true,
        checklistMap: {},
        centerLat: null,
        centerLng: null,
        centerPinned: false,
        radiusMeters: 20,
        updatedAt: 0
      }
    };
  }

  function load() {
    let stateObj = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const base = buildInitialState();
        stateObj = Object.assign(base, parsed);
        stateObj.config = Object.assign(base.config, parsed.config || {});
        stateObj.evaluations = Object.assign({}, parsed.evaluations || {});
      }
    } catch (e) {
      console.warn('LocalStorage error:', e);
    }
    if (!stateObj) {
      stateObj = buildInitialState();
    }

    try {
      const params = new URLSearchParams(window.location.search);
      const apiParam = params.get('api');
      if (apiParam && apiParam.startsWith('https://script.google.com/')) {
        stateObj.sheetsUrl = apiParam.trim();
      }
    } catch (_) {}

    if (!stateObj.sheetsUrl && DEFAULT_SHEETS_URL) {
      stateObj.sheetsUrl = DEFAULT_SHEETS_URL;
    }

    ensureConfig(stateObj);
    stateObj.checkins = (stateObj.checkins || [])
      .filter((c) => c && !String(c.id || '').startsWith('__2K_'))
      .map(hydrateCheckin);

    save(stateObj);
    return stateObj;
  }

  function save(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      try {
        const slim = Object.assign({}, state, {
          checkins: (state.checkins || []).map((c, idx) =>
            idx > 8 && c.photoUrl && c.photoUrl.startsWith('data:image/jpeg')
              ? Object.assign({}, c, { photoUrl: '' })
              : c
          )
        });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
      } catch (_) {
        console.warn('Không lưu được LocalStorage:', e);
      }
    }
  }

  /* ==========================================================================
   * BÁO CÁO CHUYÊN CẦN + CHECKLIST + ĐÁNH GIÁ ABCD & HUY HIỆU LƯƠNG
   * ========================================================================== */
  function getBeeRating(totalSessions, lateCount) {
    if (lateCount > 3) {
      return { type: 'lazy', label: '😴 Ong lazy', cls: 'badge-bee-lazy' };
    }
    if (totalSessions === 0) {
      return { type: 'none', label: '— Chưa đi làm', cls: 'badge-neutral' };
    }
    if (lateCount === 0) {
      return { type: 'busy', label: '🐝 Ong chăm chỉ', cls: 'badge-bee-good' };
    }
    return { type: 'warn', label: `⚠️ Muộn ${lateCount} buổi`, cls: 'badge-bee-warn' };
  }

  function getAllMergedAccounts(state) {
    const mergedMap = new Map();
    (state.accounts || []).forEach((a) => {
      const p = normalizePhone(a.phone);
      if (p && p !== '0000000000') mergedMap.set(p, a);
    });
    (state.checkins || []).forEach((c) => {
      const p = normalizePhone(c.phone);
      if (p && p !== '0000000000' && !mergedMap.has(p)) {
        mergedMap.set(p, {
          phone: p,
          name: c.name || p,
          role: c.role || '',
          subject: c.subject || '',
          age: c.age || ''
        });
      }
    });
    return Array.from(mergedMap.values());
  }

  function buildReport(state, mode, weekStr, monthStr, scope, searchQuery) {
    ensureConfig(state);
    const periodCheckins = (state.checkins || []).filter((c) =>
      isDateInPeriod(c.date, mode, weekStr, monthStr)
    );

    const allAccounts = getAllMergedAccounts(state);
    let targetAccounts = scope === 'me'
      ? allAccounts.filter((a) => normalizePhone(a.phone) === normalizePhone(state.currentPhone))
      : allAccounts;

    const q = String(searchQuery || '').trim().toLowerCase();
    if (q) {
      targetAccounts = targetAccounts.filter((a) =>
        String(a.name || '').toLowerCase().includes(q) ||
        String(a.phone || '').toLowerCase().includes(q) ||
        String(a.role || '').toLowerCase().includes(q) ||
        String(a.subject || '').toLowerCase().includes(q)
      );
    }

    const rows = targetAccounts.map((acc) => {
      const p = normalizePhone(acc.phone);
      const myChecks = periodCheckins.filter((c) => normalizePhone(c.phone) === p);

      const totalSessions = myChecks.length;
      const onTimeCount = myChecks.filter((c) => c.status === 'on_time' || c.status === 'early').length;
      const lateCount = myChecks.filter((c) => c.status === 'late').length;
      const rating = getBeeRating(totalSessions, lateCount);

      // Tổng hợp Checklist
      let checklistCount = 0;
      let checklistDoneSum = 0;
      let checklistTotalPossible = 0;
      let missingTaskCount = 0;
      let exemptCount = 0;

      // Tổng hợp Đánh giá ABCD
      const hygieneScores = [];
      const studentScores = [];
      const teacherScores = [];
      let evalSessionCount = 0;

      myChecks.forEach((c) => {
        const cl = c.checklist || parseNoteAndChecklist(c.rawNote || c.note).checklist;
        if (cl && cl.hasChecklist) {
          if (cl.exempt) {
            exemptCount++;
          } else {
            checklistCount++;
            checklistDoneSum += cl.doneCount;
            checklistTotalPossible += cl.totalCount;
            missingTaskCount += cl.missingItems.length;
          }
        }

        const ev = state.evaluations[c.id];
        if (ev) {
          let hasAny = false;
          if (ev.hygiene && GRADE_POINTS[ev.hygiene]) {
            hygieneScores.push(GRADE_POINTS[ev.hygiene]);
            hasAny = true;
          }
          if (ev.studentSupport && GRADE_POINTS[ev.studentSupport]) {
            studentScores.push(GRADE_POINTS[ev.studentSupport]);
            hasAny = true;
          }
          if (ev.teacherSupport && GRADE_POINTS[ev.teacherSupport]) {
            teacherScores.push(GRADE_POINTS[ev.teacherSupport]);
            hasAny = true;
          }
          if (hasAny) evalSessionCount++;
        }
      });

      const checklistPct = checklistTotalPossible > 0
        ? Math.round((checklistDoneSum / checklistTotalPossible) * 100)
        : null;

      const avgArr = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
      const avgHygiene = avgArr(hygieneScores);
      const avgStudent = avgArr(studentScores);
      const avgTeacher = avgArr(teacherScores);

      const allCriteriaPts = hygieneScores.concat(studentScores, teacherScores);
      const avgOverall = avgArr(allCriteriaPts);
      const payrollBadge = getPayrollBadge(avgOverall, evalSessionCount);

      return {
        account: acc,
        checklistRequired: isChecklistRequired(state, p),
        totalSessions,
        onTimeCount,
        lateCount,
        rating,
        checklistCount,
        exemptCount,
        checklistPct,
        missingTaskCount,
        evalSessionCount,
        avgHygiene,
        avgStudent,
        avgTeacher,
        letterHygiene: scoreToGradeLetter(avgHygiene),
        letterStudent: scoreToGradeLetter(avgStudent),
        letterTeacher: scoreToGradeLetter(avgTeacher),
        avgOverall: avgOverall != null ? Number(avgOverall.toFixed(2)) : null,
        payrollBadge
      };
    });

    // Sắp xếp người có điểm ABCD cao và số buổi đi làm nhiều lên trước
    rows.sort((a, b) => {
      const sa = a.avgOverall != null ? a.avgOverall : -1;
      const sb = b.avgOverall != null ? b.avgOverall : -1;
      if (sb !== sa) return sb - sa;
      return b.totalSessions - a.totalSessions;
    });

    const rankCounts = { A: 0, B: 0, C: 0, D: 0, none: 0 };
    rows.forEach((r) => {
      if (r.payrollBadge.grade === 'A') rankCounts.A++;
      else if (r.payrollBadge.grade === 'B') rankCounts.B++;
      else if (r.payrollBadge.grade === 'C') rankCounts.C++;
      else if (r.payrollBadge.grade === 'D') rankCounts.D++;
      else rankCounts.none++;
    });

    return {
      periodLabel: mode === 'week' ? getWeekRange(weekStr).label : `Tháng ${monthStr}`,
      rows,
      totals: {
        sessions: rows.reduce((s, r) => s + r.totalSessions, 0),
        onTime: rows.reduce((s, r) => s + r.onTimeCount, 0),
        late: rows.reduce((s, r) => s + r.lateCount, 0),
        busyBees: rows.filter((r) => r.rating.type === 'busy').length,
        lazyBees: rows.filter((r) => r.rating.type === 'lazy').length,
        rankCounts
      }
    };
  }

  /**
   * Báo cáo chi tiết các mục Checklist nhân viên CHƯA LÀM cho Admin
   */
  function buildMissingChecklistReport(state, filterDate, filterPhone) {
    const normFilterPhone = filterPhone ? normalizePhone(filterPhone) : '';
    const target = (state.checkins || []).filter((c) => {
      if (filterDate && c.date !== filterDate) return false;
      if (normFilterPhone && normalizePhone(c.phone) !== normFilterPhone) return false;
      return true;
    });

    let checkedSessions = 0;
    let fullSessions = 0;
    let incompleteSessions = 0;
    const incompleteEntries = [];
    const freqMap = new Map();

    target.forEach((c) => {
      const cl = c.checklist || parseNoteAndChecklist(c.rawNote || c.note).checklist;
      if (!cl || !cl.hasChecklist || cl.exempt) return;
      checkedSessions++;
      if (cl.missingItems.length === 0) {
        fullSessions++;
      } else {
        incompleteSessions++;
        incompleteEntries.push({
          id: c.id,
          name: c.name,
          phone: c.phone,
          role: c.role,
          date: c.date,
          time: c.time,
          doneCount: cl.doneCount,
          totalCount: cl.totalCount,
          missingItems: cl.missingItems
        });
        cl.missingItems.forEach((item) => {
          freqMap.set(item.label, (freqMap.get(item.label) || 0) + 1);
        });
      }
    });

    const topMissed = Array.from(freqMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, count]) => ({ label, count }));

    return {
      checkedSessions,
      fullSessions,
      incompleteSessions,
      incompleteEntries,
      topMissed
    };
  }

  function exportReportExcel(report, fileSuffix) {
    const exportRows = report.rows.map((r) => ({
      'Số điện thoại': r.account.phone,
      'Họ tên': r.account.name,
      'Chức vụ': r.account.role,
      'Môn': r.account.subject,
      'Tuổi': r.account.age,
      'Số buổi đi làm': r.totalSessions,
      'Đúng giờ / Sớm': r.onTimeCount,
      'Số buổi đi muộn': r.lateCount,
      'Chuyên cần': r.rating.label.replace(/^[^\s]+\s/, ''),
      'Hoàn thành Checklist (%)': r.checklistPct != null ? `${r.checklistPct}%` : (r.exemptCount > 0 ? 'Được miễn' : '—'),
      'Tổng mục chưa làm': r.missingTaskCount,
      'TB Vệ sinh lớp': r.letterHygiene,
      'TB Hỗ trợ học viên': r.letterStudent,
      'TB Hỗ trợ giáo viên': r.letterTeacher,
      'Điểm TB ABCD (Thang 4)': r.avgOverall != null ? r.avgOverall : '—',
      'Hạng ABCD': r.payrollBadge.grade,
      'Huy hiệu Lương cuối tháng': r.payrollBadge.title
    }));

    if (window.XLSX) {
      const ws = window.XLSX.utils.json_to_sheet(exportRows);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'ChotLuong_ILove2KEDU');
      window.XLSX.writeFile(wb, `BaoCao_HuyHieu_ILove2KEDU_${fileSuffix}.xlsx`);
    } else {
      const headers = Object.keys(exportRows[0] || {});
      const lines = [headers.join(',')].concat(
        exportRows.map((r) => headers.map((h) => `"${r[h]}"`).join(','))
      );
      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `BaoCao_HuyHieu_ILove2KEDU_${fileSuffix}.csv`;
      a.click();
    }
  }

  /* ==========================================================================
   * ĐỒNG BỘ 2 CHIỀU GOOGLE SHEETS (GIỮ NGUYÊN FILE SHEETS CŨ, KHÔNG MẤT DỮ LIỆU)
   * ========================================================================== */
  async function fetchFromGoogleSheets(scriptUrl) {
    if (!scriptUrl || !scriptUrl.startsWith('http')) return null;
    const url = new URL(scriptUrl);
    url.searchParams.set('action', 'sync');
    url.searchParams.set('_t', String(Date.now()));
    const res = await fetch(url.toString(), { method: 'GET', redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data && data.ok === false) throw new Error(data.error || 'Lỗi đọc Google Sheets');
    return data;
  }

  async function pushToGoogleSheets(scriptUrl, action, payload) {
    if (!scriptUrl || !scriptUrl.startsWith('http')) return null;
    const res = await fetch(scriptUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action }, payload))
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data && data.ok === false) throw new Error(data.error || 'Lỗi ghi Google Sheets');
    return data;
  }

  /**
   * Nhập dữ liệu tải về từ Google Sheets:
   * - Giữ toàn bộ tài khoản & lượt chấm công cũ
   * - Đọc cấu hình phân quyền Checklist (__2K_CONFIG__) & bảng đánh giá ABCD (__2K_EVALS_*)
   */
  function ingestRemoteData(state, remote, currentUser) {
    ensureConfig(state);
    if (remote && Array.isArray(remote.accounts)) {
      const map = new Map();
      remote.accounts.forEach((a) => {
        const p = normalizePhone(a.phone);
        if (p && p !== '0000000000') map.set(p, a);
      });
      if (currentUser && !map.has(normalizePhone(currentUser.phone))) {
        map.set(normalizePhone(currentUser.phone), currentUser);
      }
      state.accounts = Array.from(map.values());
    }

    if (remote && remote.config && typeof remote.config === 'object') {
      if ((remote.config.updatedAt || 0) >= (state.config.updatedAt || 0)) {
        state.config = Object.assign({}, state.config, remote.config);
      }
    }

    if (remote && remote.evaluations && typeof remote.evaluations === 'object') {
      Object.keys(remote.evaluations).forEach((cid) => {
        const remEv = remote.evaluations[cid];
        const locEv = state.evaluations[cid];
        if (!locEv || (remEv.updatedAt || 0) >= (locEv.updatedAt || 0)) {
          state.evaluations[cid] = remEv;
        }
      });
    }

    if (remote && Array.isArray(remote.checkins)) {
      const normalCheckins = [];
      remote.checkins.forEach((row) => {
        const rid = String((row && row.id) || '');
        if (!rid) return;
        if (rid === META_CONFIG_ID) {
          try {
            const parsedCfg = JSON.parse(row.note || '{}');
            if ((parsedCfg.updatedAt || 0) >= (state.config.updatedAt || 0)) {
              state.config = Object.assign({}, state.config, parsedCfg);
            }
          } catch (_) {}
          return;
        }
        if (rid.startsWith(META_EVAL_PREFIX)) {
          try {
            const parsedEvals = JSON.parse(row.note || '{}');
            Object.keys(parsedEvals).forEach((cid) => {
              const remEv = parsedEvals[cid];
              const locEv = state.evaluations[cid];
              if (remEv && (!locEv || (remEv.updatedAt || 0) >= (locEv.updatedAt || 0))) {
                state.evaluations[cid] = remEv;
              }
            });
          } catch (_) {}
          return;
        }
        normalCheckins.push(hydrateCheckin(row));
      });
      state.checkins = normalCheckins;
    }
  }

  /**
   * Đồng bộ một bản ghi cấu hình / đánh giá ABCD lên Google Sheets hiện tại
   * (Hoạt động tương thích 100% với cả Apps Script cũ lẫn mới, không tạo tài khoản rác)
   */
  async function upsertMetaRowOnSheets(scriptUrl, metaId, jsonObj) {
    if (!scriptUrl || !scriptUrl.startsWith('http')) return;
    try {
      await pushToGoogleSheets(scriptUrl, 'delete_checkin', { id: metaId });
    } catch (_) {}
    await pushToGoogleSheets(scriptUrl, 'checkin', {
      record: {
        id: metaId,
        date: '0000-00-00',
        time: '00:00:00',
        phone: '0000000000',
        name: '',
        role: 'SYSTEM_SYNC',
        subject: '',
        age: '',
        status: 'on_time',
        lat: '',
        lng: '',
        locationText: 'Đồng bộ cấu hình & đánh giá ABCD',
        mapsUrl: '',
        photoUrl: '',
        note: JSON.stringify(jsonObj)
      }
    });
  }

  async function syncConfigToCloud(state) {
    if (!state.sheetsUrl) return;
    await upsertMetaRowOnSheets(state.sheetsUrl, META_CONFIG_ID, state.config);
  }

  async function syncEvaluationToCloud(state, checkinDateYMD) {
    if (!state.sheetsUrl) return;
    const ym = String(checkinDateYMD || formatYMD(new Date())).slice(0, 7) || 'all';
    const monthPayload = {};
    (state.checkins || []).forEach((c) => {
      if (String(c.date || '').startsWith(ym) && state.evaluations[c.id]) {
        monthPayload[c.id] = state.evaluations[c.id];
      }
    });
    // Bao gồm cả các evaluation mới vừa chấm nếu chưa lọc theo tháng
    Object.keys(state.evaluations).forEach((cid) => {
      const ev = state.evaluations[cid];
      if (ev && ev.ym === ym) {
        monthPayload[cid] = ev;
      }
    });
    await upsertMetaRowOnSheets(state.sheetsUrl, `${META_EVAL_PREFIX}${ym}`, monthPayload);
  }

  return {
    CHECKLIST_GROUPS,
    CHECKLIST_ITEMS,
    FULL_CHECKLIST_MASK,
    EVAL_CRITERIA,
    GRADE_POINTS,
    normalizePhone,
    formatYMD,
    formatYM,
    formatHMS,
    verifyAdminPassword,
    getISOWeekString,
    getWeekRange,
    encodeNoteWithChecklist,
    parseNoteAndChecklist,
    hydrateCheckin,
    getPayrollBadge,
    getSingleEvalSummary,
    isChecklistRequired,
    setChecklistPermission,
    resolveCenterCoords,
    getAllMergedAccounts,
    load,
    save,
    buildReport,
    buildMissingChecklistReport,
    exportReportExcel,
    fetchFromGoogleSheets,
    pushToGoogleSheets,
    ingestRemoteData,
    syncConfigToCloud,
    syncEvaluationToCloud
  };
})();
