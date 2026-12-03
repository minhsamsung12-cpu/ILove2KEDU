/**
 * Google Apps Script (Tuỳ chọn) để đồng bộ ILove2KEDU về Google Sheets & Google Drive
 * Cách dùng: Tạo Google Sheet -> Tiện ích mở rộng -> Apps Script -> Dán mã này -> Deploy Web App (Anyone)
 * Sau đó dán URL Web App vào tab Admin của ILove2KEDU.
 */
const FOLDER_NAME = 'ILove2KEDU_Photos';
const SHEET_LOG = 'DiemDanh_ILove2KEDU';

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_LOG);

    if (!sheet) {
      sheet = ss.insertSheet(SHEET_LOG);
      const headers = ['ID', 'Ngày', 'Giờ', 'SĐT', 'Họ tên', 'Chức vụ', 'Môn', 'Tuổi', 'Trạng thái', 'Vị trí', 'Google Maps', 'Link Ảnh', 'Ghi chú'];
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setBackground('#2563eb').setFontColor('#ffffff').setFontWeight('bold');
      sheet.setFrozenRows(1);
    }

    if (body.action === 'checkin' && body.record) {
      const r = body.record;
      let photoLink = '';
      if (r.photoUrl && String(r.photoUrl).indexOf('data:image') === 0) {
        photoLink = uploadPhoto_(r.photoUrl, r.date + '_' + r.phone + '_' + Date.now());
      }
      sheet.appendRow([
        r.id, "'" + r.date, "'" + r.time, "'" + r.phone, r.name,
        r.role, r.subject, r.age, statusText_(r.status),
        r.locationText || '', r.mapsUrl || '', photoLink, r.note || ''
      ]);
      return jsonOut_({ ok: true, photoLink: photoLink });
    }

    if (body.action === 'update_status' && body.id) {
      const lastRow = sheet.getLastRow();
      if (lastRow >= 2) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
        for (let i = 0; i < ids.length; i++) {
          if (ids[i][0] === body.id) {
            sheet.getRange(i + 2, 9).setValue(statusText_(body.status));
            break;
          }
        }
      }
      return jsonOut_({ ok: true });
    }

    return jsonOut_({ ok: false, error: 'Action không hỗ trợ' });
  } catch (err) {
    return jsonOut_({ ok: false, error: err.message });
  }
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

function statusText_(code) {
  if (code === 'late') return 'Đi muộn';
  if (code === 'early') return 'Đi sớm';
  return 'Đúng giờ';
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
