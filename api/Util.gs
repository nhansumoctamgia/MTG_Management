function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function formatMonthYear(dateStr) {
  const parts = String(dateStr || '').split('-');
  if (parts.length >= 2) {
    return `${parts[1].padStart(2, '0')}/${parts[0]}`;
  }
  const now = new Date();
  return `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
}

/**
 * Chuẩn hóa giá trị tháng/năm về định dạng MM/YYYY.
 */
function formatMonthYearCell(cellValue, fallbackWorkDate) {
  if (cellValue instanceof Date && !isNaN(cellValue.getTime())) {
    return Utilities.formatDate(cellValue, TIMEZONE, 'MM/yyyy');
  }

  const str = String(cellValue || '').trim();
  if (!str) {
    if (fallbackWorkDate && /^\d{4}-\d{2}-\d{2}$/.test(fallbackWorkDate)) {
      const p = fallbackWorkDate.split('-');
      return `${p[1]}/${p[0]}`;
    }
    return '';
  }

  const slashMatch = str.match(/^(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    return `${slashMatch[1].padStart(2, '0')}/${slashMatch[2]}`;
  }

  const parsedDate = new Date(str);
  if (!isNaN(parsedDate.getTime())) {
    return Utilities.formatDate(parsedDate, TIMEZONE, 'MM/yyyy');
  }

  return str;
}

function formatNowTimestamp() {
  return Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd HH:mm:ss');
}

function getSpreadsheet() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  if (!ss) {
    throw new Error('Không mở được Google Sheets với SPREADSHEET_ID đã cấu hình.');
  }
  return ss;
}