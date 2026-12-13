/**
 * Data Store, Checklist Động + Tiến trình học tập, Báo cáo Tuần & Đánh giá ABCD cho ILove2KEDU v2.1
 * Giữ nguyên 100% tương thích dữ liệu & liên kết Google Sheets cũ (ilove2kedu_app_state_v3)
 */
window.ILoveData = (function () {
  const STORAGE_KEY = 'ilove2kedu_app_state_v3';
  const DEFAULT_SHEETS_URL = 'https://script.google.com/macros/s/AKfycby5WUgXppZ6CxhE7atYujAJiTqNV5_2Li_ifIv4a6xza583ZB_iEucXi1Oqw5dRDqLI7g/exec';
  // SHA-256 của mật khẩu Admin bảo mật (không lưu dạng chữ thường trong mã nguồn)
  const ADMIN_PASS_HASH = '62b3f3d4be6e3fac7be3fe4f699b24446204be23cd13479c8546a148356ef4d9';

  const META_CONFIG_ID = '__2K_CONFIG__';
  const META_EVAL_PREFIX = '__2K_EVALS_';
  const META_WREP_PREFIX = '__2K_WREP_';
  const META_ANON_ID = '__2K_ANON_FB__';

  const DEFAULT_CENTER = {
    lat: 21.028511,
    lng: 105.804817,
    radiusMeters: 20
  };

  /**
   * Các nhóm Checklist hiển thị trực quan trên điện thoại
   */
  const CHECKLIST_GROUPS = [
    { id: 'study', icon: '📚', title: 'Học tập & Báo cáo', color: 'blue' },
    { id: 'hygiene', icon: '🧹', title: 'Vệ sinh & Trật tự lớp', color: 'emerald' },
    { id: 'safety', icon: '🔒', title: 'An toàn khi ra về', color: 'rose' },
    { id: 'other', icon: '📌', title: 'Công việc bổ sung', color: 'indigo' }
  ];

  /**
   * 15 mục Checklist mặc định ban đầu (Admin có thể tự thêm/sửa/xóa bằng nút + trên web)
   */
  const DEFAULT_CHECKLIST_ITEMS = [
    { bit: 0, id: 'check_hw', group: 'study', label: 'Kiểm tra BTVN' },
    { bit: 1, id: 'check_notebook', group: 'study', label: 'Kiểm tra vở' },
    { bit: 2, id: 'session_report', group: 'study', label: 'Làm báo cáo buổi học' },
    { bit: 3, id: 'remind_hw_before', group: 'study', label: 'Nhắc BTVN trước buổi học' },
    { bit: 4, id: 'remind_hw_after', group: 'study', label: 'Nhắc BTVN sau buổi học' },

    { bit: 5, id: 'arrange_bikes', group: 'hygiene', label: 'Sắp xếp xe' },
    { bit: 6, id: 'slippers_rack', group: 'hygiene', label: 'Nhắc để dép lên kệ' },
    { bit: 7, id: 'sweep_class', group: 'hygiene', label: 'Quét dọn lớp' },
    { bit: 8, id: 'arrange_desks', group: 'hygiene', label: 'Kê lại bàn ghế' },
    { bit: 9, id: 'empty_trash', group: 'hygiene', label: 'Vứt rác' },
    { bit: 10, id: 'clean_board', group: 'hygiene', label: 'Lau bảng trước và sau buổi học' },
    { bit: 11, id: 'wash_rag', group: 'hygiene', label: 'Giặt giẻ trước và sau buổi học' },

    { bit: 12, id: 'turn_off_power', group: 'safety', label: 'Tắt thiết bị điện' },
    { bit: 13, id: 'close_gate', group: 'safety', label: 'Đóng cổng' },
    { bit: 14, id: 'close_door', group: 'safety', label: 'Đóng cửa khi ra về' }
  ];

  /**
   * Các trường mặc định của mục Báo cáo Tuần ở tab Tài khoản (Admin có thể bấm + thêm mục mới)
   */
  const DEFAULT_WEEKLY_FIELDS = [
    { id: 'sessions_taught', label: 'Số buổi dạy trong tuần', type: 'number', placeholder: 'VD: 6' },
    { id: 'makeup_sessions', label: 'Số buổi dạy bù', type: 'number', placeholder: 'VD: 1' },
    { id: 'absent_sessions', label: 'Số buổi nghỉ', type: 'number', placeholder: 'VD: 0' },
    { id: 'late_sessions', label: 'Số buổi đi làm muộn', type: 'number', placeholder: 'VD: 0' },
    { id: 'dropped_students', label: 'Số học sinh nghỉ học hẳn', type: 'number', placeholder: 'VD: 0' },
    { id: 'new_students', label: 'Số học sinh xin học mới', type: 'number', placeholder: 'VD: 2' },
    { id: 'grade10_count', label: 'Sĩ số lớp 10 hiện tại', type: 'number', placeholder: 'VD: 25' },
    { id: 'grade11_count', label: 'Sĩ số lớp 11 hiện tại', type: 'number', placeholder: 'VD: 30' },
    { id: 'grade12_count', label: 'Sĩ số lớp 12 hiện tại', type: 'number', placeholder: 'VD: 28' }
  ];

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
   * QUẢN LÝ CẤU HÌNH ĐỘNG: CHECKLIST (+) & TRƯỜNG BÁO CÁO TUẦN (+)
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
    if (!Array.isArray(state.config.checklistItems) || state.config.checklistItems.length === 0) {
      state.config.checklistItems = DEFAULT_CHECKLIST_ITEMS.map((item) => ({
        id: item.id,
        group: item.group,
        label: item.label
      }));
    }
    if (!Array.isArray(state.config.weeklyReportFields) || state.config.weeklyReportFields.length === 0) {
      state.config.weeklyReportFields = DEFAULT_WEEKLY_FIELDS.map((f) => Object.assign({}, f));
    }
    if (!state.evaluations || typeof state.evaluations !== 'object') {
      state.evaluations = {};
    }
    if (!state.weeklyReports || typeof state.weeklyReports !== 'object') {
      state.weeklyReports = {};
    }
    if (!Array.isArray(state.anonymousFeedbacks)) {
      state.anonymousFeedbacks = [];
    }
    if (!Array.isArray(state.deletedAnonIds)) {
      state.deletedAnonIds = [];
    }
    return state.config;
  }

  function getChecklistItems(state) {
    const cfg = ensureConfig(state);
    return cfg.checklistItems;
  }

  function addChecklistItem(state, label, group) {
    const cfg = ensureConfig(state);
    const clean = String(label || '').trim();
    if (!clean) return null;
    const validGroup = CHECKLIST_GROUPS.some((g) => g.id === group) ? group : 'other';
    const item = {
      id: `cl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      group: validGroup,
      label: clean
    };
    cfg.checklistItems.push(item);
    cfg.updatedAt = Date.now();
    return item;
  }

  function updateChecklistItem(state, id, newLabel, newGroup) {
    const cfg = ensureConfig(state);
    const target = cfg.checklistItems.find((i) => i.id === id);
    if (!target) return false;
    const clean = String(newLabel || '').trim();
    if (clean) target.label = clean;
    if (newGroup && CHECKLIST_GROUPS.some((g) => g.id === newGroup)) {
      target.group = newGroup;
    }
    cfg.updatedAt = Date.now();
    return true;
  }

  function removeChecklistItem(state, id) {
    const cfg = ensureConfig(state);
    if (cfg.checklistItems.length <= 1) return false;
    const before = cfg.checklistItems.length;
    cfg.checklistItems = cfg.checklistItems.filter((i) => i.id !== id);
    if (cfg.checklistItems.length !== before) {
      cfg.updatedAt = Date.now();
      return true;
    }
    return false;
  }

  function getWeeklyReportFields(state) {
    const cfg = ensureConfig(state);
    return cfg.weeklyReportFields;
  }

  function addWeeklyReportField(state, label, type) {
    const cfg = ensureConfig(state);
    const clean = String(label || '').trim();
    if (!clean) return null;
    const fieldType = type === 'text' ? 'text' : 'number';
    const field = {
      id: `wf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      label: clean,
      type: fieldType,
      placeholder: fieldType === 'number' ? 'Nhập số...' : 'Nhập nội dung...'
    };
    cfg.weeklyReportFields.push(field);
    cfg.updatedAt = Date.now();
    return field;
  }

  function updateWeeklyReportField(state, id, newLabel) {
    const cfg = ensureConfig(state);
    const target = cfg.weeklyReportFields.find((f) => f.id === id);
    if (!target) return false;
    const clean = String(newLabel || '').trim();
    if (!clean) return false;
    target.label = clean;
    cfg.updatedAt = Date.now();
    return true;
  }

  function removeWeeklyReportField(state, id) {
    const cfg = ensureConfig(state);
    if (cfg.weeklyReportFields.length <= 1) return false;
    const before = cfg.weeklyReportFields.length;
    cfg.weeklyReportFields = cfg.weeklyReportFields.filter((f) => f.id !== id);
    if (cfg.weeklyReportFields.length !== before) {
      cfg.updatedAt = Date.now();
      return true;
    }
    return false;
  }

  /* ==========================================================================
   * MÃ HÓA TIẾN TRÌNH HỌC TẬP + CHECKLIST ĐỘNG VÀO GHI CHÚ GOOGLE SHEETS
   * ========================================================================== */
  function legacyBitmaskToDetail(mask, exempt) {
    if (exempt) {
      return {
        hasChecklist: true,
        exempt: true,
        doneCount: 0,
        totalCount: DEFAULT_CHECKLIST_ITEMS.length,
        pct: 100,
        doneItems: [],
        missingItems: []
      };
    }
    const safeMask = Number(mask) || 0;
    const doneItems = [];
    const missingItems = [];
    DEFAULT_CHECKLIST_ITEMS.forEach((item) => {
      if ((safeMask & (1 << item.bit)) !== 0) doneItems.push({ id: item.id, label: item.label });
      else missingItems.push({ id: item.id, label: item.label });
    });
    const totalCount = DEFAULT_CHECKLIST_ITEMS.length;
    const doneCount = doneItems.length;
    return {
      hasChecklist: true,
      exempt: false,
      doneCount,
      totalCount,
      pct: Math.round((doneCount / totalCount) * 100),
      doneItems,
      missingItems
    };
  }

  function encodeNoteWithChecklist(stateOrNote, arg2, arg3, arg4, arg5) {
    // Hỗ trợ gọi kiểu mới: (state, userNote, lessonProgress, checkedIds, exempt)
    // Và tương thích ngược kiểu cũ: (userNote, checkedIds, exempt)
    let items = DEFAULT_CHECKLIST_ITEMS;
    let userNote = '';
    let lessonProgress = '';
    let checkedIds = [];
    let exempt = false;

    if (stateOrNote && typeof stateOrNote === 'object' && !Array.isArray(stateOrNote)) {
      items = getChecklistItems(stateOrNote);
      userNote = arg2;
      lessonProgress = arg3;
      checkedIds = arg4;
      exempt = Boolean(arg5);
    } else {
      userNote = stateOrNote;
      checkedIds = arg2;
      exempt = Boolean(arg3);
    }

    const cleanNote = String(userNote || '').trim();
    const cleanProg = String(lessonProgress || '').trim();
    const parts = [];
    if (cleanNote) parts.push(cleanNote);
    if (cleanProg) parts.push(`[Tiến trình: ${cleanProg}]`);

    if (exempt) {
      parts.push('[Checklist: Được miễn]');
      const meta = JSON.stringify({ v: 2, ex: 1, prog: cleanProg });
      return `${parts.join(' | ')} {#2K:${meta}}`;
    }

    const set = new Set(checkedIds || []);
    const doneLabels = [];
    const missingLabels = [];
    items.forEach((item) => {
      if (set.has(item.id)) doneLabels.push(item.label);
      else missingLabels.push(item.label);
    });

    const humanCl = missingLabels.length === 0
      ? `[Checklist: Đủ ${doneLabels.length}/${items.length}]`
      : `[Checklist: ${doneLabels.length}/${items.length} - Chưa làm: ${missingLabels.join(', ')}]`;
    parts.push(humanCl);

    const meta = JSON.stringify({
      v: 2,
      prog: cleanProg,
      d: doneLabels.length,
      t: items.length,
      miss: missingLabels,
      done: doneLabels
    });
    return `${parts.join(' | ')} {#2K:${meta}}`;
  }

  function parseNoteAndChecklist(rawNote) {
    const str = String(rawNote || '');
    const tagIdx = str.lastIndexOf('{#2K:');
    if (tagIdx === -1) {
      return {
        cleanNote: str.trim(),
        lessonProgress: '',
        checklist: {
          hasChecklist: false,
          exempt: false,
          doneCount: 0,
          totalCount: DEFAULT_CHECKLIST_ITEMS.length,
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
    before = before
      .replace(/\s*\|\s*\[Checklist:[^\]]*\]\s*$/, '')
      .replace(/^\[Checklist:[^\]]*\]\s*$/, '')
      .replace(/\s*\|\s*\[Tiến trình:[^\]]*\]\s*$/, '')
      .replace(/^\[Tiến trình:[^\]]*\]\s*\|\s*/, '')
      .replace(/^\[Tiến trình:[^\]]*\]\s*$/, '')
      .trim();

    if (parsedMeta && parsedMeta.v === 2) {
      const lessonProgress = String(parsedMeta.prog || '').trim();
      if (parsedMeta.ex === 1) {
        return {
          cleanNote: before,
          lessonProgress,
          checklist: {
            hasChecklist: true,
            exempt: true,
            doneCount: 0,
            totalCount: 0,
            pct: 100,
            doneItems: [],
            missingItems: []
          }
        };
      }
      const doneItems = (parsedMeta.done || []).map((lbl, idx) => ({ id: `d_${idx}`, label: lbl }));
      const missingItems = (parsedMeta.miss || []).map((lbl, idx) => ({ id: `m_${idx}`, label: lbl }));
      const totalCount = Number(parsedMeta.t) || (doneItems.length + missingItems.length) || 1;
      const doneCount = Number(parsedMeta.d != null ? parsedMeta.d : doneItems.length);
      return {
        cleanNote: before,
        lessonProgress,
        checklist: {
          hasChecklist: true,
          exempt: false,
          doneCount,
          totalCount,
          pct: Math.round((doneCount / totalCount) * 100),
          doneItems,
          missingItems
        }
      };
    }

    if (parsedMeta && parsedMeta.ex === 1) {
      return {
        cleanNote: before,
        lessonProgress: '',
        checklist: legacyBitmaskToDetail(0, true)
      };
    }
    if (parsedMeta && typeof parsedMeta.cl === 'number') {
      return {
        cleanNote: before,
        lessonProgress: '',
        checklist: legacyBitmaskToDetail(parsedMeta.cl, false)
      };
    }

    return {
      cleanNote: before,
      lessonProgress: '',
      checklist: {
        hasChecklist: false,
        exempt: false,
        doneCount: 0,
        totalCount: DEFAULT_CHECKLIST_ITEMS.length,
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
    copy.lessonProgress = parsed.lessonProgress || '';
    copy.checklist = parsed.checklist;
    return copy;
  }

  /* ==========================================================================
   * BÁO CÁO TUẦN CỦA NHÂN SỰ & GÓP Ý ẨN DANH
   * ========================================================================== */
  function getWeeklyReportKey(weekStr, phone) {
    return `${weekStr}__${normalizePhone(phone)}`;
  }

  function getMyWeeklyReport(state, weekStr, phone) {
    ensureConfig(state);
    return state.weeklyReports[getWeeklyReportKey(weekStr, phone)] || null;
  }

  function saveStaffWeeklyReport(state, user, weekStr, fieldValues, anonymousText) {
    ensureConfig(state);
    const p = normalizePhone(user.phone);
    const key = getWeeklyReportKey(weekStr, p);
    const fields = getWeeklyReportFields(state);
    const labelsSnapshot = {};
    fields.forEach((f) => {
      labelsSnapshot[f.id] = f.label;
    });

    const record = {
      key,
      week: weekStr,
      phone: p,
      name: user.name,
      role: user.role,
      subject: user.subject,
      values: Object.assign({}, fieldValues),
      labelsSnapshot,
      updatedAt: Date.now()
    };
    state.weeklyReports[key] = record;

    // Lưu góp ý hoàn toàn ẩn danh (KHÔNG lưu tên, KHÔNG lưu SĐT, ID ngẫu nhiên độc lập)
    let addedAnon = false;
    const cleanAnon = String(anonymousText || '').trim();
    if (cleanAnon) {
      const now = new Date();
      state.anonymousFeedbacks.unshift({
        id: `ANON_${Math.random().toString(36).slice(2, 10)}_${now.getTime().toString(36).slice(-4)}`,
        week: weekStr,
        dateText: formatYMD(now),
        message: cleanAnon,
        createdAt: now.getTime()
      });
      if (state.anonymousFeedbacks.length > 150) {
        state.anonymousFeedbacks = state.anonymousFeedbacks.slice(0, 150);
      }
      addedAnon = true;
    }

    return { record, addedAnon };
  }

  function getWeeklyReportsByWeek(state, weekStr) {
    ensureConfig(state);
    return Object.values(state.weeklyReports || {})
      .filter((r) => r && r.week === weekStr)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  function getAnonymousFeedbacks(state, weekStr) {
    ensureConfig(state);
    const delSet = new Set(state.deletedAnonIds || []);
    return (state.anonymousFeedbacks || [])
      .filter((fb) => fb && !delSet.has(fb.id) && (!weekStr || fb.week === weekStr))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  function deleteAnonymousFeedback(state, anonId) {
    ensureConfig(state);
    if (!state.deletedAnonIds.includes(anonId)) {
      state.deletedAnonIds.push(anonId);
    }
    state.anonymousFeedbacks = (state.anonymousFeedbacks || []).filter((f) => f.id !== anonId);
  }

  function exportWeeklyReportsExcel(state, weekStr) {
    const fields = getWeeklyReportFields(state);
    const list = getWeeklyReportsByWeek(state, weekStr);
    const exportRows = list.map((r) => {
      const row = {
        'Tuần': r.week,
        'Số điện thoại': r.phone,
        'Họ và tên': r.name,
        'Chức vụ': r.role,
        'Môn / Bộ phận': r.subject
      };
      fields.forEach((f) => {
        row[f.label] = r.values && r.values[f.id] != null && r.values[f.id] !== '' ? r.values[f.id] : 0;
      });
      return row;
    });

    if (!exportRows.length) {
      exportRows.push({ 'Thông báo': `Chưa có báo cáo tuần ${weekStr}` });
    }

    if (window.XLSX) {
      const ws = window.XLSX.utils.json_to_sheet(exportRows);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'BaoCaoTuan_2KEDU');
      window.XLSX.writeFile(wb, `BaoCaoTuan_ILove2KEDU_${weekStr}.xlsx`);
    }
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
   * PHÂN QUYỀN CHECKLIST & TỌA ĐỘ 2KEDU (< 20M = ĐÃ ĐẾN 2KEDU)
   * ========================================================================== */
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
   * KHỞI TẠO & LƯU LOCALSTORAGE
   * ========================================================================== */
  function buildInitialState() {
    return {
      currentPhone: '',
      sheetsUrl: DEFAULT_SHEETS_URL,
      accounts: [],
      checkins: [],
      evaluations: {},
      weeklyReports: {},
      anonymousFeedbacks: [],
      deletedAnonIds: [],
      config: {
        defaultChecklistRequired: true,
        checklistMap: {},
        checklistItems: DEFAULT_CHECKLIST_ITEMS.map((i) => ({ id: i.id, group: i.group, label: i.label })),
        weeklyReportFields: DEFAULT_WEEKLY_FIELDS.map((f) => Object.assign({}, f)),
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
        stateObj.weeklyReports = Object.assign({}, parsed.weeklyReports || {});
        stateObj.anonymousFeedbacks = Array.isArray(parsed.anonymousFeedbacks) ? parsed.anonymousFeedbacks : [];
        stateObj.deletedAnonIds = Array.isArray(parsed.deletedAnonIds) ? parsed.deletedAnonIds : [];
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

  function countMyLateInWeek(state, phone, weekStr) {
    const p = normalizePhone(phone);
    if (!p) return 0;
    return (state.checkins || []).filter((c) =>
      normalizePhone(c.phone) === p &&
      c.status === 'late' &&
      isDateInPeriod(c.date, 'week', weekStr, '')
    ).length;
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

      let checklistCount = 0;
      let checklistDoneSum = 0;
      let checklistTotalPossible = 0;
      let missingTaskCount = 0;
      let exemptCount = 0;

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
          lessonProgress: c.lessonProgress || '',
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
   * ĐỒNG BỘ 2 CHIỀU GOOGLE SHEETS (GIỮ NGUYÊN DỮ LIỆU CŨ)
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

        if (rid.startsWith(META_WREP_PREFIX)) {
          try {
            const parsedReps = JSON.parse(row.note || '{}');
            Object.keys(parsedReps).forEach((rKey) => {
              const remRep = parsedReps[rKey];
              const locRep = state.weeklyReports[rKey];
              if (remRep && (!locRep || (remRep.updatedAt || 0) >= (locRep.updatedAt || 0))) {
                state.weeklyReports[rKey] = remRep;
              }
            });
          } catch (_) {}
          return;
        }

        if (rid === META_ANON_ID) {
          try {
            const parsedAnon = JSON.parse(row.note || '{}');
            const remDeleted = Array.isArray(parsedAnon.deletedIds) ? parsedAnon.deletedIds : [];
            const mergedDeleted = Array.from(new Set((state.deletedAnonIds || []).concat(remDeleted)));
            state.deletedAnonIds = mergedDeleted;
            const delSet = new Set(mergedDeleted);

            const mapAnon = new Map();
            (state.anonymousFeedbacks || []).forEach((f) => {
              if (f && f.id && !delSet.has(f.id)) mapAnon.set(f.id, f);
            });
            (parsedAnon.items || []).forEach((f) => {
              if (f && f.id && !delSet.has(f.id)) mapAnon.set(f.id, f);
            });
            state.anonymousFeedbacks = Array.from(mapAnon.values())
              .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
              .slice(0, 150);
          } catch (_) {}
          return;
        }

        normalCheckins.push(hydrateCheckin(row));
      });
      state.checkins = normalCheckins;
    }

    ensureConfig(state);
  }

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
        locationText: 'Đồng bộ dữ liệu mở rộng ILove2KEDU',
        mapsUrl: '',
        photoUrl: '',
        note: JSON.stringify(jsonObj)
      }
    });
  }

  async function syncConfigToCloud(state) {
    if (!state.sheetsUrl) return;
    ensureConfig(state);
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
    Object.keys(state.evaluations).forEach((cid) => {
      const ev = state.evaluations[cid];
      if (ev && ev.ym === ym) {
        monthPayload[cid] = ev;
      }
    });
    await upsertMetaRowOnSheets(state.sheetsUrl, `${META_EVAL_PREFIX}${ym}`, monthPayload);
  }

  async function syncWeeklyReportToCloud(state, weekStr, includeAnon) {
    if (!state.sheetsUrl) return;
    ensureConfig(state);
    const weekPayload = {};
    Object.keys(state.weeklyReports).forEach((k) => {
      const r = state.weeklyReports[k];
      if (r && r.week === weekStr) {
        weekPayload[k] = r;
      }
    });
    await upsertMetaRowOnSheets(state.sheetsUrl, `${META_WREP_PREFIX}${weekStr}`, weekPayload);

    if (includeAnon) {
      await syncAnonFeedbackToCloud(state);
    }
  }

  async function syncAnonFeedbackToCloud(state) {
    if (!state.sheetsUrl) return;
    ensureConfig(state);
    await upsertMetaRowOnSheets(state.sheetsUrl, META_ANON_ID, {
      items: (state.anonymousFeedbacks || []).slice(0, 150),
      deletedIds: (state.deletedAnonIds || []).slice(-200)
    });
  }

  return {
    CHECKLIST_GROUPS,
    DEFAULT_CHECKLIST_ITEMS,
    DEFAULT_WEEKLY_FIELDS,
    EVAL_CRITERIA,
    GRADE_POINTS,
    normalizePhone,
    formatYMD,
    formatYM,
    formatHMS,
    verifyAdminPassword,
    getISOWeekString,
    getWeekRange,
    getChecklistItems,
    addChecklistItem,
    updateChecklistItem,
    removeChecklistItem,
    getWeeklyReportFields,
    addWeeklyReportField,
    updateWeeklyReportField,
    removeWeeklyReportField,
    encodeNoteWithChecklist,
    parseNoteAndChecklist,
    hydrateCheckin,
    getMyWeeklyReport,
    saveStaffWeeklyReport,
    getWeeklyReportsByWeek,
    getAnonymousFeedbacks,
    deleteAnonymousFeedback,
    exportWeeklyReportsExcel,
    countMyLateInWeek,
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
    syncEvaluationToCloud,
    syncWeeklyReportToCloud,
    syncAnonFeedbackToCloud
  };
})();
