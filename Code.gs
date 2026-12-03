/**
 * ============================================================================
 * ILOVE2KEDU - GOOGLE SHEETS BACKEND ĐỒNG BỘ 2 CHIỀU (ĐỌC & GHI ĐA THIẾT BỊ)
 * ============================================================================
 * Tự động tạo 2 sheet trong Google Sheet của bạn:
 * 1. TaiKhoan  : Danh sách tất cả nhân viên đăng ký (SĐT, Họ tên, Chức vụ, Môn, Tuổi)
 * 2. DiemDanh  : Toàn bộ ảnh chấm công (lưu trên Google Drive), vị trí GPS, ngày giờ, trạng thái đi muộn
 *
 * HƯỚNG DẪN CÀI ĐẶT:
 * 1. Tạo Google Sheet mới -> Tiện ích mở rộng (Extensions) -> Apps Script
 * 2. Dán toàn bộ mã này vào Code.gs -> Lưu (Ctrl + S)
 * 3. Bấm Triển khai (Deploy) -> Tùy chọn triển khai mới (New deployment) -> Ứng dụng web (Web app)
 *    - Thực thi dưới dạng: Tôi (Me)
 *    - Ai có quyền truy cập: Bất kỳ ai (Anyone)
 * 4. Sao chép URL Web App (https://script.google.com/macros/s/.../exec)
 */

const FOLDER_NAME = 'ILove2KEDU_Photos';
const SHEET_ACCOUNTS = 'TaiKhoan';
const SHEET_CHECKINS = 'DiemDanh';

function ensureSheets_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let accSheet = ss.getSheetByName(SHEET_ACCOUNTS);
  if (!accSheet) {
    accSheet = ss.insertSheet(SHEET_ACCOUNTS);
    const headers = ['Số điện thoại', 'Họ và tên', 'Chức vụ', 'Môn', 'Tuổi', 'Cập nhật lúc'];
    accSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    accSheet.getRange(1, 1, 1, headers.length)
      .setBackground('#1e40af')
      .setFontColor('#ffffff')
      .setFontWeight('bold');
    accSheet.setFrozenRows(1);
  }

  let logSheet = ss.getSheetByName(SHEET_CHECKINS);
  if (!logSheet) {
    logSheet = ss.insertSheet(SHEET_CHECKINS);
    const headers = [
      'ID', 'Ngày', 'Giờ', 'Số điện thoại', 'Họ và tên', 'Chức vụ', 'Môn', 'Tuổi',
      'Trạng thái', 'Vĩ độ', 'Kinh độ', 'Vị trí', 'Link Google Maps', 'Link Ảnh', 'Ghi chú'
    ];
    logSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    logSheet.getRange(1, 1, 1, headers.length)
      .setBackground('#2563eb')
      .setFontColor('#ffffff')
      .setFontWeight('bold');
    logSheet.setFrozenRows(1);
  }

  return { accSheet: accSheet, logSheet: logSheet };
}

/**
 * GET: Trả toàn bộ danh sách tài khoản & lượt chấm công cho mọi thiết bị (Nhân viên / Báo cáo / Admin)
 */
function doGet(e) {
  try {
    const sheets = ensureSheets_();
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'sync';

    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        spreadsheetName: SpreadsheetApp.getActiveSpreadsheet().getName(),
        spreadsheetUrl: SpreadsheetApp.getActiveSpreadsheet().getUrl()
      });
    }

    return jsonOut_({
      ok: true,
      spreadsheetName: SpreadsheetApp.getActiveSpreadsheet().getName(),
      spreadsheetUrl: SpreadsheetApp.getActiveSpreadsheet().getUrl(),
      accounts: readAccounts_(sheets.accSheet),
      checkins: readCheckins_(sheets.logSheet)
    });
  } catch (err) {
    return jsonOut_({ ok: false, error: err.message || String(err) });
  }
}

/**
 * POST: Đăng ký/cập nhật tài khoản, gửi điểm danh (kèm ảnh Drive), Admin đánh dấu đi muộn / xóa
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const sheets = ensureSheets_();
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = body.action || '';

    if (action === 'register_account' && body.account) {
      upsertAccount_(sheets.accSheet, body.account);
      return jsonOut_({
        ok: true,
        accounts: readAccounts_(sheets.accSheet)
      });
    }

    if (action === 'checkin' && body.record) {
      const r = body.record;
      // Tự động đảm bảo nhân viên có trong sheet TaiKhoan
      upsertAccount_(sheets.accSheet, {
        phone: r.phone,
        name: r.name,
        role: r.role,
        subject: r.subject,
        age: r.age
      });

      let photoLink = r.photoUrl || '';
      if (photoLink && String(photoLink).indexOf('data:image') === 0) {
        photoLink = uploadPhoto_(photoLink, (r.date || 'img') + '_' + normalizePhone_(r.phone) + '_' + Date.now());
      }

      sheets.logSheet.appendRow([
        r.id,
        "'" + (r.date || ''),
        "'" + (r.time || ''),
        "'" + normalizePhone_(r.phone),
        r.name || '',
        r.role || '',
        r.subject || '',
        Number(r.age) || '',
        statusText_(r.status),
        r.lat != null ? r.lat : '',
        r.lng != null ? r.lng : '',
        r.locationText || '',
        r.mapsUrl || '',
        photoLink,
        r.note || ''
      ]);

      return jsonOut_({
        ok: true,
        photoUrl: photoLink,
        accounts: readAccounts_(sheets.accSheet),
        checkins: readCheckins_(sheets.logSheet)
      });
    }

    if (action === 'update_status' && body.id) {
      const lastRow = sheets.logSheet.getLastRow();
      if (lastRow >= 2) {
        const ids = sheets.logSheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
        for (let i = 0; i < ids.length; i++) {
          if (ids[i][0] === body.id) {
            sheets.logSheet.getRange(i + 2, 9).setValue(statusText_(body.status));
            break;
          }
        }
      }
      return jsonOut_({ ok: true, id: body.id, status: body.status });
    }

    if (action === 'delete_checkin' && body.id) {
      const lastRow = sheets.logSheet.getLastRow();
      if (lastRow >= 2) {
        const ids = sheets.logSheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
        for (let i = 0; i < ids.length; i++) {
          if (ids[i][0] === body.id) {
            sheets.logSheet.deleteRow(i + 2);
            break;
          }
        }
      }
      return jsonOut_({ ok: true, id: body.id });
    }

    return jsonOut_({ ok: false, error: 'Action không hỗ trợ: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: err.message || String(err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function readAccounts_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, 6).getDisplayValues();
  const list = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const phone = normalizePhone_(r[0]);
    if (!phone || !r[1]) continue;
    list.push({
      phone: phone,
      name: r[1],
      role: r[2] || '',
      subject: r[3] || '',
      age: parseInt(r[4], 10) || 20
    });
  }
  return list;
}

function upsertAccount_(sheet, acc) {
  const phone = normalizePhone_(acc.phone);
  if (!phone || !acc.name) return;
  const nowStr = Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd HH:mm:ss');
  const rowVals = ["'" + phone, acc.name, acc.role || '', acc.subject || '', Number(acc.age) || '', nowStr];

  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const phones = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (let i = 0; i < phones.length; i++) {
      if (normalizePhone_(phones[i][0]) === phone) {
        sheet.getRange(i + 2, 1, 1, 6).setValues([rowVals]);
        return;
      }
    }
  }
  sheet.appendRow(rowVals);
}

function readCheckins_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, 15).getDisplayValues();
  const list = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;
    list.push({
      id: r[0],
      date: r[1],
      time: r[2],
      phone: normalizePhone_(r[3]),
      name: r[4],
      role: r[5] || '',
      subject: r[6] || '',
      age: parseInt(r[7], 10) || 20,
      status: statusCode_(r[8]),
      lat: r[9] ? parseLocaleNum_(r[9]) : null,
      lng: r[10] ? parseLocaleNum_(r[10]) : null,
      locationText: r[11] || '',
      mapsUrl: r[12] || '',
      photoUrl: r[13] || '',
      note: r[14] || ''
    });
  }
  // Mới nhất lên đầu
  list.sort(function(a, b) {
    return ((b.date || '') + ' ' + (b.time || '')).localeCompare((a.date || '') + ' ' + (a.time || ''));
  });
  return list;
}

function uploadPhoto_(dataUrl, name) {
  const parts = dataUrl.split(',');
  const bytes = Utilities.base64Decode(parts[1]);
  const blob = Utilities.newBlob(bytes, 'image/jpeg', name + '.jpg');
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';
}

function normalizePhone_(phone) {
  let d = String(phone || '').replace(/[^\d]/g, '').trim();
  if (d.indexOf('84') === 0 && d.length === 11) d = '0' + d.slice(2);
  else if (d.length === 9 && /^[35789]/.test(d)) d = '0' + d;
  return d;
}

function parseLocaleNum_(v) {
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? null : n;
}

function statusText_(code) {
  if (code === 'late') return 'Đi muộn';
  if (code === 'early') return 'Đi sớm';
  return 'Đúng giờ';
}

function statusCode_(label) {
  const s = String(label || '').toLowerCase();
  if (s === 'late' || s.indexOf('muộn') !== -1) return 'late';
  if (s === 'early' || s.indexOf('sớm') !== -1) return 'early';
  return 'on_time';
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
