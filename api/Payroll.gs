/*
 * BẢNG LƯƠNG - tính lương tháng từ bảng chấm công, duyệt lương thành đơn hàng.
 *
 * Chạy 1 lần sau khi dán mã: chọn hàm caiDatBangLuong rồi bấm Chạy.
 * Hàm này tạo trang "Bảng Lương" và "Cài đặt lương" trong file nhân viên
 * và hẹn giờ chạy đầu mỗi tháng.
 *
 * Ba trang cài đặt trong file nhân viên:
 *   "Cài đặt lương"          đơn giá chung, tên trong đơn hàng, BHXH của từng người
 *   "Mức lương"              mỗi lần đổi lương thêm một dòng, có ngày bắt đầu áp dụng
 *   "Tăng lương tạm thời"    cộng thêm mỗi ngày công trong một khoảng ngày
 *
 * Cách tính (theo mức lương của TỪNG NGÀY, nên đổi lương giữa tháng vẫn đúng):
 *   Tiền công    = số công x lương ngày ("Theo công"), hoặc lương tháng ("Cố định")
 *   Tăng tạm thời = số công x số tiền cộng thêm
 *   Tiền tăng ca = số giờ x lương ngày / số giờ một công x hệ số tăng ca
 *                  (người "Cố định" chỉ có tăng ca khi đã điền "Lương ngày để tính tăng ca")
 *   Xe máy       = số km x tiền một km
 *   Ô tô         = số ngày có đánh dấu đi ô tô x tiền một lượt
 *   Tổng lương   = các khoản trên + chi hộ + thưởng - khấu trừ - BHXH
 *   Còn phải trả = tổng lương - âm lương tháng cũ - tiền đã ứng - tiền đã trả (lấy từ Khoản chi)
 * Đơn hàng lương vẫn ghi đủ TỔNG LƯƠNG: tiền ứng đã nằm trong Khoản chi nên công nợ tự trừ,
 * ghi số đã trừ ứng vào đơn hàng thì công nợ bị trừ hai lần.
 */

// File nhân viên (chấm công) đi kèm từng file quản lý, chọn theo SPREADSHEET_ID trong Const.gs.
// Nhờ vậy bản STG không thể đọc nhầm file thật và ngược lại.
const PAYROLL_FILES = {
  '10EOULzaIXhOS1OLT26_CvrCPzINYM20m5kSuD0U4V6U': '1yxBPpEACAqxtE3NYNDooc4sY_kB3-tKBin50v1W3mCA', // STG
  '1FVsNFKoAMweO9yjb5eF_D88BV9Er7tN7NfUQPTT0RNc': '1FidpSRlfyEsdambXBBOeAAOhz4hzvtOPMe1yhJfYvFc' // Production
};

const PAYROLL_SHEET = 'Bảng Lương';
const PAYROLL_SETTINGS_SHEET = 'Cài đặt lương';
const PAYROLL_RATES_SHEET = 'Mức lương';
const PAYROLL_RAISES_SHEET = 'Tăng lương tạm thời';
const PAYROLL_PENDING = 'Chờ duyệt';
const PAYROLL_APPROVED = 'Đã duyệt';
const PAYROLL_DAILY = 'Theo công';
const PAYROLL_FIXED = 'Cố định';
const PAYROLL_MIXED = 'Đổi cách tính trong tháng';
const PAYROLL_ALL = 'Tất cả';
const PAYROLL_ALL_DAILY = 'Tất cả người theo công';
const PAYROLL_OT_HEADER = 'Lương ngày để tính tăng ca (chỉ cho người Cố định, để trống = không tăng ca)';
const PAYROLL_FIRST_DATE = '2026-01-01'; // ngày áp dụng của mức lương ban đầu

const PAYROLL_GENERAL = [
  ['Số giờ một công', 8, 'Dùng để đổi lương ngày ra lương giờ'],
  ['Hệ số tăng ca', 2, '1 giờ tăng ca = lương ngày / số giờ một công x hệ số này'],
  ['Tiền một lượt ô tô', 50000, 'Mỗi ngày có đánh dấu đi ô tô tính một lượt'],
  ['Tiền một km xe máy', 3000, 'Nhân với số km trong bảng chấm công']
];

const PAYROLL_COLS = [
  ['id', 'Mã'], ['month', 'Tháng'], ['employee_id', 'Mã NV'], ['employee_name', 'Tên nhân viên'],
  ['order_name', 'Tên trong đơn hàng'], ['category', 'Phân loại'], ['pay_type', 'Cách tính'],
  ['daily_rate', 'Lương ngày'], ['ot_hour_rate', 'Đơn giá 1 giờ tăng ca'],
  ['km_rate', 'Đơn giá km'], ['car_rate', 'Đơn giá lượt ô tô'],
  ['work_days', 'Số công'], ['ot_hours', 'Giờ tăng ca'], ['km', 'Số km'], ['car_rides', 'Lượt ô tô'],
  ['pay_work', 'Tiền công'], ['pay_ot', 'Tiền tăng ca'], ['pay_km', 'Tiền xe máy'], ['pay_car', 'Tiền ô tô'],
  ['advance_paid', 'Chi hộ công ty'], ['bonus', 'Thưởng, phụ cấp'], ['deduction', 'Khấu trừ'],
  ['insurance', 'BHXH'], ['total', 'Tổng lương'],
  ['missing_days', 'Ngày chưa chấm'], ['warning', 'Cảnh báo'], ['note', 'Ghi chú'],
  ['status', 'Trạng thái'], ['approved_by', 'Người duyệt'], ['approved_at', 'Ngày duyệt'],
  ['order_id', 'Mã đơn hàng'], ['calculated_at', 'Lần tính gần nhất'],
  // Cột mới luôn thêm vào cuối, để bảng lương đã có không bị lệch cột.
  ['pay_raise', 'Tăng lương tạm thời'], ['work_detail', 'Diễn giải tiền công'],
  ['raise_detail', 'Diễn giải tăng tạm thời'], ['ot_detail', 'Diễn giải tăng ca'],
  ['salary_advance', 'Đã ứng lương'], ['after_advance', 'Còn lại sau khi trừ ứng và âm tháng cũ'],
  ['old_negative', 'Âm lương tháng cũ']
];
const PAYROLL_TEXT_COLS = ['id', 'month', 'employee_id', 'missing_days', 'approved_at', 'order_id', 'calculated_at',
  'work_detail', 'raise_detail', 'ot_detail'];
const PAYROLL_MONEY_COLS = [
  'daily_rate', 'ot_hour_rate', 'km_rate', 'car_rate', 'pay_work', 'pay_ot', 'pay_km', 'pay_car', 'pay_raise',
  'advance_paid', 'bonus', 'deduction', 'insurance', 'total', 'salary_advance', 'after_advance', 'old_negative'
];

// ─── Nối vào API.gs ───────────────────────────────────────────────────────────

/** Trả về null nếu action không thuộc phần bảng lương. */
function handlePayrollGet_(action, params) {
  if (action === 'getPayroll') return payrollReply_(() => payrollList_(payrollMonth_(params.month)));
  if (action === 'getPayrollDetail') return payrollReply_(() => payrollDetail_(params.id));
  return null;
}

/** doPost đã giữ khóa, nên các hàm bên dưới không khóa lại. */
function handlePayrollPost_(action, payload) {
  if (action === 'calculatePayroll') {
    return payrollReply_(() => payrollCalculate_(payrollMonth_(payload.month)), 'Đã tính lương từ bảng chấm công.');
  }
  if (action === 'updatePayroll') return payrollReply_(() => payrollUpdate_(payload), 'Đã lưu.');
  if (action === 'approvePayroll') return payrollReply_(() => payrollApprove_(payload), 'Đã duyệt và tạo đơn hàng lương.');
  if (action === 'approvePayrollBatch') return payrollApproveBatchReply_(payload);
  if (action === 'reopenPayroll') return payrollReply_(() => payrollReopen_(payload), 'Đã hủy duyệt và xóa đơn hàng lương.');
  return null;
}

function payrollApproveBatchReply_(payload) {
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (!items.length) {
    return jsonResponse({ status: 'error', message: 'Hãy chọn ít nhất một bảng lương để duyệt.' });
  }

  const approved = [];
  const failed = [];
  const seen = new Set();
  items.forEach((item) => {
    const id = String((item && item.id) || '').trim();
    if (!id) {
      failed.push({ id: '', message: 'Thiếu mã bảng lương.' });
      return;
    }
    if (seen.has(id)) {
      failed.push({ id, message: 'Bảng lương bị chọn lặp.' });
      return;
    }
    seen.add(id);
    try {
      const row = payrollApprove_({
        id,
        expected_total: item.expected_total,
        created_by: payload.created_by
      });
      approved.push({ id: row.id, employee_name: row.employee_name, total: row.total });
    } catch (error) {
      failed.push({ id, message: error.message || String(error) });
    }
  });

  const message = failed.length
    ? `Đã duyệt ${approved.length}/${items.length} bảng lương. Có ${failed.length} dòng chưa duyệt được.`
    : `Đã duyệt ${approved.length} bảng lương và tạo đơn hàng tương ứng.`;
  return jsonResponse({
    status: failed.length ? 'error' : 'success',
    message,
    data: { approved, failed }
  });
}

function payrollReply_(fn, message) {
  try {
    return jsonResponse({ status: 'success', message: message || '', data: fn() });
  } catch (err) {
    return jsonResponse({ status: 'error', message: err.message || String(err) });
  }
}

// ─── Chạy đầu tháng ──────────────────────────────────────────────────────────

/** Chạy tự động ngày 1 hằng tháng: tính lương tháng trước, để "Chờ duyệt". */
function tinhLuongThangTruoc() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const [year, month] = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM').split('-').map(Number);
    payrollCalculate_(month === 1 ? `12/${year - 1}` : `${String(month - 1).padStart(2, '0')}/${year}`);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

/** Chạy tay một lần khi cài. Chạy lại không mất dữ liệu. */
function caiDatBangLuong() {
  const ss = payrollFile_();
  payrollSheet_(ss);
  payrollSync_(ss, payrollEmployees_(ss));
  const handler = 'tinhLuongThangTruoc';
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === handler)) {
    ScriptApp.newTrigger(handler).timeBased().onMonthDay(1).atHour(6).inTimezone(TIMEZONE).create();
  }
}

// ─── Đọc dữ liệu ─────────────────────────────────────────────────────────────

function payrollFile_() {
  const id = PAYROLL_FILES[SPREADSHEET_ID];
  if (!id) throw new Error('Chưa khai báo file nhân viên cho file quản lý này trong PAYROLL_FILES (Payroll.gs).');
  return SpreadsheetApp.openById(id);
}

function payrollMonth_(value) {
  const match = String(value || '').trim().match(/^(0?[1-9]|1[0-2])\/(\d{4})$/);
  if (!match) throw new Error('Tháng không hợp lệ, cần dạng MM/YYYY.');
  return `${match[1].padStart(2, '0')}/${match[2]}`;
}

function payrollNumber_(value) {
  if (typeof value === 'number') return isNaN(value) ? 0 : value;
  let text = String(value || '').replace(/[^\d.,-]/g, '');
  // "500.000 đ" là 500000; "0,5" là 0.5
  text = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(text) ? text.replace(/\./g, '').replace(',', '.') : text.replace(',', '.');
  const num = Number(text);
  return isNaN(num) ? 0 : num;
}

/** Ngày dạng yyyy-MM-dd, đọc được cả ô ngày lẫn chữ "31/12/2026". */
function payrollDate_(value) {
  const vn = String(value || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return vn ? `${vn[3]}-${vn[2].padStart(2, '0')}-${vn[1].padStart(2, '0')}` : formatSheetDateISO(value);
}

function payrollMoneyInput_(value, label) {
  const num = payrollNumber_(value);
  if (num < 0) throw new Error(`${label} không được là số âm.`);
  return Math.round(num);
}

function payrollSheet_(ss) {
  let sheet = ss.getSheetByName(PAYROLL_SHEET);
  const isNew = !sheet;
  if (isNew) sheet = ss.insertSheet(PAYROLL_SHEET);
  if (sheet.getMaxColumns() < PAYROLL_COLS.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), PAYROLL_COLS.length - sheet.getMaxColumns());
  }
  // Bảng đã có từ bản trước: chỉ bổ sung các cột mới ở cuối.
  if (!isNew && sheet.getLastColumn() >= PAYROLL_COLS.length) return sheet;
  sheet.getRange(1, 1, 1, PAYROLL_COLS.length).setValues([PAYROLL_COLS.map((c) => c[1])]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  const rows = sheet.getMaxRows() - 1;
  PAYROLL_COLS.forEach(([key], i) => {
    // Định dạng chữ, để "12/2026" không bị Google Sheets đổi thành ngày.
    if (PAYROLL_TEXT_COLS.includes(key)) sheet.getRange(2, i + 1, rows, 1).setNumberFormat('@');
    if (PAYROLL_MONEY_COLS.includes(key)) sheet.getRange(2, i + 1, rows, 1).setNumberFormat('#,##0" đ"');
  });
  return sheet;
}

function payrollRows_(sheet) {
  if (sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.min(PAYROLL_COLS.length, sheet.getMaxColumns())).getValues()
    .map((values, i) => {
      const row = { row_number: i + 2 };
      PAYROLL_COLS.forEach(([key], c) => {
        const text = PAYROLL_TEXT_COLS.includes(key) || typeof values[c] === 'string';
        row[key] = text ? String(values[c] || '').trim() : values[c];
      });
      return row;
    })
    .filter((row) => row.id);
}

function payrollSave_(sheet, row) {
  const target = row.row_number || sheet.getLastRow() + 1;
  if (target > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 50);
  const range = sheet.getRange(target, 1, 1, PAYROLL_COLS.length);
  range.setNumberFormats([PAYROLL_COLS.map(([key]) =>
    PAYROLL_TEXT_COLS.includes(key) ? '@' : PAYROLL_MONEY_COLS.includes(key) ? '#,##0" đ"' : 'General')]);
  range.setValues([PAYROLL_COLS.map(([key]) => row[key] ?? '')]);
  row.row_number = target;
  return row;
}

function payrollFind_(sheet, id) {
  const row = payrollRows_(sheet).find((r) => r.id === String(id || '').trim());
  if (!row) throw new Error('Không tìm thấy bảng lương này. Hãy tải lại trang.');
  return row;
}

function payrollEmployees_(ss) {
  const sheet = ss.getSheetByName('Employee');
  if (!sheet || sheet.getLastRow() < 2) throw new Error('Không đọc được trang Employee.');
  const [head, ...rows] = sheet.getDataRange().getValues();
  const col = (name) => {
    const i = head.findIndex((h) => String(h).trim().toLowerCase() === name.toLowerCase());
    if (i === -1) throw new Error(`Trang Employee thiếu cột ${name}.`);
    return i;
  };
  const c = { id: col('user_id'), name: col('employee_name'), daily: col('DailyRate'), role: col('role'), status: col('Status') };
  return rows.filter((r) => String(r[c.name]).trim() && String(r[c.id]).trim()).map((r) => ({
    id: String(r[c.id]).trim(),
    name: String(r[c.name]).trim(),
    daily_rate: payrollNumber_(r[c.daily]), // chỉ dùng để điền mức lương ban đầu
    role: String(r[c.role] || '').trim().toLowerCase(),
    active: String(r[c.status] || 'Active').trim().toLowerCase() === 'active'
  }));
}

/** Chấm công của một tháng, gom theo tên nhân viên và xếp theo ngày. */
function payrollAttendance_(ss, month) {
  const [mm, yyyy] = month.split('/');
  const sheet = ss.getSheetByName(`Attendance_${yyyy}`);
  const byName = {};
  if (!sheet || sheet.getLastRow() < 2) return byName;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, 14).getValues().forEach((r) => {
    const name = String(r[1] || '').trim();
    // Lấy tháng theo ngày làm. Dòng tiêu đề thứ hai không phải ngày nên tự bị bỏ qua.
    const date = payrollDate_(r[2]);
    if (!name || date.slice(0, 7) !== `${yyyy}-${mm}`) return;
    (byName[name] = byName[name] || []).push({
      date,
      work_type: String(r[4] || ''),
      work_days: payrollNumber_(r[5]),
      ot_hours: payrollNumber_(r[6]),
      project: String(r[7] || ''),
      km: payrollNumber_(r[8]),
      car: payrollNumber_(r[9]) ? 1 : 0,
      advance_paid: payrollNumber_(r[10]),
      note: String(r[11] || '')
    });
  });
  Object.values(byName).forEach((list) => list.sort((a, b) => a.date.localeCompare(b.date)));
  return byName;
}

// ─── Các trang cài đặt ───────────────────────────────────────────────────────

function payrollNewSheet_(ss, name, headers) {
  const sheet = ss.insertSheet(name);
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return sheet;
}

function payrollSettingsSheet_(ss) {
  let sheet = ss.getSheetByName(PAYROLL_SETTINGS_SHEET);
  if (!sheet) {
    sheet = payrollNewSheet_(ss, PAYROLL_SETTINGS_SHEET, ['Mục', 'Giá trị', 'Giải thích', '',
      'Mã NV', 'Tên nhân viên', 'Tên trong đơn hàng', 'Phân loại', 'BHXH trừ mỗi tháng']);
  }
  return sheet;
}

function payrollRatesSheet_(ss) {
  let sheet = ss.getSheetByName(PAYROLL_RATES_SHEET);
  if (sheet) {
    // Trang tạo từ bản trước chưa có cột F.
    if (!String(sheet.getRange(1, 6).getValue()).trim()) {
      sheet.getRange(1, 6).setValue(PAYROLL_OT_HEADER).setFontWeight('bold');
      sheet.getRange(2, 6, sheet.getMaxRows() - 1, 1).setNumberFormat('#,##0" đ"');
    }
    return sheet;
  }
  sheet = payrollNewSheet_(ss, PAYROLL_RATES_SHEET,
    ['Tên nhân viên', 'Cách tính', 'Mức lương (ngày công hoặc tháng)', 'Áp dụng từ ngày', 'Ghi chú', PAYROLL_OT_HEADER]);
  const rows = sheet.getMaxRows() - 1;
  const rule = () => SpreadsheetApp.newDataValidation().setAllowInvalid(false);
  sheet.getRange(2, 1, rows, 1).setDataValidation(rule().requireValueInRange(ss.getSheetByName('Employee').getRange('B2:B'), true).build());
  sheet.getRange(2, 2, rows, 1).setDataValidation(rule().requireValueInList([PAYROLL_DAILY, PAYROLL_FIXED], true).build());
  sheet.getRange(2, 3, rows, 1).setNumberFormat('#,##0" đ"');
  sheet.getRange(2, 6, rows, 1).setNumberFormat('#,##0" đ"');
  sheet.getRange(2, 4, rows, 1).setNumberFormat('dd/MM/yyyy').setDataValidation(rule().requireDate().build());
  return sheet;
}

function payrollRaisesSheet_(ss) {
  let sheet = ss.getSheetByName(PAYROLL_RAISES_SHEET);
  if (sheet) return sheet;
  sheet = payrollNewSheet_(ss, PAYROLL_RAISES_SHEET,
    ['Áp dụng cho', 'Cộng thêm mỗi ngày công', 'Từ ngày', 'Đến hết ngày', 'Tính vào tăng ca', 'Ghi chú']);
  const rows = sheet.getMaxRows() - 1;
  const rule = () => SpreadsheetApp.newDataValidation().setAllowInvalid(false);
  const names = payrollEmployees_(ss).filter((e) => e.active).map((e) => e.name);
  // Cho phép gõ tên nhân viên mới chưa có trong danh sách chọn; tên sai sẽ bị báo khi tính lương.
  sheet.getRange(2, 1, rows, 1).setDataValidation(SpreadsheetApp.newDataValidation().setAllowInvalid(true)
    .requireValueInList([PAYROLL_ALL, PAYROLL_ALL_DAILY, ...names], true).build());
  sheet.getRange(2, 2, rows, 1).setNumberFormat('#,##0" đ"');
  sheet.getRange(2, 3, rows, 2).setNumberFormat('dd/MM/yyyy').setDataValidation(rule().requireDate().build());
  sheet.getRange(2, 5, rows, 1).setDataValidation(rule().requireValueInList(['Có', 'Không'], true).build());
  return sheet;
}

/** Các dòng có dữ liệu, kèm số dòng để báo lỗi. */
function payrollTable_(sheet, columns) {
  if (sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, columns).getValues()
    .map((v, i) => ({ v, where: `Trang "${sheet.getName()}", dòng ${i + 2}` }))
    .filter(({ v }) => v.some((x) => String(x).trim() !== ''));
}

function payrollDateCell_(value, where, label) {
  const date = payrollDate_(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`${where}: "${label}" chưa điền hoặc không phải ngày.`);
  return date;
}

/** Mức lương theo tên nhân viên, xếp theo ngày áp dụng. */
function payrollRates_(ss, names) {
  const rates = {};
  payrollTable_(payrollRatesSheet_(ss), 6).forEach(({ v, where }) => {
    const name = String(v[0]).trim();
    if (!names.includes(name)) throw new Error(`${where}: không có nhân viên "${name}" trong trang Employee.`);
    const type = String(v[1]).trim();
    if (![PAYROLL_DAILY, PAYROLL_FIXED].includes(type)) throw new Error(`${where}: cách tính phải là "Theo công" hoặc "Cố định".`);
    const amount = payrollNumber_(v[2]);
    if (amount < 0) throw new Error(`${where}: mức lương không được âm.`);
    const from = payrollDateCell_(v[3], where, 'Áp dụng từ ngày');
    const list = (rates[name] = rates[name] || []);
    if (list.some((x) => x.from === from)) throw new Error(`${where}: ${name} có hai mức lương cùng ngày áp dụng.`);
    const otDaily = payrollNumber_(v[5]);
    if (otDaily < 0) throw new Error(`${where}: lương ngày để tính tăng ca không được âm.`);
    list.push({ type, amount, from, ot_daily: type === PAYROLL_DAILY ? amount : otDaily });
  });
  Object.values(rates).forEach((list) => list.sort((a, b) => a.from.localeCompare(b.from)));
  return rates;
}

function payrollRaises_(ss, names) {
  return payrollTable_(payrollRaisesSheet_(ss), 6).map(({ v, where }) => {
    const target = String(v[0]).trim();
    if (![PAYROLL_ALL, PAYROLL_ALL_DAILY, ...names].includes(target)) {
      throw new Error(`${where}: "Áp dụng cho" phải là "${PAYROLL_ALL}", "${PAYROLL_ALL_DAILY}" hoặc tên nhân viên.`);
    }
    const amount = payrollNumber_(v[1]);
    if (amount <= 0) throw new Error(`${where}: số tiền cộng thêm phải lớn hơn 0.`);
    const from = payrollDateCell_(v[2], where, 'Từ ngày');
    const to = payrollDateCell_(v[3], where, 'Đến hết ngày');
    if (to < from) throw new Error(`${where}: "Đến hết ngày" phải sau "Từ ngày".`);
    const overtime = String(v[4]).trim();
    if (!['Có', 'Không'].includes(overtime)) throw new Error(`${where}: "Tính vào tăng ca" phải là "Có" hoặc "Không".`);
    return { target, amount, from, to, overtime: overtime === 'Có' };
  });
}

function payrollSettings_(ss, employees) {
  const sheet = payrollSettingsSheet_(ss);
  const rows = sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 2), 9).getValues().slice(1);
  const value = (label) => {
    const found = rows.find((r) => String(r[0]).trim() === label);
    const num = found ? payrollNumber_(found[1]) : NaN;
    if (!found || String(found[1]).trim() === '' || num < 0) {
      throw new Error(`Trang Cài đặt lương thiếu mục "${label}". Hãy chạy lại hàm caiDatBangLuong.`);
    }
    return num;
  };
  const names = employees.map((e) => e.name);
  const settings = {
    hours: value('Số giờ một công'), ot_factor: value('Hệ số tăng ca'),
    car_rate: value('Tiền một lượt ô tô'), km_rate: value('Tiền một km xe máy'),
    people: {}, rates: payrollRates_(ss, names), raises: payrollRaises_(ss, names)
  };
  if (settings.hours <= 0) throw new Error('"Số giờ một công" trong Cài đặt lương phải lớn hơn 0.');
  rows.forEach((r) => {
    const id = String(r[4] || '').trim();
    if (!id) return;
    settings.people[id] = {
      order_name: String(r[6] || '').trim(),
      category: String(r[7] || '').trim(),
      insurance: payrollNumber_(r[8])
    };
  });
  return settings;
}

/** Bổ sung mục chung, nhân viên và mức lương còn thiếu. Không sửa số liệu đã có. */
function payrollSync_(ss, employees) {
  const sheet = payrollSettingsSheet_(ss);
  const labels = sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues().flat().map((x) => String(x).trim());
  let next = labels.length;
  while (next > 1 && !labels[next - 1]) next--;
  PAYROLL_GENERAL.forEach((item) => {
    const i = labels.indexOf(item[0]);
    if (i === -1) sheet.getRange(++next, 1, 1, 3).setValues([item]);
    else sheet.getRange(i + 1, 3).setValue(item[2]);
  });
  payrollSyncPeople_(employees, ss);
  payrollSyncRates_(employees, ss);
  payrollRaisesSheet_(ss);
}

/** Điền mức lương ban đầu cho người chưa có dòng nào trong trang "Mức lương". */
function payrollSyncRates_(employees, ss) {
  const sheet = payrollRatesSheet_(ss);
  const known = payrollTable_(sheet, 5).map(({ v }) => String(v[0]).trim());

  // Bản trước để "Cách tính" và mức lương ở cột J, K của trang Cài đặt lương: chuyển sang đây.
  const settings = payrollSettingsSheet_(ss);
  const hasOld = settings.getMaxColumns() >= 11
    && String(settings.getRange(1, 10).getValue()).trim() === 'Cách tính (Theo công / Cố định)';
  const old = {};
  if (hasOld) {
    settings.getRange(1, 1, settings.getLastRow(), 11).getValues().slice(1).forEach((r) => {
      const type = String(r[9]).trim();
      old[String(r[4]).trim()] = { type, amount: payrollNumber_(r[10]) };
    });
  }

  const added = employees.filter((e) => e.active && !known.includes(e.name)).map((e) => {
    const before = old[e.id] || {};
    const type = [PAYROLL_DAILY, PAYROLL_FIXED].includes(before.type) ? before.type : e.role === 'admin' ? PAYROLL_FIXED : PAYROLL_DAILY;
    const amount = before.amount || (type === PAYROLL_DAILY ? e.daily_rate : '');
    return [e.name, type, amount || '', PAYROLL_FIRST_DATE, 'Mức ban đầu'];
  });
  if (added.length) sheet.getRange(sheet.getLastRow() + 1, 1, added.length, 5).setValues(added);
  if (hasOld) settings.getRange(1, 10, settings.getLastRow(), 2).clearContent();
}

/** Tên gọi: "Nguyễn Văn Bình" -> "bình", "Lương - A Bình" -> "bình". */
function payrollShortName_(name) {
  return String(name || '').normalize('NFC').toLowerCase().trim().split(/\s+/).pop();
}

/** Thêm nhân viên mới vào trang cài đặt, điền sẵn theo các đơn lương cũ. Không sửa dòng đã có. */
function payrollSyncPeople_(employees, ss) {
  const sheet = payrollSettingsSheet_(ss);
  const known = sheet.getRange(1, 5, sheet.getLastRow(), 1).getValues().flat().map((x) => String(x).trim());
  const missing = employees.filter((e) => e.active && !known.includes(e.id));
  if (!missing.length) return;

  const main = getSpreadsheet();
  const supplierSheet = main.getSheetByName(SHEET_SUPPLIERS);
  const suppliers = supplierSheet && supplierSheet.getLastRow() > 1
    ? supplierSheet.getRange(2, 2, supplierSheet.getLastRow() - 1, 1).getValues().flat().map((n) => String(n).trim())
    : [];
  const orderSheet = getOrCreateOrdersSheet();
  const orders = orderSheet.getLastRow() > 1
    ? orderSheet.getRange(2, 1, orderSheet.getLastRow() - 1, 9).getValues().reverse()
    : [];

  const added = missing.map((e) => {
    const short = payrollShortName_(e.name);
    const sameShortName = employees.filter((x) => payrollShortName_(x.name) === short).length > 1;
    const matches = sameShortName ? [] : suppliers.filter((s) => /^lương\s*-/i.test(s) && payrollShortName_(s) === short);
    const orderName = matches.length === 1 ? matches[0] : '';
    const lastWage = orders.find((o) => orderName && String(o[4]).trim() === orderName && /^lương /i.test(String(o[8])));
    // Đơn "Thu hộ chi phí bảo hiểm của ..." cho biết khoản BHXH đang trừ của từng người.
    const lastInsurance = sameShortName ? null : orders.find((o) =>
      /^thu hộ.*bảo hiểm.* của /i.test(String(o[5]).normalize('NFC')) && payrollShortName_(o[5]) === short);
    return [e.id, e.name, orderName, lastWage ? lastWage[8] : 'Lương thợ xưởng', lastInsurance ? payrollNumber_(lastInsurance[6]) : 0];
  });
  // Cột E có thể ngắn hơn cột A, nên tìm dòng trống theo cột E.
  const used = sheet.getRange(1, 5, sheet.getLastRow(), 1).getValues().flat();
  let next = used.length;
  while (next > 1 && !String(used[next - 1]).trim()) next--;
  sheet.getRange(next + 1, 5, added.length, 5).setValues(added);
}

// ─── Tính lương ──────────────────────────────────────────────────────────────

function payrollMonthEnded_(month) {
  const [mm, yyyy] = month.split('/');
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM') > `${yyyy}-${mm}`;
}

/** Ngày cuối cần có chấm công: hết tháng, hoặc hôm nay nếu tháng chưa hết. */
function payrollLastDay_(month) {
  const [mm, yyyy] = month.split('/').map(Number);
  if (payrollMonthEnded_(month)) return new Date(yyyy, mm, 0).getDate();
  const [y, m, d] = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd').split('-').map(Number);
  return y === yyyy && m === mm ? d : 0;
}

/** [1,2,3,7] -> "1-3, 7" */
function payrollDayRanges_(days) {
  const parts = [];
  days.forEach((d) => {
    const last = parts[parts.length - 1];
    if (last && last[1] === d - 1) last[1] = d; else parts.push([d, d]);
  });
  return parts.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ');
}

/** Mức lương và khoản tăng tạm thời của một người trong một ngày (yyyy-MM-dd). */
function payrollDayRate_(settings, name, date) {
  const level = (settings.rates[name] || []).filter((x) => x.from <= date).pop();
  if (!level) return null;
  const daily = level.type === PAYROLL_DAILY;
  const raises = settings.raises.filter((x) => x.from <= date && date <= x.to
    && (x.target === PAYROLL_ALL || x.target === name || (x.target === PAYROLL_ALL_DAILY && daily)));
  const total = (list) => list.reduce((n, x) => n + x.amount, 0);
  return {
    type: level.type,
    amount: level.amount,
    raise: total(raises),
    // Người lương cố định chưa điền lương ngày để tính tăng ca thì không có tiền tăng ca.
    ot_hour: level.ot_daily ? (level.ot_daily + total(raises.filter((x) => x.overtime))) / settings.hours * settings.ot_factor : 0
  };
}

function payrollMoneyText_(value) {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' đ';
}

/** Gom số lượng theo đơn giá: { 500000: 7, 550000: 9 }. Trả về tổng tiền và câu diễn giải. */
function payrollGroups_() {
  const groups = new Map();
  return {
    add(rate, quantity) {
      if (quantity) groups.set(rate, Math.round(((groups.get(rate) || 0) + quantity) * 100) / 100);
    },
    sum: () => Math.round([...groups].reduce((n, [rate, quantity]) => n + rate * quantity, 0)),
    text: (unit) => [...groups].map(([rate, quantity]) =>
      `${String(quantity).replace('.', ',')} ${unit} x ${payrollMoneyText_(rate)}`).join(' + ')
  };
}

/** Tính một người. `old` là dòng đang có, để giữ thưởng, khấu trừ và ghi chú đã nhập tay. */
function payrollCompute_(month, employee, days, settings, old) {
  const [mm, yyyy] = month.split('/');
  const person = settings.people[employee.id] || {};
  const sum = (key) => Math.round(days.reduce((n, d) => n + d[key], 0) * 100) / 100;

  // Mức lương của từng ngày trong tháng.
  const monthDays = new Date(Number(yyyy), Number(mm), 0).getDate();
  const rates = [];
  for (let d = 1; d <= monthDays; d++) {
    rates.push(payrollDayRate_(settings, employee.name, `${yyyy}-${mm}-${String(d).padStart(2, '0')}`));
  }
  const rateOf = (day) => rates[Number(day.date.slice(8, 10)) - 1];

  const work = payrollGroups_();
  const raise = payrollGroups_();
  const overtime = payrollGroups_();
  days.forEach((day) => {
    const rate = rateOf(day);
    if (!rate) return;
    if (rate.type === PAYROLL_DAILY) {
      work.add(rate.amount, day.work_days);
    }
    if (rate.ot_hour) overtime.add(rate.ot_hour, day.ot_hours);
    if (rate.raise) raise.add(rate.raise, day.work_days);
  });

  // Lương cố định: đổi mức giữa tháng thì chia theo số ngày trong tháng.
  const fixedDays = new Map();
  rates.forEach((rate) => {
    if (rate && rate.type === PAYROLL_FIXED) fixedDays.set(rate.amount, (fixedDays.get(rate.amount) || 0) + 1);
  });
  const fixedPay = Math.round([...fixedDays].reduce((n, [amount, count]) => n + amount * count / monthDays, 0));
  const fixedText = [...fixedDays].map(([amount, count]) => (count === monthDays
    ? `${payrollMoneyText_(amount)} một tháng`
    : `${count}/${monthDays} ngày x ${payrollMoneyText_(amount)}`)).join(' + ');

  const types = [...new Set(rates.filter(Boolean).map((rate) => rate.type))];
  const last = rates[monthDays - 1];
  const row = {
    row_number: old ? old.row_number : 0,
    id: `${yyyy}-${mm}_${employee.id}`, month, employee_id: employee.id, employee_name: employee.name,
    order_name: person.order_name || '', category: person.category || 'Lương thợ xưởng',
    pay_type: types.length > 1 ? PAYROLL_MIXED : types[0] || '',
    // Hai cột này là mức ở ngày cuối tháng; các mức trong tháng xem ở cột diễn giải.
    daily_rate: last && last.type === PAYROLL_DAILY ? last.amount : 0,
    ot_hour_rate: last ? Math.round(last.ot_hour) : 0,
    km_rate: settings.km_rate, car_rate: settings.car_rate,
    work_days: sum('work_days'), ot_hours: sum('ot_hours'), km: sum('km'), car_rides: sum('car'),
    pay_work: work.sum() + fixedPay, work_detail: [work.text('công'), fixedText].filter(Boolean).join(' + '),
    pay_raise: raise.sum(), raise_detail: raise.text('công'),
    pay_ot: overtime.sum(), ot_detail: overtime.text('giờ'),
    advance_paid: Math.round(sum('advance_paid')),
    bonus: old ? payrollNumber_(old.bonus) : 0,
    deduction: old ? payrollNumber_(old.deduction) : 0,
    note: old ? old.note : '',
    insurance: person.insurance || 0,
    status: PAYROLL_PENDING, approved_by: '', approved_at: '', order_id: '',
    calculated_at: formatNowTimestamp()
  };
  row.pay_km = Math.round(row.km * row.km_rate);
  row.pay_car = Math.round(row.car_rides * row.car_rate);
  row.total = row.pay_work + row.pay_raise + row.pay_ot + row.pay_km + row.pay_car + row.advance_paid
    + row.bonus - row.deduction - row.insurance;

  const seen = days.map((d) => Number(d.date.slice(8, 10)));
  const missing = [];
  for (let d = 1; d <= payrollLastDay_(month); d++) {
    if (!seen.includes(d) && rates[d - 1] && rates[d - 1].type === PAYROLL_DAILY) missing.push(d);
  }
  row.missing_days = payrollDayRanges_(missing);

  // Lỗi mức lương thì không cho duyệt, vì tổng lương chắc chắn thiếu.
  const noRate = seen.filter((d) => !rates[d - 1]);
  if (!types.length) row.rate_error = 'Chưa có mức lương, hãy điền ở trang Mức lương';
  else if (rates.some((rate) => rate && !rate.amount)) row.rate_error = 'Mức lương đang để trống, hãy điền ở trang Mức lương';
  else if (noRate.length) row.rate_error = `Có chấm công nhưng chưa có mức lương ở các ngày ${payrollDayRanges_(noRate)}`;

  const warnings = [];
  if (row.rate_error) warnings.push(row.rate_error);
  if (!days.length && types.includes(PAYROLL_DAILY)) warnings.push('Chưa có chấm công');
  if (types.includes(PAYROLL_FIXED)) {
    const unpaid = days.reduce((n, d) => n + (rateOf(d) && !rateOf(d).ot_hour ? d.ot_hours : 0), 0);
    if (unpaid) warnings.push(`Có ${String(unpaid).replace('.', ',')} giờ tăng ca chưa được tính tiền, hãy điền "Lương ngày để tính tăng ca" ở trang Mức lương`);
    else if (!days.length && last && last.ot_hour) warnings.push('Chưa có chấm công nên chưa tính được tăng ca');
  }
  if (new Set(seen).size < seen.length) warnings.push('Có ngày chấm công hai lần');
  if (!row.order_name) warnings.push('Chưa có tên trong đơn hàng, hãy điền ở trang Cài đặt lương');
  row.warning = warnings.join('. ');
  return row;
}

function payrollCalculate_(month) {
  if (month.slice(3) + month.slice(0, 2) > Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMM')) {
    throw new Error('Tháng này chưa tới.');
  }
  const ss = payrollFile_();
  const employees = payrollEmployees_(ss);
  payrollSync_(ss, employees);
  const settings = payrollSettings_(ss, employees);
  const attendance = payrollAttendance_(ss, month);
  const sheet = payrollSheet_(ss);
  const existing = payrollRows_(sheet).filter((r) => r.month === month);
  const book = payrollBook_(sheet);

  employees.filter((e) => e.active || attendance[e.name]).forEach((e) => {
    const old = existing.find((r) => r.employee_id === e.id);
    if (old && old.status === PAYROLL_APPROVED) return; // đã duyệt thì giữ nguyên
    payrollSave_(sheet, payrollWithAdvance_(payrollCompute_(month, e, attendance[e.name] || [], settings, old), book));
  });
  return payrollList_(month);
}

/** Tính lại một dòng theo chấm công và mức lương hiện tại, chưa ghi vào trang tính. */
function payrollRecompute_(ss, row) {
  const employees = payrollEmployees_(ss);
  const employee = employees.find((e) => e.id === row.employee_id);
  if (!employee) throw new Error(`Không còn ${row.employee_name} trong trang Employee.`);
  const days = payrollAttendance_(ss, row.month)[employee.name] || [];
  return payrollWithAdvance_(payrollCompute_(row.month, employee, days, payrollSettings_(ss, employees), row), payrollBook_(payrollSheet_(ss)));
}

// ─── Màn hình danh sách và chi tiết ──────────────────────────────────────────

function payrollPublic_(row) {
  const { row_number: _unused, rate_error: _error, ...data } = row;
  return data;
}

function payrollList_(month) {
  const ss = payrollFile_();
  const sheet = ss.getSheetByName(PAYROLL_SHEET);
  const rows = sheet ? payrollRows_(sheet).filter((r) => r.month === month) : [];
  const names = payrollEmployees_(ss).map((e) => e.name);
  const book = rows.length ? payrollBook_(sheet) : null;
  return {
    month,
    month_ended: payrollMonthEnded_(month),
    rows: rows.map((r) => payrollView_(book, r)).sort((a, b) => a.employee_id.localeCompare(b.employee_id)),
    unknown_names: Object.keys(payrollAttendance_(ss, month)).filter((n) => !names.includes(n))
  };
}

function payrollDetail_(id) {
  const ss = payrollFile_();
  const sheet = ss.getSheetByName(PAYROLL_SHEET);
  if (!sheet) throw new Error('Chưa có bảng lương nào.');
  const row = payrollFind_(sheet, id);
  let days = payrollAttendance_(ss, row.month)[row.employee_name] || [];
  let currentTotal = null;
  let settingsError = '';
  try {
    // Tháng cũ không có chấm công trong hệ thống nên không tính lại để so sánh.
    if (!payrollImported_(row)) currentTotal = payrollRecompute_(ss, row).total;
    const settings = payrollSettings_(ss, payrollEmployees_(ss));
    days = days.map((d) => ({ ...d, rate: payrollDayRate_(settings, row.employee_name, d.date) }));
  } catch (err) {
    // Cài đặt có lỗi hoặc nhân viên đã bị xóa: vẫn xem được bảng lương đã tính.
    settingsError = err.message;
  }
  const book = payrollBook_(sheet);
  return {
    row: payrollView_(book, row),
    month_ended: payrollMonthEnded_(row.month),
    days,
    current_total: currentTotal,
    settings_error: settingsError,
    order_missing: row.status === PAYROLL_APPROVED && payrollOrderRow_(getOrCreateOrdersSheet(), row.order_id) === -1,
    payments: payrollPaymentsOf_(book, row),
    remaining_debt: payrollDebt_(row.order_name)
  };
}

function payrollSameName_(a, b) {
  const key = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return key(a) !== '' && key(a) === key(b);
}

/**
 * Khoản chi này thuộc lương tháng nào (yyyy-MM)?
 * Nội dung ghi "tháng 12/2026" hoặc "tháng 12" thì theo nội dung. Không ghi tháng thì:
 * tiền ứng tính vào tháng chi, còn tiền trả lương hoặc nộp hộ là của tháng trước.
 */
function payrollPaymentMonth_(date, content, isAdvance) {
  const index = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
  const text = (n) => `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`;
  const found = content.match(/tháng\s*(\d{1,2})(?!\d)(?:\s*[\/-]\s*(\d{4}))?/i);
  const month = found ? Number(found[1]) : 0;
  if (month >= 1 && month <= 12) {
    if (found[2]) return text(Number(found[2]) * 12 + month - 1);
    // Không ghi năm: lấy năm gần ngày chi nhất, để "tháng 12" chi vào tháng 1 vẫn là năm trước.
    const year = Number(date.slice(0, 4));
    return text([year - 1, year, year + 1].map((y) => y * 12 + month - 1)
      .sort((a, b) => Math.abs(a - index) - Math.abs(b - index))[0]);
  }
  return text(isAdvance ? index : index - 1);
}

/** Mọi khoản chi ở các trang KhoanChi_*, kèm tháng lương mà khoản đó thuộc về. */
function payrollPayments_() {
  const list = [];
  getSpreadsheet().getSheets().forEach((sheet) => {
    if (!sheet.getName().startsWith(EXPENSE_PREFIX) || sheet.getLastRow() < 2) return;
    sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).getValues().forEach((r) => {
      const date = payrollDate_(r[1]);
      if (!r[5] || !/^\d{4}-\d{2}/.test(date)) return;
      const content = String(r[3] || '').normalize('NFC');
      const isAdvance = /(^|[^\p{L}])ứng(?!\p{L})/iu.test(content);
      // Công ty nộp hộ (ví dụ tiền phường) cũng là tiền người đó đã nhận trước.
      const kind = isAdvance || /(^|[^\p{L}])(hộ|phường)(?!\p{L})/iu.test(content) ? 'advance' : 'paid';
      list.push({ date, content, amount: payrollNumber_(r[4]), name: r[5], kind, month: payrollPaymentMonth_(date, content, isAdvance) });
    });
  });
  return list.sort((x, y) => x.date.localeCompare(y.date));
}

/** Số liệu dùng chung để tính đã ứng, đã trả và âm tháng cũ. */
function payrollBook_(sheet) {
  return { payments: payrollPayments_(), orders: payrollOrders_(), rows: sheet ? payrollRows_(sheet) : [] };
}

/** Tháng (yyyy-MM) của một đơn hàng: theo nội dung, rồi cột tháng, rồi ngày bắt đầu. */
function payrollOrderMonth_(order) {
  const found = `${order[5]} `.match(/tháng\s*(\d{1,2})\s*\/\s*(\d{4})/i)
    || (typeof order[3] === 'string' && order[3].trim().match(/^(\d{1,2})[\/-](\d{4})$/));
  if (found) return `${found[2]}-${found[1].padStart(2, '0')}`;
  return (payrollDate_(order[3]) || payrollDate_(order[1])).slice(0, 7);
}

/** Dòng chuyển từ file lương cũ: đã duyệt nhưng gắn với đơn lương nhập tay, không phải đơn LUONG_... */
function payrollImported_(row) {
  return row.status === PAYROLL_APPROVED && row.order_id !== 'LUONG_' + row.id;
}

/**
 * Số dư lương các tháng trước: tổng lương các tháng trước trừ tổng đã ứng, đã trả của các tháng đó.
 * Âm là đã nhận nhiều hơn lương, dương là còn chưa trả hết.
 */
function payrollOldBalance_(book, row) {
  const [mm, yyyy] = row.month.split('/');
  const before = `${yyyy}-${mm}`;
  const sum = (list, amount) => list.reduce((n, x) => n + payrollNumber_(amount(x)), 0);
  const earned = sum(book.orders.filter((o) => payrollSameName_(o[4], row.order_name) && payrollOrderMonth_(o) < before), (o) => o[6]);
  // Tháng trước đã tính nhưng chưa duyệt thì chưa có đơn hàng, vẫn phải kể là đã làm ra lương.
  const waiting = sum(book.rows.filter((r) => r.employee_id === row.employee_id && r.id.slice(0, 7) < before
    && r.status !== PAYROLL_APPROVED && !payrollManualOrders_(book.orders, r).length), (r) => r.total);
  const received = sum(book.payments.filter((p) => payrollSameName_(p.name, row.order_name) && p.month < before), (p) => p.amount);
  return Math.trunc(earned + waiting - received) || 0;
}

function payrollOrders_() {
  const sheet = getOrCreateOrdersSheet();
  return sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 7).getValues() : [];
}

/** Đơn "Lương ... tháng M/YYYY" đã nhập tay của người này, không phải đơn do bảng lương tạo. */
function payrollManualOrders_(orders, row) {
  const [mm, yyyy] = row.month.split('/');
  const wageText = new RegExp(`^lương .*tháng\\s*0?${Number(mm)}\\s*/\\s*${yyyy}`, 'i');
  return orders.filter((o) => String(o[0]).trim() !== 'LUONG_' + row.id && payrollSameName_(o[4], row.order_name)
    && wageText.test(String(o[5]).normalize('NFC').trim()));
}

/**
 * Số liệu xem trên web. Tháng đã nhập lương bằng tay (trước khi có bảng lương) thì
 * còn phải trả tính theo đơn đã nhập, không theo số tính từ chấm công.
 */
function payrollView_(book, row) {
  const manual = row.status === PAYROLL_APPROVED ? [] : payrollManualOrders_(book.orders, row);
  const manual_total = manual.reduce((n, o) => n + payrollNumber_(o[6]), 0);
  const paid = payrollPaid_(book, manual.length ? { ...row, total: manual_total } : row);
  return { ...payrollPublic_(row), ...paid, has_manual: manual.length > 0, manual_total, imported: payrollImported_(row) };
}

/** Các khoản chi thuộc lương tháng của dòng này. */
function payrollPaymentsOf_(book, row) {
  const [mm, yyyy] = row.month.split('/');
  return book.payments.filter((p) => p.month === `${yyyy}-${mm}` && payrollSameName_(p.name, row.order_name));
}

/** Đã ứng, đã trả, âm tháng cũ và còn phải trả của một dòng lương. */
function payrollPaid_(book, row) {
  const mine = payrollPaymentsOf_(book, row);
  const sum = (kind) => mine.filter((p) => p.kind === kind).reduce((n, p) => n + p.amount, 0);
  const salary_advance = sum('advance');
  const salary_paid = sum('paid');
  const oldBalance = payrollOldBalance_(book, row);
  const old_negative = Math.min(0, oldBalance);
  const after_advance = row.total + old_negative - salary_advance;
  let remaining = after_advance - salary_paid;
  // Trả dồn: phần trả dư của tháng này là trả cho các tháng trước còn thiếu, không phải âm lương.
  if (remaining < 0 && oldBalance > 0) remaining = Math.min(0, remaining + oldBalance);
  return { salary_advance, salary_paid, old_negative, after_advance, remaining };
}

/** Ghi tiền ứng và âm tháng cũ vào dòng lương để xem được ngay trên trang "Bảng Lương". */
function payrollWithAdvance_(row, book) {
  const { salary_advance, old_negative, after_advance } = payrollPaid_(book, row);
  return Object.assign(row, { salary_advance, old_negative, after_advance });
}

/** Số còn phải trả theo cột ConLai của trang NhaCungCap. */
function payrollDebt_(orderName) {
  const sheet = getSpreadsheet().getSheetByName(SHEET_SUPPLIERS);
  if (!orderName || !sheet || sheet.getLastRow() < 2) return null;
  const found = sheet.getRange(2, 1, sheet.getLastRow() - 1, 7).getValues().find((r) => payrollSameName_(r[1], orderName));
  return found ? payrollNumber_(found[6]) : null;
}

// ─── Sửa, duyệt, hủy duyệt ───────────────────────────────────────────────────

function payrollUpdate_(payload) {
  const ss = payrollFile_();
  const sheet = payrollSheet_(ss);
  const row = payrollFind_(sheet, payload.id);
  if (row.status === PAYROLL_APPROVED) throw new Error('Bảng lương đã duyệt, không sửa được. Hãy hủy duyệt trước.');
  row.bonus = payrollMoneyInput_(payload.bonus, 'Thưởng');
  row.deduction = payrollMoneyInput_(payload.deduction, 'Khấu trừ');
  row.note = String(payload.note || '').trim();
  return payrollPublic_(payrollSave_(sheet, payrollRecompute_(ss, row)));
}

function payrollOrderRow_(orderSheet, orderId) {
  if (orderSheet.getLastRow() < 2) return -1;
  const ids = orderSheet.getRange(2, 1, orderSheet.getLastRow() - 1, 1).getValues().flat();
  const i = ids.findIndex((id) => String(id).trim() === orderId);
  return i === -1 ? -1 : i + 2;
}

function payrollApprove_(payload) {
  const ss = payrollFile_();
  const sheet = payrollSheet_(ss);
  const old = payrollFind_(sheet, payload.id);
  if (old.status === PAYROLL_APPROVED) throw new Error('Bảng lương này đã được duyệt rồi.');
  if (!payrollMonthEnded_(old.month)) throw new Error(`Tháng ${old.month} chưa kết thúc nên chưa duyệt được.`);

  // Tính lại ngay lúc duyệt. Nếu khác số người duyệt đang nhìn thấy thì dừng để họ xem lại.
  const row = payrollRecompute_(ss, old);
  if (row.total !== payrollNumber_(payload.expected_total)) {
    payrollSave_(sheet, row);
    throw new Error(`Chấm công hoặc mức lương vừa thay đổi. Tổng lương mới của ${row.employee_name} là ${row.total.toLocaleString('vi-VN')} đ. Hãy xem lại rồi duyệt.`);
  }
  if (!row.order_name) throw new Error(`Chưa có "Tên trong đơn hàng" của ${row.employee_name}. Hãy điền ở trang Cài đặt lương.`);
  if (row.rate_error) throw new Error(`${row.employee_name}: ${row.rate_error}.`);
  if (row.total <= 0) throw new Error('Tổng lương phải lớn hơn 0 mới duyệt được.');

  const orderName = typeof resolveSupplier_ === 'function' ? resolveSupplier_(row.order_name).name : row.order_name;
  const orderId = 'LUONG_' + row.id;
  const orderSheet = getOrCreateOrdersSheet();
  const orders = payrollOrders_();
  const [mm, yyyy] = row.month.split('/');

  const mine = orders.find((o) => String(o[0]).trim() === orderId);
  if (mine && payrollNumber_(mine[6]) !== row.total) {
    throw new Error(`Đã có đơn ${orderId} với số tiền khác. Hãy xóa đơn đó trong màn hình Đơn hàng rồi duyệt lại.`);
  }
  const manual = payrollManualOrders_(orders, { ...row, order_name: orderName })[0];
  if (manual) {
    throw new Error(`Đã có đơn "${manual[5]}" (mã ${manual[0]}) nhập tay. Duyệt nữa sẽ bị tính lương hai lần.`);
  }

  if (!mine) {
    const lastDay = new Date(Number(yyyy), Number(mm), 0).getDate();
    orderSheet.appendRow([
      orderId, `${yyyy}-${mm}-01`, `${yyyy}-${mm}-${lastDay}`, row.month, orderName,
      `Lương tháng ${row.month} của ${row.employee_name}`, row.total, '', row.category, '',
      String(payload.created_by || 'Admin').trim(), formatNowTimestamp()
    ]);
    ensureRecipientInUsers(orderName, { category: row.category });
  }

  row.status = PAYROLL_APPROVED;
  row.approved_by = String(payload.created_by || 'Admin').trim();
  row.approved_at = formatNowTimestamp();
  row.order_id = orderId;
  return payrollPublic_(payrollSave_(sheet, row));
}

/** Hủy duyệt: xóa đúng đơn lương đã tạo rồi đưa về "Chờ duyệt". */
function payrollReopen_(payload) {
  const ss = payrollFile_();
  const sheet = payrollSheet_(ss);
  const row = payrollFind_(sheet, payload.id);
  if (row.status !== PAYROLL_APPROVED) throw new Error('Bảng lương này chưa được duyệt.');
  if (payrollImported_(row)) throw new Error('Bảng lương này chuyển từ file cũ nên không hủy duyệt được.');
  const orderSheet = getOrCreateOrdersSheet();
  const orderRow = payrollOrderRow_(orderSheet, 'LUONG_' + row.id);
  if (orderRow !== -1) orderSheet.deleteRow(orderRow);
  Object.assign(row, { status: PAYROLL_PENDING, approved_by: '', approved_at: '', order_id: '' });
  payrollSave_(sheet, row);
  return payrollPublic_(payrollSave_(sheet, payrollRecompute_(ss, row)));
}
