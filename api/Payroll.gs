/*
 * BẢNG LƯƠNG - tính lương tháng từ bảng chấm công, duyệt lương thành đơn hàng.
 *
 * Chạy 1 lần sau khi dán mã: chọn hàm caiDatBangLuong rồi bấm Chạy.
 * Hàm này tạo trang "Bảng Lương" và "Cài đặt lương" trong file nhân viên
 * và hẹn giờ chạy đầu mỗi tháng.
 *
 * Cách tính:
 *   Tiền công    = số công x lương ngày (người "Theo công")
 *                  hoặc mức lương cố định tháng, không tính tăng ca (người "Cố định")
 *   Tiền tăng ca = số giờ x (đơn giá tăng ca / số giờ một công)
 *   Xe máy       = số km x đơn giá km
 *   Ô tô         = số ngày có đánh dấu đi ô tô x đơn giá một lượt
 *   Tổng lương   = tiền công + tăng ca + xe máy + ô tô + chi hộ + thưởng - khấu trừ - BHXH
 * Tiền ứng KHÔNG trừ ở đây, vì đã nằm trong khoản chi và được trừ ở công nợ.
 */

// File nhân viên (chấm công) đi kèm từng file quản lý, chọn theo SPREADSHEET_ID trong Const.gs.
// Nhờ vậy bản STG không thể đọc nhầm file thật và ngược lại.
const PAYROLL_FILES = {
  '10EOULzaIXhOS1OLT26_CvrCPzINYM20m5kSuD0U4V6U': '1yxBPpEACAqxtE3NYNDooc4sY_kB3-tKBin50v1W3mCA', // STG
  '1FVsNFKoAMweO9yjb5eF_D88BV9Er7tN7NfUQPTT0RNc': '1FidpSRlfyEsdambXBBOeAAOhz4hzvtOPMe1yhJfYvFc' // Production
};

const PAYROLL_SHEET = 'Bảng Lương';
const PAYROLL_SETTINGS_SHEET = 'Cài đặt lương';
const PAYROLL_PENDING = 'Chờ duyệt';
const PAYROLL_APPROVED = 'Đã duyệt';
const PAYROLL_DAILY = 'Theo công';
const PAYROLL_FIXED = 'Cố định';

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
  ['order_id', 'Mã đơn hàng'], ['calculated_at', 'Lần tính gần nhất']
];
const PAYROLL_TEXT_COLS = ['id', 'month', 'employee_id', 'missing_days', 'approved_at', 'order_id', 'calculated_at'];
const PAYROLL_MONEY_COLS = [
  'daily_rate', 'ot_hour_rate', 'km_rate', 'car_rate', 'pay_work', 'pay_ot', 'pay_km', 'pay_car',
  'advance_paid', 'bonus', 'deduction', 'insurance', 'total'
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
  payrollSettingsSheet_(ss);
  payrollSyncPeople_(payrollEmployees_(ss), ss);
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
  if (sheet) return sheet;
  sheet = ss.insertSheet(PAYROLL_SHEET);
  if (sheet.getMaxColumns() < PAYROLL_COLS.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), PAYROLL_COLS.length - sheet.getMaxColumns());
  }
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
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, PAYROLL_COLS.length).getValues()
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
  const c = {
    id: col('user_id'), name: col('employee_name'), daily: col('DailyRate'),
    ot: col('OvertimeRate'), role: col('role'), km: col('KmRate'), status: col('Status')
  };
  return rows.filter((r) => String(r[c.name]).trim() && String(r[c.id]).trim()).map((r) => ({
    id: String(r[c.id]).trim(),
    name: String(r[c.name]).trim(),
    daily_rate: payrollNumber_(r[c.daily]),
    ot_rate: payrollNumber_(r[c.ot]),
    km_rate: payrollNumber_(r[c.km]),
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

// ─── Trang "Cài đặt lương" ───────────────────────────────────────────────────

function payrollSettingsSheet_(ss) {
  let sheet = ss.getSheetByName(PAYROLL_SETTINGS_SHEET);
  if (sheet) return sheet;
  sheet = ss.insertSheet(PAYROLL_SETTINGS_SHEET);
  sheet.getRange(1, 1, 3, 3).setValues([
    ['Mục', 'Giá trị', 'Giải thích'],
    ['Số giờ một công', 8, 'Đơn giá 1 giờ tăng ca = OvertimeRate chia cho số này'],
    ['Tiền một lượt ô tô', 50000, 'Mỗi ngày có đánh dấu đi ô tô tính một lượt']
  ]);
  sheet.getRange(1, 5, 1, 7).setValues([['Mã NV', 'Tên nhân viên', 'Tên trong đơn hàng', 'Phân loại', 'BHXH trừ mỗi tháng',
    'Cách tính (Theo công / Cố định)', 'Lương cố định tháng']]);
  sheet.getRange(1, 1, 1, 11).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return sheet;
}

function payrollSettings_(ss) {
  const sheet = payrollSettingsSheet_(ss);
  const rows = sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 3), 11).getValues().slice(1);
  const value = (label) => {
    const found = rows.find((r) => String(r[0]).trim() === label);
    if (!found || String(found[1]).trim() === '') throw new Error(`Trang Cài đặt lương thiếu mục "${label}".`);
    return payrollNumber_(found[1]);
  };
  const settings = { hours: value('Số giờ một công'), car_rate: value('Tiền một lượt ô tô'), people: {} };
  if (settings.hours <= 0) throw new Error('"Số giờ một công" trong Cài đặt lương phải lớn hơn 0.');
  rows.forEach((r) => {
    const id = String(r[4] || '').trim();
    if (!id) return;
    settings.people[id] = {
      order_name: String(r[6] || '').trim(),
      category: String(r[7] || '').trim(),
      insurance: payrollNumber_(r[8]),
      pay_type: String(r[9] || '').trim() || PAYROLL_DAILY,
      fixed_salary: payrollNumber_(r[10])
    };
  });
  return settings;
}

/** Tên gọi: "Nguyễn Văn Bình" -> "bình", "Lương - A Bình" -> "bình". */
function payrollShortName_(name) {
  return String(name || '').normalize('NFC').toLowerCase().trim().split(/\s+/).pop();
}

/** Thêm nhân viên mới vào trang cài đặt, điền sẵn theo các đơn lương cũ. Không sửa dòng đã có. */
function payrollSyncPeople_(employees, ss) {
  const sheet = payrollSettingsSheet_(ss);
  const known = payrollSettings_(ss).people;
  const missing = employees.filter((e) => e.active && !known[e.id]);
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
    return [e.id, e.name, orderName, lastWage ? lastWage[8] : 'Lương thợ xưởng', lastInsurance ? payrollNumber_(lastInsurance[6]) : 0,
      // Quản lý (role admin) nhận lương cố định; mức lương để trống cho người dùng tự điền.
      e.role === 'admin' ? PAYROLL_FIXED : PAYROLL_DAILY, ''];
  });
  // Cột E có thể ngắn hơn cột A, nên tìm dòng trống theo cột E.
  const used = sheet.getRange(1, 5, sheet.getLastRow(), 1).getValues().flat();
  let next = used.length;
  while (next > 1 && !String(used[next - 1]).trim()) next--;
  sheet.getRange(next + 1, 5, added.length, 7).setValues(added);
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

/** Tính một người. `old` là dòng đang có, để giữ thưởng, khấu trừ và ghi chú đã nhập tay. */
function payrollCompute_(month, employee, days, settings, old) {
  const [mm, yyyy] = month.split('/');
  const person = settings.people[employee.id] || {};
  const payType = person.pay_type || PAYROLL_DAILY;
  const fixed = payType === PAYROLL_FIXED;
  const sum = (key) => Math.round(days.reduce((n, d) => n + d[key], 0) * 100) / 100;
  const row = {
    row_number: old ? old.row_number : 0,
    id: `${yyyy}-${mm}_${employee.id}`, month, employee_id: employee.id, employee_name: employee.name,
    order_name: person.order_name || '', category: person.category || 'Lương thợ xưởng', pay_type: payType,
    daily_rate: employee.daily_rate, ot_hour_rate: employee.ot_rate / settings.hours,
    km_rate: employee.km_rate, car_rate: settings.car_rate,
    work_days: sum('work_days'), ot_hours: sum('ot_hours'), km: sum('km'), car_rides: sum('car'),
    advance_paid: Math.round(sum('advance_paid')),
    bonus: old ? payrollNumber_(old.bonus) : 0,
    deduction: old ? payrollNumber_(old.deduction) : 0,
    note: old ? old.note : '',
    insurance: person.insurance || 0,
    status: PAYROLL_PENDING, approved_by: '', approved_at: '', order_id: '',
    calculated_at: formatNowTimestamp()
  };
  row.pay_work = Math.round(fixed ? person.fixed_salary : row.work_days * row.daily_rate);
  row.pay_ot = fixed ? 0 : Math.round(row.ot_hours * row.ot_hour_rate);
  row.pay_km = Math.round(row.km * row.km_rate);
  row.pay_car = Math.round(row.car_rides * row.car_rate);
  row.total = row.pay_work + row.pay_ot + row.pay_km + row.pay_car + row.advance_paid
    + row.bonus - row.deduction - row.insurance;

  const seen = days.map((d) => Number(d.date.slice(8, 10)));
  const missing = [];
  for (let d = 1; d <= payrollLastDay_(month); d++) if (!seen.includes(d)) missing.push(d);
  row.missing_days = fixed ? '' : payrollDayRanges_(missing);

  const warnings = [];
  if (!fixed && payType !== PAYROLL_DAILY) warnings.push(`Cách tính "${payType}" không hợp lệ, chỉ dùng "Theo công" hoặc "Cố định"`);
  if (fixed && !person.fixed_salary) warnings.push('Chưa có mức lương cố định, hãy điền ở trang Cài đặt lương');
  if (!fixed && !days.length) warnings.push('Chưa có chấm công');
  if (new Set(seen).size < seen.length) warnings.push('Có ngày chấm công hai lần');
  if (!row.order_name) warnings.push('Chưa có tên trong đơn hàng, hãy điền ở trang Cài đặt lương');
  if (!fixed && !row.daily_rate) warnings.push('Chưa có lương ngày');
  row.warning = warnings.join('. ');
  return row;
}

function payrollCalculate_(month) {
  if (month.slice(3) + month.slice(0, 2) > Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMM')) {
    throw new Error('Tháng này chưa tới.');
  }
  const ss = payrollFile_();
  const employees = payrollEmployees_(ss);
  payrollSyncPeople_(employees, ss);
  const settings = payrollSettings_(ss);
  const attendance = payrollAttendance_(ss, month);
  const sheet = payrollSheet_(ss);
  const existing = payrollRows_(sheet).filter((r) => r.month === month);

  employees.filter((e) => e.active || attendance[e.name]).forEach((e) => {
    const old = existing.find((r) => r.employee_id === e.id);
    if (old && old.status === PAYROLL_APPROVED) return; // đã duyệt thì giữ nguyên
    payrollSave_(sheet, payrollCompute_(month, e, attendance[e.name] || [], settings, old));
  });
  return payrollList_(month);
}

/** Tính lại một dòng theo chấm công hiện tại, chưa ghi vào trang tính. */
function payrollRecompute_(ss, row) {
  const employee = payrollEmployees_(ss).find((e) => e.id === row.employee_id);
  if (!employee) throw new Error(`Không còn ${row.employee_name} trong trang Employee.`);
  const days = payrollAttendance_(ss, row.month)[employee.name] || [];
  return payrollCompute_(row.month, employee, days, payrollSettings_(ss), row);
}

// ─── Màn hình danh sách và chi tiết ──────────────────────────────────────────

function payrollPublic_(row) {
  const { row_number: _unused, ...data } = row;
  return data;
}

function payrollList_(month) {
  const ss = payrollFile_();
  const sheet = ss.getSheetByName(PAYROLL_SHEET);
  const rows = sheet ? payrollRows_(sheet).filter((r) => r.month === month) : [];
  const names = payrollEmployees_(ss).map((e) => e.name);
  return {
    month,
    month_ended: payrollMonthEnded_(month),
    rows: rows.map(payrollPublic_).sort((a, b) => a.employee_id.localeCompare(b.employee_id)),
    unknown_names: Object.keys(payrollAttendance_(ss, month)).filter((n) => !names.includes(n))
  };
}

function payrollDetail_(id) {
  const ss = payrollFile_();
  const sheet = ss.getSheetByName(PAYROLL_SHEET);
  if (!sheet) throw new Error('Chưa có bảng lương nào.');
  const row = payrollFind_(sheet, id);
  const days = payrollAttendance_(ss, row.month)[row.employee_name] || [];
  let currentTotal = null;
  try {
    currentTotal = payrollRecompute_(ss, row).total;
  } catch (err) {
    // Nhân viên đã bị xóa khỏi trang Employee: vẫn xem được bảng lương cũ.
  }
  return {
    row: payrollPublic_(row),
    month_ended: payrollMonthEnded_(row.month),
    days,
    current_total: currentTotal,
    order_missing: row.status === PAYROLL_APPROVED && payrollOrderRow_(getOrCreateOrdersSheet(), row.order_id) === -1,
    payments: payrollPayments_(row),
    remaining_debt: payrollDebt_(row.order_name)
  };
}

function payrollSameName_(a, b) {
  const key = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return key(a) !== '' && key(a) === key(b);
}

/** Các khoản đã chi cho người này trong tháng (gồm tiền ứng). Chỉ để xem. */
function payrollPayments_(row) {
  const [mm, yyyy] = row.month.split('/');
  const sheet = getSpreadsheet().getSheetByName(EXPENSE_PREFIX + yyyy);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).getValues()
    .map((r) => ({ date: payrollDate_(r[1]), content: String(r[3] || ''), amount: payrollNumber_(r[4]), name: r[5] }))
    .filter((p) => p.date.slice(0, 7) === `${yyyy}-${mm}` && payrollSameName_(p.name, row.order_name))
    .map(({ date, content, amount }) => ({ date, content, amount }));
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
    throw new Error(`Chấm công hoặc đơn giá vừa thay đổi. Tổng lương mới của ${row.employee_name} là ${row.total.toLocaleString('vi-VN')} đ. Hãy xem lại rồi duyệt.`);
  }
  if (!row.order_name) throw new Error(`Chưa có "Tên trong đơn hàng" của ${row.employee_name}. Hãy điền ở trang Cài đặt lương.`);
  if (row.pay_type === PAYROLL_FIXED ? !row.pay_work : row.pay_type !== PAYROLL_DAILY) throw new Error(`${row.employee_name}: ${row.warning}.`);
  if (row.total <= 0) throw new Error('Tổng lương phải lớn hơn 0 mới duyệt được.');

  const orderName = typeof resolveSupplier_ === 'function' ? resolveSupplier_(row.order_name).name : row.order_name;
  const orderId = 'LUONG_' + row.id;
  const orderSheet = getOrCreateOrdersSheet();
  const orders = orderSheet.getLastRow() > 1
    ? orderSheet.getRange(2, 1, orderSheet.getLastRow() - 1, 7).getValues()
    : [];
  const [mm, yyyy] = row.month.split('/');

  const mine = orders.find((o) => String(o[0]).trim() === orderId);
  if (mine && payrollNumber_(mine[6]) !== row.total) {
    throw new Error(`Đã có đơn ${orderId} với số tiền khác. Hãy xóa đơn đó trong màn hình Đơn hàng rồi duyệt lại.`);
  }
  const wageText = new RegExp(`^lương .*tháng\\s*0?${Number(mm)}\\s*/\\s*${yyyy}`, 'i');
  const manual = orders.find((o) => String(o[0]).trim() !== orderId && payrollSameName_(o[4], orderName)
    && wageText.test(String(o[5]).normalize('NFC').trim()));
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
  const orderSheet = getOrCreateOrdersSheet();
  const orderRow = payrollOrderRow_(orderSheet, 'LUONG_' + row.id);
  if (orderRow !== -1) orderSheet.deleteRow(orderRow);
  Object.assign(row, { status: PAYROLL_PENDING, approved_by: '', approved_at: '', order_id: '' });
  payrollSave_(sheet, row);
  return payrollPublic_(payrollSave_(sheet, payrollRecompute_(ss, row)));
}
