function getOrCreateYearlySheet(prefix, dateStr, headers) {
  const ss = getSpreadsheet();
  const year = String(dateStr || '').slice(0, 4) || String(new Date().getFullYear());
  const sheetName = `${prefix}${year}`;
  let sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

function getSheetRecords(sheetName) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];

  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim().toLowerCase());
  const rows = [];

  for (let i = 1; i < values.length; i++) {
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = values[i][idx];
    });
    rows.push(obj);
  }
  return rows;
}

// ─── API GET: Lấy dữ liệu khởi tạo cho màn hình Tài chính / Khoản chi ───────

function getCustomersFromSheet() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_KHACH_HANG);

  if (!sheet) {
    sheet = ss.insertSheet(SHEET_KHACH_HANG);
    sheet.getRange(1, 1, 1, CUSTOMER_HEADERS.length).setValues([CUSTOMER_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, CUSTOMER_HEADERS.length).setFontWeight('bold');
    return [];
  }

  const rows = getSheetRecords(SHEET_KHACH_HANG);
  const seen = new Set();
  const customers = [];

  rows.forEach((r) => {
    const name = String(
      r.tenkh || r['ten kh'] || r.ten_kh || r.name || r['tên kh'] || ''
    ).trim();
    if (!name) return;

    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    customers.push({
      id: String(r.id || '').trim(),
      name,
      address: String(r.diachi || r['dia chi'] || r['địa chỉ'] || r.address || '').trim(),
      phone: String(r.sdt || r['sđt'] || r.phone || '').trim(),
      occupation: String(r.nghenghiep || r['nghe nghiep'] || r['nghề nghiệp'] || r.occupation || '').trim(),
      category: String(r.theloai || r['the loai'] || r['thể loại'] || r.category || '').trim()
    });
  });

  return customers;
}

function getOrCreateTransferSheet() {
  const ss = getSpreadsheet();
  const sheetName = typeof SHEET_TRANSFERS !== 'undefined' ? SHEET_TRANSFERS : 'Transers';
  let sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, TRANSFER_HEADERS.length).setValues([TRANSFER_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, TRANSFER_HEADERS.length).setFontWeight('bold');
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, TRANSFER_HEADERS.length).setValues([TRANSFER_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, TRANSFER_HEADERS.length).setFontWeight('bold');
  }

  return sheet;
}

function handleGetFinanceInitData() {
  const ss = getSpreadsheet();
  let accountSheet = ss.getSheetByName(SHEET_ACCOUNTS);

  if (!accountSheet) {
    accountSheet = ss.insertSheet(SHEET_ACCOUNTS);
    accountSheet.getRange(1, 1, 1, 4).setValues([['account_id', 'account_name', 'status', 'opening_balance']]);
    accountSheet.setFrozenRows(1);
    accountSheet.getRange(1, 1, 1, 4).setFontWeight('bold');
  }

  const accountRows = getSheetRecords(SHEET_ACCOUNTS);
  const accounts = accountRows
    .filter((r) => {
      const st = String(r.status || '').trim().toLowerCase();
      return !st || st === 'active';
    })
    .map((r) => ({
      account_id: String(r.account_id || r.id || '').trim(),
      account_name: String(r.account_name || r.name || r.account || '').trim(),
      opening_balance: Number(r.opening_balance ?? r.balance ?? 0) || 0
    }))
    .filter((a) => a.account_name);

  const projectRows = getSheetRecords(SHEET_PROJECTS);
  const projects = projectRows
    .filter((r) => isProjectNotCancelled(r.status))
    .map((r) => {
      const projectName = String(r.project_name || r.name || '').trim();
      const customerName = String(
        r.khachhang || r['KhachHang'] || r['khách hàng'] || r.customer_name || r.customer || ''
      ).trim();
      return {
        project_name: projectName,
        customer_name: customerName
      };
    })
    .filter((p) => p.project_name);

  const order_categories = getOrderCategoriesFromSheet();

  const supplierSheetName =
    (typeof SHEET_SUPPLIERS !== 'undefined' && ss.getSheetByName(SHEET_SUPPLIERS) && SHEET_SUPPLIERS) ||
    (ss.getSheetByName('NhaCungCap') && 'NhaCungCap') ||
    (ss.getSheetByName('Nhà cung cấp') && 'Nhà cung cấp') ||
    'NhaCungCap';

  const supplierRows = getSheetRecords(supplierSheetName);
  const supplierSet = new Set();
  const recipients = [];

  supplierRows.forEach((r) => {
    const name = String(
      r.tennhacungcap || r['tên nhà cc'] || r['ten nha cc'] || r.name || r.supplier_name || ''
    ).trim();

    const category = String(
      r.theloai || r['thể loại hàng'] || r['the loai hang'] || r.category || ''
    ).trim();

    const address = String(
      r.diachi || r['địa chỉ'] || r['dia chi'] || r.address || ''
    ).trim();

    const totalOrders = parseSheetNumber(r.tongdonhang ?? 0);
    const totalPaid = parseSheetNumber(r.tongthanhtoan ?? 0);
    const remaining = parseSheetNumber(r.conlai ?? (totalOrders - totalPaid));

    if (!name) return;
    const key = name.toLowerCase();
    if (!supplierSet.has(key)) {
      supplierSet.add(key);
      recipients.push({
        id: String(r.id || '').trim(),
        name,
        category,
        address,
        total_orders: totalOrders,
        total_paid: totalPaid,
        remaining
      });
    }
  });

  const customers = getCustomersFromSheet();

  return jsonResponse({
    status: 'success',
    data: {
      accounts,
      projects,
      order_categories,
      recipients,
      customers
    }
  });
}

function ensureCustomerInSheet(customerName, extra = {}) {
  const cleanName = String(customerName || '').trim();
  if (!cleanName) return false;

  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_KHACH_HANG);

  if (!sheet) {
    sheet = ss.insertSheet(SHEET_KHACH_HANG);
    sheet.getRange(1, 1, 1, CUSTOMER_HEADERS.length).setValues([CUSTOMER_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, CUSTOMER_HEADERS.length).setFontWeight('bold');
  }

  const lastRow = sheet.getLastRow();
  let normalizedHeaders = CUSTOMER_HEADERS.map((h) => h.toLowerCase());

  if (lastRow >= 1 && sheet.getLastColumn() >= 1) {
    normalizedHeaders = sheet
      .getRange(1, 1, 1, sheet.getLastColumn())
      .getValues()[0]
      .map((h) => String(h).trim().toLowerCase());
  } else {
    sheet.getRange(1, 1, 1, CUSTOMER_HEADERS.length).setValues([CUSTOMER_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, CUSTOMER_HEADERS.length).setFontWeight('bold');
  }

  const nameColIdx = normalizedHeaders.findIndex((h) =>
    ['tenkh', 'ten kh', 'ten_kh', 'name', 'tên kh'].includes(h)
  );
  const targetNameIdx = nameColIdx !== -1 ? nameColIdx : 1;

  if (lastRow >= 2) {
    const existingNames = sheet
      .getRange(2, targetNameIdx + 1, lastRow - 1, 1)
      .getValues()
      .flat()
      .map((v) => String(v).trim().toLowerCase());

    if (existingNames.includes(cleanName.toLowerCase())) {
      return false;
    }
  }

  const newId = 'KH_' + Date.now();
  const newRow = normalizedHeaders.map((h, idx) => {
    if (h === 'id' || h === 'kh_id' || idx === 0) return newId;
    if (['tenkh', 'ten kh', 'ten_kh', 'name', 'tên kh'].includes(h) || idx === targetNameIdx) {
      return cleanName;
    }
    if (['diachi', 'dia chi', 'địa chỉ', 'address'].includes(h)) {
      return String(extra.address || '').trim();
    }
    if (['sdt', 'sđt', 'phone'].includes(h)) {
      return String(extra.phone || '').trim();
    }
    return '';
  });

  sheet.appendRow(newRow);
  return true;
}

function handleInsertIncome(payload) {
  const sender = String(payload.sender || '').trim();
  const amount = Number(payload.amount) || 0;
  const transferDate = String(payload.transfer_date || '').trim() ||
    Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  const projectName = String(payload.project_name || '').trim();
  const accountName = String(payload.account_name || '').trim();
  const note = String(payload.note || 'GhiChu').trim();
  const createdBy = String(payload.created_by || 'Admin').trim();

  if (!sender || amount <= 0 || !transferDate || !projectName || !accountName) {
    return jsonResponse({
      status: 'error',
      message: 'Vui lòng nhập đầy đủ người chuyển, mức chuyển (> 0), ngày chuyển, công trình và tài khoản nhận.'
    });
  }

  const sheet = getOrCreateYearlySheet(INCOME_PREFIX, transferDate, INCOME_HEADERS);
  const incomeId = 'INC_' + Date.now();
  const monthYear = formatMonthYear(transferDate);
  const createdAt = formatNowTimestamp();

  sheet.appendRow([
    incomeId,
    sender,
    amount,
    transferDate,
    monthYear,
    projectName,
    accountName,
    note,
    createdBy,
    createdAt
  ]);

  const isNewCustomerAdded = ensureCustomerInSheet(sender);

  const year = transferDate.slice(0, 4);
  CacheService.getScriptCache().remove(`account_summary_${year}`);

  return jsonResponse({
    status: 'success',
    message: isNewCustomerAdded
      ? `Đã lưu khoản thu và thêm "${sender}" vào bảng KhachHang.`
      : 'Đã lưu khoản thu thành công!',
    data: {
      id: incomeId,
      is_new_customer_added: isNewCustomerAdded
    }
  });
}

// ─── API POST: Lưu khoản chi & tự động thêm người nhận mới vào Users ─────────
function ensureRecipientInUsers(recipientName, { address = '', category = '' } = {}) {
  const cleanName = String(recipientName || '').trim();
  if (!cleanName) return false;

  const ss = getSpreadsheet();
  const sheetName = typeof SHEET_SUPPLIERS !== 'undefined' ? SHEET_SUPPLIERS : 'Nhà cung cấp';
  let supplierSheet = ss.getSheetByName(sheetName);

  const defaultHeaders = ['ID', 'supplier_name', 'address', 'category'];

  if (!supplierSheet) {
    supplierSheet = ss.insertSheet(sheetName);
    supplierSheet.getRange(1, 1, 1, defaultHeaders.length).setValues([defaultHeaders]);
    supplierSheet.setFrozenRows(1);
    supplierSheet.getRange(1, 1, 1, defaultHeaders.length).setFontWeight('bold');
  }

  const lastRow = supplierSheet.getLastRow();
  let normalizedHeaders = defaultHeaders.map((h) => h.toLowerCase());

  if (lastRow >= 1 && supplierSheet.getLastColumn() >= 1) {
    normalizedHeaders = supplierSheet
      .getRange(1, 1, 1, supplierSheet.getLastColumn())
      .getValues()[0]
      .map((h) => String(h).trim().toLowerCase());
  } else {
    supplierSheet.getRange(1, 1, 1, defaultHeaders.length).setValues([defaultHeaders]);
    supplierSheet.setFrozenRows(1);
    supplierSheet.getRange(1, 1, 1, defaultHeaders.length).setFontWeight('bold');
  }

  const nameColIdx = normalizedHeaders.findIndex((h) =>
    ['tên nhà cc', 'ten nha cc', 'tên nhà cung cấp', 'ten nha cung cap', 'name', 'supplier_name'].includes(h)
  );
  const targetNameIdx = nameColIdx !== -1 ? nameColIdx : 1; // Mặc định cột B

  // Kiểm tra trùng tên (không phân biệt hoa/thường và khoảng trắng)
  if (lastRow >= 2) {
    const existingNames = supplierSheet
      .getRange(2, targetNameIdx + 1, lastRow - 1, 1)
      .getValues()
      .flat()
      .map((v) => String(v).trim().toLowerCase());

    if (existingNames.includes(cleanName.toLowerCase())) {
      return false;
    }
  }

  const newId = 'NCC_' + Date.now();
  const newRow = normalizedHeaders.map((h, idx) => {
    if (h === 'id' || h === 'supplier_id' || idx === 0) return newId;
    if (
      ['tên nhà cc', 'ten nha cc', 'tên nhà cung cấp', 'ten nha cung cap', 'name', 'supplier_name'].includes(h) ||
      idx === targetNameIdx
    ) {
      return cleanName;
    }
    if (['địa chỉ', 'dia chi', 'address'].includes(h) || idx === 2) return String(address || '').trim();
    if (['thể loại hàng', 'the loai hang', 'category'].includes(h) || idx === 3) return String(category || '').trim();
    return '';
  });

  writeSupplierRow_(supplierSheet, newRow);
  return true;
}

function handleInsertExpense(payload) {
  const description = String(payload.description || '').trim();
  const amount = Number(payload.amount) || 0;
  const recipientMatch = resolveSupplier_(payload.recipient);
  const recipient = recipientMatch.name;
  const accountName = String(payload.account_name || '').trim();
  const expenseDate = String(payload.expense_date || '').trim() ||
    Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  const createdBy = String(payload.created_by || 'Admin').trim();

  const isQuocChienAccount = accountName.toLowerCase() === 'quốc chiến';

  if (!description || amount <= 0 || !accountName || (!isQuocChienAccount && !recipient)) {
    return jsonResponse({
      status: 'error',
      message: isQuocChienAccount
        ? 'Vui lòng nhập đầy đủ nội dung, mức chi (> 0) và tài khoản chi.'
        : 'Vui lòng nhập đầy đủ nội dung, mức chi (> 0), người nhận và tài khoản chi.'
    });
  }

  // 1. Ghi khoản chi vào KhoanChi_YYYY / Expenses_YYYY
  const sheet = getOrCreateYearlySheet(EXPENSE_PREFIX, expenseDate, EXPENSE_HEADERS);
  const expenseId = 'EXP_' + Date.now();
  const monthYear = formatMonthYear(expenseDate);
  const createdAt = formatNowTimestamp();

  sheet.appendRow([
    expenseId,
    expenseDate,
    monthYear,
    description,
    amount,
    recipient,
    accountName,
    createdBy,
    createdAt
  ]);

  // 2. Chỉ kiểm tra & tự động thêm người nhận mới nếu có nhập người nhận
  const isNewRecipientAdded = recipient ? ensureRecipientInUsers(recipient) : false;

  // 3. Xóa cache thống kê tài khoản năm tương ứng
  const year = expenseDate.slice(0, 4);
  CacheService.getScriptCache().remove(`account_summary_${year}`);

  return jsonResponse({
    status: 'success',
    message: (isNewRecipientAdded
      ? `Đã lưu khoản chi và thêm "${recipient}" vào danh sách Nhà Cung Cấp.`
      : 'Đã lưu khoản chi thành công!') + supplierNote_(payload.recipient, recipientMatch),
    data: {
      id: expenseId,
      is_new_recipient_added: isNewRecipientAdded
    }
  });
}

function handleInsertTransfer(payload) {
  const fromAccount = String(payload.from_account || '').trim();
  const toAccount = String(payload.to_account || '').trim();
  const amount = Number(payload.amount) || 0;
  const transferDate = String(payload.transfer_date || '').trim() ||
    Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  const note = String(payload.note || '').trim();
  const createdBy = String(payload.created_by || 'Admin').trim();

  if (!fromAccount || !toAccount) {
    return jsonResponse({
      status: 'error',
      message: 'Vui lòng chọn đầy đủ tài khoản chuyển và tài khoản nhận.'
    });
  }

  if (fromAccount === toAccount) {
    return jsonResponse({
      status: 'error',
      message: 'Tài khoản chuyển và tài khoản nhận không được trùng nhau.'
    });
  }

  if (amount <= 0) {
    return jsonResponse({
      status: 'error',
      message: 'Vui lòng nhập số tiền chuyển lớn hơn 0.'
    });
  }

  const sheet = getOrCreateTransferSheet();
  const transferId = 'TRF_' + Date.now();
  const monthYear = formatMonthYear(transferDate);
  const createdAt = formatNowTimestamp();

  sheet.appendRow([
    transferId,
    fromAccount,
    toAccount,
    amount,
    transferDate,
    monthYear,
    note,
    createdBy,
    createdAt
  ]);

  const year = transferDate.slice(0, 4);
  CacheService.getScriptCache().remove(`account_summary_${year}`);

  return jsonResponse({
    status: 'success',
    message: 'Đã lưu chuyển tiền thành công!',
    data: {
      id: transferId
    }
  });
}

function parseSheetNumber(val) {
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const cleaned = String(val || '').replace(/[^\d.-]/g, '');
  const num = Number(cleaned);
  return isNaN(num) ? 0 : num;
}

function getAccountBalancesData() {
  const ss = getSpreadsheet();
  const accountRows = getSheetRecords(SHEET_ACCOUNTS);

  const balancesMap = {}; // key: accName.toLowerCase() -> number
  const accounts = [];

  accountRows.forEach((r) => {
    const st = String(r.status || '').trim().toLowerCase();
    if (st && st !== 'active') return;

    const accName = String(
      r.account_name || r.name || r.account || r.tentaikhoan || r['tên tài khoản'] || r['tài khoản'] || ''
    ).trim();
    if (!accName) return;

    const openingBalance = parseSheetNumber(
      r.opening_balance ?? r.balance ?? r.sodudau ?? r['số dư đầu'] ?? r['số dư'] ?? 0
    );
    const key = accName.toLowerCase();

    accounts.push({
      account_id: String(r.account_id || r.id || '').trim(),
      account_name: accName,
      opening_balance: openingBalance
    });
    balancesMap[key] = openingBalance;
  });

  const addBalance = (accName, delta) => {
    const key = String(accName || '').trim().toLowerCase();
    if (!key) return;
    if (Object.prototype.hasOwnProperty.call(balancesMap, key)) {
      balancesMap[key] += Number(delta) || 0;
    }
  };

  const incPrefix = (typeof INCOME_PREFIX !== 'undefined' ? INCOME_PREFIX : 'KhoanThu_').toLowerCase();
  const expPrefix = (typeof EXPENSE_PREFIX !== 'undefined' ? EXPENSE_PREFIX : 'KhoanChi_').toLowerCase();

  const allSheets = ss.getSheets();
  allSheets.forEach((sh) => {
    const rawName = sh.getName();
    const lowerName = rawName.trim().toLowerCase();

    // 1. Các sheet Khoản thu (KhoanThu_YYYY / Incomes_YYYY)
    if (
      lowerName.startsWith(incPrefix) ||
      /^khoanthu_\d{4}$/.test(lowerName) ||
      /^incomes?_\d{4}$/.test(lowerName)
    ) {
      const rows = getSheetRecords(rawName);
      rows.forEach((r) => {
        const acc =
          r.taikhoannhan || r.taikhoan || r.account_name || r.account ||
          r['tài khoản nhận'] || r['tài khoản'] || '';
        const amt = parseSheetNumber(
          r.giatri ?? r.amount ?? r.sotien ?? r.mucchuyen ??
          r['giá trị'] ?? r['mức chuyển'] ?? r['số tiền'] ?? 0
        );
        addBalance(acc, amt);
      });
    }
    // 2. Các sheet Khoản chi (KhoanChi_YYYY / Expenses_YYYY)
    else if (
      lowerName.startsWith(expPrefix) ||
      /^khoanchi_\d{4}$/.test(lowerName) ||
      /^expenses?_\d{4}$/.test(lowerName)
    ) {
      const rows = getSheetRecords(rawName);
      rows.forEach((r) => {
        const acc =
          r.taikhoanchi || r.taikhoan || r.account_name || r.account ||
          r['tài khoản chi'] || r['tài khoản'] || '';
        const amt = parseSheetNumber(
          r.giatri ?? r.mucchi ?? r.sotien ?? r.amount ??
          r['giá trị'] ?? r['mức chi'] ?? r['số tiền'] ?? 0
        );
        addBalance(acc, -amt);
      });
    }
  });

  // 3. Sheet Lưu chuyển tiền (Transfers / Transers)
  const transferSheetName = typeof SHEET_TRANSFERS !== 'undefined' ? SHEET_TRANSFERS : 'Transfers';
  const transferSheet = ss.getSheetByName(transferSheetName) || ss.getSheetByName('Transfers');
  if (transferSheet && transferSheet.getLastRow() >= 2) {
    const transferRows = getSheetRecords(transferSheet.getName());
    transferRows.forEach((r) => {
      const fromAcc = String(r['tài khoản chuyển'] || r.taikhoanchuyen || r.from_account || '').trim();
      const toAcc = String(r['tài khoản nhận'] || r.taikhoannhan || r.to_account || '').trim();

      // Bỏ qua dòng header tiếng Anh phụ nếu tồn tại ở row 2
      if (fromAcc === 'from_account' || toAcc === 'to_account') return;

      const amt = parseSheetNumber(
        r['mức chuyển'] ?? r.mucchuyen ?? r.giatri ?? r.amount ?? r['số tiền'] ?? 0
      );
      addBalance(fromAcc, -amt);
      addBalance(toAcc, amt);
    });
  }

  return accounts.map((acc) => {
    const key = acc.account_name.toLowerCase();
    return {
      account_id: acc.account_id,
      account_name: acc.account_name,
      opening_balance: acc.opening_balance,
      balance: balancesMap[key] ?? acc.opening_balance
    };
  });
}

function handleGetAccountBalances() {
  const list = getAccountBalancesData();
  return jsonResponse({
    status: 'success',
    data: list
  });
}

function formatSheetDateISO(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, TIMEZONE, 'yyyy-MM-dd');
  }
  const str = String(val).trim();
  const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, TIMEZONE, 'yyyy-MM-dd');
  }
  return str;
}

function shiftDateISO(baseDateStr, offsetDays) {
  const match = String(baseDateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  const baseDate = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  baseDate.setDate(baseDate.getDate() + Number(offsetDays || 0));
  return Utilities.formatDate(baseDate, TIMEZONE, 'yyyy-MM-dd');
}

function handleGetAccountTransactions(params) {
  const accountName = String(params.account_name || '').trim();
  const txType = String(params.type || 'expense').trim().toLowerCase(); // 'expense' | 'income'
  const rawRange = String(params.range || params.days || '').trim().toLowerCase();

  if (!accountName) {
    return jsonResponse({
      status: 'error',
      message: 'Thiếu tham số account_name.'
    });
  }

  const todayISO = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  let rangeDays = 0;
  if (rawRange === '7d' || rawRange === '7') rangeDays = 7;
  else if (rawRange === '30d' || rawRange === '30') rangeDays = 30;

  const startDateISO = rangeDays > 0 ? shiftDateISO(todayISO, -(rangeDays - 1)) : '';
  const yearParam = String(params.year || '').trim();

  // Xác định danh sách năm cần quét sheet
  const yearsToScan = new Set();
  if (rangeDays > 0) {
    yearsToScan.add(startDateISO.slice(0, 4));
    yearsToScan.add(todayISO.slice(0, 4));
  } else {
    yearsToScan.add(yearParam || todayISO.slice(0, 4));
  }

  const ss = getSpreadsheet();
  const targetAccLower = accountName.toLowerCase();
  const incPrefix = typeof INCOME_PREFIX !== 'undefined' ? INCOME_PREFIX : 'KhoanThu_';
  const expPrefix = typeof EXPENSE_PREFIX !== 'undefined' ? EXPENSE_PREFIX : 'KhoanChi_';

  const transactions = [];

  yearsToScan.forEach((yr) => {
    if (!yr) return;
    const candidates =
      txType === 'income'
        ? [`${incPrefix}${yr}`, `KhoanThu_${yr}`, `Incomes_${yr}`]
        : [`${expPrefix}${yr}`, `KhoanChi_${yr}`, `Expenses_${yr}`];

    const uniqueSheetNames = Array.from(new Set(candidates));
    const matchedSheetName = uniqueSheetNames.find((name) => Boolean(ss.getSheetByName(name)));
    if (!matchedSheetName) return;

    const rows = getSheetRecords(matchedSheetName);
    rows.forEach((r, idx) => {
      const rowNumber = idx + 2; // Dòng 1 là header nên dữ liệu bắt đầu từ dòng 2

      const rowAcc = String(
        txType === 'income'
          ? (r.taikhoannhan || r.taikhoan || r.account_name || r.account || r['tài khoản nhận'] || r['tài khoản'] || '')
          : (r.taikhoanchi || r.taikhoan || r.account_name || r.account || r['tài khoản chi'] || r['tài khoản'] || '')
      ).trim();

      if (!rowAcc || rowAcc.toLowerCase() !== targetAccLower) return;

      const rawDate =
        txType === 'income'
          ? (r.ngaynhan || r.transfer_date || r.date || r.ngay || r['ngày nhận'] || r['ngày chuyển'] || '')
          : (r.ngaychi || r.expense_date || r.date || r.ngay || r['ngày chi'] || r['ngày'] || '');

      const isoDate = formatSheetDateISO(rawDate);
      if (rangeDays > 0) {
        if (!isoDate || isoDate < startDateISO || isoDate > todayISO) return;
      }

      const txId = String(
        r.id || r.expense_id || r.income_id || r.ma || r['mã'] || ''
      ).trim();

      const amount = parseSheetNumber(
        r.giatri ?? r.amount ?? r.sotien ?? r.mucchi ?? r.mucchuyen ??
        r['giá trị'] ?? r['mức chi'] ?? r['mức chuyển'] ?? r['số tiền'] ?? 0
      );

      const recipient =
        txType === 'income'
          ? String(
              r.nguoichuyen || r.nguoi_chuyen || r['người chuyển'] ||
              r.khachhang || r.khach_hang || r['khách hàng'] ||
              r.sender || r.customer || ''
            ).trim()
          : String(
              r.nguoinhan || r.nguoi_nhan || r['người nhận'] ||
              r.nhacungcap || r.nha_cung_cap || r['nhà cung cấp'] || r['tên nhà cc'] ||
              r.recipient || r.supplier || ''
            ).trim();

      const contentParts =
        txType === 'income'
          ? [
              String(r.congtrinh || r.project_name || r['công trình'] || '').trim(),
              String(r.ghichu || r.note || r.description || r['ghi chú'] || '').trim()
            ]
          : [
              String(r.noidung || r.description || r.content || r['nội dung'] || '').trim(),
              String(r.ghichu || r.note || r['ghi chú'] || '').trim()
            ];

      const content = contentParts.filter(Boolean).join(' · ');

      transactions.push({
        id: txId,
        row_number: rowNumber,
        source: txType === 'income' ? 'income' : 'expense',
        date: isoDate,
        recipient,
        amount,
        content
      });
    });
  });

  // Tổng hợp thêm giao dịch từ bảng Transfers
  const transferSheetName = typeof SHEET_TRANSFERS !== 'undefined' ? SHEET_TRANSFERS : 'Transfers';
  const transferSheet = ss.getSheetByName(transferSheetName) || ss.getSheetByName('Transfers');
  if (transferSheet && transferSheet.getLastRow() >= 2) {
    const transferRows = getSheetRecords(transferSheet.getName());
    transferRows.forEach((r, idx) => {
      const rowNumber = idx + 2;
      const fromAcc = String(r['tài khoản chuyển'] || r.taikhoanchuyen || r.from_account || '').trim();
      const toAcc = String(r['tài khoản nhận'] || r.taikhoannhan || r.to_account || '').trim();

      if (!fromAcc || !toAcc || fromAcc === 'from_account' || toAcc === 'to_account') return;

      const isoDate = formatSheetDateISO(
        r['ngày chuyển'] || r.ngaychuyen || r.transfer_date || r.date || ''
      );

      if (rangeDays > 0) {
        if (!isoDate || isoDate < startDateISO || isoDate > todayISO) return;
      } else if (yearParam && isoDate && isoDate.slice(0, 4) !== yearParam) {
        return;
      }

      const trfId = String(
        r.id || r.transfer_id || r.ma || r['mã'] || ''
      ).trim();

      const amount = parseSheetNumber(
        r['mức chuyển'] ?? r.mucchuyen ?? r.giatri ?? r.amount ?? r['số tiền'] ?? 0
      );
      const note = String(r['ghi chú'] || r.ghichu || r.note || '').trim();

      if (txType === 'expense' && fromAcc.toLowerCase() === targetAccLower) {
        transactions.push({
          id: trfId,
          row_number: rowNumber,
          source: 'transfer',
          date: isoDate,
          recipient: toAcc,
          amount,
          content: note ? `Chuyển nội bộ · ${note}` : 'Chuyển nội bộ'
        });
      } else if (txType === 'income' && toAcc.toLowerCase() === targetAccLower) {
        transactions.push({
          id: trfId,
          row_number: rowNumber,
          source: 'transfer',
          date: isoDate,
          recipient: fromAcc,
          amount,
          content: note ? `Nhận chuyển nội bộ · ${note}` : 'Nhận chuyển nội bộ'
        });
      }
    });
  }

  transactions.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  return jsonResponse({
    status: 'success',
    data: transactions
  });
}

function findTargetTransactionSheetAndRow(ss, payload) {
  const source = String(payload.source || payload.type || '').trim().toLowerCase();
  const year = String(payload.year || String(payload.date || '').slice(0, 4) || new Date().getFullYear()).trim();
  const targetId = String(payload.id || '').trim();
  const rowNum = Number(payload.row_number) || 0;

  let sheet = null;
  if (source === 'transfer' || source === 'transfers') {
    const tName = typeof SHEET_TRANSFERS !== 'undefined' ? SHEET_TRANSFERS : 'Transfers';
    sheet = ss.getSheetByName(tName) || ss.getSheetByName('Transfers');
  } else if (source === 'income' || source === 'incomes') {
    const prefix = typeof INCOME_PREFIX !== 'undefined' ? INCOME_PREFIX : 'KhoanThu_';
    sheet = ss.getSheetByName(`${prefix}${year}`) || ss.getSheetByName(`KhoanThu_${year}`) || ss.getSheetByName(`Incomes_${year}`);
  } else {
    const prefix = typeof EXPENSE_PREFIX !== 'undefined' ? EXPENSE_PREFIX : 'KhoanChi_';
    sheet = ss.getSheetByName(`${prefix}${year}`) || ss.getSheetByName(`KhoanChi_${year}`) || ss.getSheetByName(`Expenses_${year}`);
  }

  if (!sheet || sheet.getLastRow() < 2) return null;

  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim().toLowerCase());
  const idColIdx = headers.findIndex((h) => ['id', 'expense_id', 'income_id', 'transfer_id', 'ma', 'mã'].includes(h));

  let foundRowIndex = -1;
  if (targetId && idColIdx !== -1) {
    for (let r = 1; r < values.length; r++) {
      if (String(values[r][idColIdx] || '').trim() === targetId) {
        foundRowIndex = r + 1;
        break;
      }
    }
  }
  if (foundRowIndex === -1 && rowNum >= 2 && rowNum <= sheet.getLastRow()) {
    foundRowIndex = rowNum;
  }
  if (foundRowIndex === -1) return null;

  return { sheet, headers, rowIndex: foundRowIndex, source };
}

function handleDeleteAccountTransaction(payload) {
  const ss = getSpreadsheet();
  const found = findTargetTransactionSheetAndRow(ss, payload);
  if (!found) {
    return jsonResponse({ status: 'error', message: 'Không tìm thấy dòng giao dịch cần xóa.' });
  }

  found.sheet.deleteRow(found.rowIndex);
  const year = String(payload.year || new Date().getFullYear()).trim();
  CacheService.getScriptCache().remove(`account_summary_${year}`);

  return jsonResponse({ status: 'success', message: 'Đã xóa giao dịch thành công.' });
}

function handleUpdateAccountTransaction(payload) {
  const ss = getSpreadsheet();
  const found = findTargetTransactionSheetAndRow(ss, payload);
  if (!found) {
    return jsonResponse({ status: 'error', message: 'Không tìm thấy dòng giao dịch cần cập nhật.' });
  }

  const { sheet, headers, rowIndex, source } = found;
  const rowValues = sheet.getRange(rowIndex, 1, 1, headers.length).getValues()[0];

  const newDate = String(payload.date || '').trim();
  const newAmount = Number(payload.amount) || 0;
  const newRecipient = String(payload.recipient || '').trim();
  const newContent = String(payload.content || '').trim();

  const setByAliases = (aliases, val) => {
    const idx = headers.findIndex((h) => aliases.includes(h));
    if (idx !== -1) rowValues[idx] = val;
  };

  if (source === 'transfer' || source === 'transfers') {
    setByAliases(['ngày chuyển', 'ngaychuyen', 'transfer_date', 'date', 'ngay'], newDate);
    setByAliases(['tháng/năm', 'thangnam', 'month_year'], formatMonthYear(newDate));
    setByAliases(['mức chuyển', 'mucchuyen', 'giatri', 'amount', 'số tiền'], newAmount);
    setByAliases(['ghi chú', 'ghichu', 'note'], newContent);
  } else if (source === 'income' || source === 'incomes') {
    setByAliases(['ngày nhận', 'ngaynhan', 'transfer_date', 'date', 'ngay'], newDate);
    setByAliases(['tháng/năm', 'thangnam', 'month_year'], formatMonthYear(newDate));
    setByAliases(['người chuyển', 'nguoichuyen', 'khachhang', 'sender', 'customer'], newRecipient);
    setByAliases(['giatri', 'amount', 'sotien', 'giá trị', 'số tiền'], newAmount);
    setByAliases(['ghi chú', 'ghichu', 'note', 'noidung', 'nội dung'], newContent);
  } else {
    setByAliases(['ngày chi', 'ngaychi', 'expense_date', 'date', 'ngay'], newDate);
    setByAliases(['tháng/năm', 'thangnam', 'month_year'], formatMonthYear(newDate));
    setByAliases(['người nhận', 'nguoinhan', 'recipient', 'nhacungcap', 'supplier'], resolveSupplier_(newRecipient).name);
    setByAliases(['giatri', 'amount', 'sotien', 'mucchi', 'giá trị', 'mức chi', 'số tiền'], newAmount);
    setByAliases(['nội dung', 'noidung', 'description', 'content', 'ghichu', 'ghi chú'], newContent);
  }

  sheet.getRange(rowIndex, 1, 1, headers.length).setValues([rowValues]);
  const year = String(payload.year || newDate.slice(0, 4) || new Date().getFullYear()).trim();
  CacheService.getScriptCache().remove(`account_summary_${year}`);

  return jsonResponse({ status: 'success', message: 'Đã cập nhật giao dịch thành công.' });
}

// ─── Helper kiểm tra trạng thái công trình (Lấy tất cả khác "Hủy") ─────────
function isProjectNotCancelled(statusVal) {
  const st = String(statusVal || '').trim().toLowerCase();
  const normalized = st
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  return ![
    'huy',
    'da huy',
    'cancelled',
    'canceled',
    'cancel'
  ].includes(normalized);
}

function getOrCreateProjectsSheet() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_PROJECTS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_PROJECTS);
    sheet.getRange(1, 1, 1, PROJECT_HEADERS.length).setValues([PROJECT_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, PROJECT_HEADERS.length).setFontWeight('bold');
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, PROJECT_HEADERS.length).setValues([PROJECT_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, PROJECT_HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

// Dùng cho dropdown chấm công (action=getProjects)
function getActiveProjects() {
  const rows = getSheetRecords(SHEET_PROJECTS);
  return rows
    .filter((r) => isProjectNotCancelled(r.status))
    .map((r) => String(r.project_name || r.name || '').trim())
    .filter(Boolean);
}

// Lấy toàn bộ danh sách công trình chi tiết (trạng thái khác "Hủy")
function getProjectsList() {
  const rows = getSheetRecords(SHEET_PROJECTS);
  const projects = [];

  rows.forEach((r, idx) => {
    if (!isProjectNotCancelled(r.status)) return;

    const projectName = String(r.project_name || r.name || '').trim();
    if (!projectName) return;

    projects.push({
      row_number: idx + 2,
      project_id: String(r.project_id || r.id || '').trim(),
      project_name: projectName,
      status: String(r.status || 'Đang báo giá').trim(),
      customer_name: String(r.khachhang || r['khách hàng'] || r.customer_name || '').trim(),
      address: String(r.diachi || r['địa chỉ'] || r.address || '').trim(),
      maps_link: String(r.maplink || r.maps_link || r['map link'] || '').trim(),
      info_link: String(r.infolink || '').trim(),
      quote_link: String(r.quotelink || r.quote_link || r['quote link'] || '').trim(),
      total_value: parseSheetNumber(r.tonggiatri ?? r.total_value ?? 0),
      created_by: String(r.nguoitao || r.created_by || '').trim(),
      created_at: String(r.ngaytao || r.created_at || '').trim()
    });
  });

  // Công trình mới nhất lên đầu
  return projects.reverse();
}

// ─── API GET: Lấy dữ liệu khởi tạo cho nhóm màn hình Công trình ──────────────
function handleGetProjectsInitData() {
  getOrCreateProjectsSheet();
  const projects = getProjectsList();
  const customers = getCustomersFromSheet();

  return jsonResponse({
    status: 'success',
    data: {
      projects,
      customers
    }
  });
}

// ─── API POST: Thêm công trình mới ───────────────────────────────────────────
function handleInsertProject(payload) {
  const customerName = String(payload.customer_name || payload.KhachHang || '').trim();
  const projectName = String(payload.project_name || '').trim();
  const status = String(payload.status || 'Đang báo giá').trim();
  const address = String(payload.address || payload.DiaChi || '').trim();
  const mapsLink = String(payload.maps_link || payload.MapLink || '').trim();
  const quoteLink = String(payload.quote_link || payload.QuoteLink || '').trim();
  const totalValue = parseSheetNumber(payload.total_value ?? payload.TongGiaTri ?? 0);
  const createdBy = String(payload.created_by || payload.NguoiTao || 'Admin').trim();

  if (!customerName || !projectName) {
    return jsonResponse({
      status: 'error',
      message: 'Vui lòng nhập đầy đủ Tên khách hàng và Tên công trình.'
    });
  }

  const sheet = getOrCreateProjectsSheet();
  const lastColumn = Math.max(sheet.getLastColumn(), PROJECT_HEADERS.length);
  const headers = sheet
    .getRange(1, 1, 1, lastColumn)
    .getValues()[0]
    .map((h) => String(h).trim().toLowerCase());

  const projectId = 'CT_' + Date.now();
  const createdAt = formatNowTimestamp();

  const rowValues = headers.map((h, idx) => {
    if (h === 'project_id' || h === 'id' || idx === 0) return projectId;
    if (h === 'project_name' || idx === 1) return projectName;
    if (h === 'status' || idx === 2) return status;
    if (h === 'khachhang' || h === 'customer_name' || idx === 3) return customerName;
    if (h === 'diachi' || h === 'address' || idx === 4) return address;
    if (h === 'maplink' || h === 'maps_link' || idx === 5) return mapsLink;
    if (h === 'quotelink' || h === 'quote_link' || idx === 6) return quoteLink;
    if (h === 'tonggiatri' || h === 'total_value' || idx === 7) return totalValue;
    if (h === 'nguoitao' || h === 'created_by' || idx === 8) return createdBy;
    if (h === 'ngaytao' || h === 'created_at' || idx === 9) return createdAt;
    return '';
  });

  sheet.appendRow(rowValues);

  // Tự động thêm khách hàng mới vào bảng KhachHang nếu chưa tồn tại
  const isNewCustomerAdded = ensureCustomerInSheet(customerName, { address });

  return jsonResponse({
    status: 'success',
    message: isNewCustomerAdded
      ? `Đã thêm công trình "${projectName}" và lưu khách hàng mới "${customerName}".`
      : `Đã thêm công trình "${projectName}" thành công!`,
    data: {
      project_id: projectId,
      is_new_customer_added: isNewCustomerAdded
    }
  });
}

// ─── Helper tìm dòng công trình theo project_id hoặc row_number ───────────────
function findTargetProjectRow(sheet, payload) {
  if (!sheet || sheet.getLastRow() < 2) return null;

  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim().toLowerCase());
  const idColIdx = headers.findIndex((h) => ['project_id', 'id'].includes(h));
  const targetId = String(payload.project_id || payload.id || '').trim();
  const rowNum = Number(payload.row_number) || 0;

  let foundRowIndex = -1;
  if (targetId && idColIdx !== -1) {
    for (let r = 1; r < values.length; r++) {
      if (String(values[r][idColIdx] || '').trim() === targetId) {
        foundRowIndex = r + 1;
        break;
      }
    }
  }

  if (foundRowIndex === -1 && rowNum >= 2 && rowNum <= sheet.getLastRow()) {
    foundRowIndex = rowNum;
  }

  if (foundRowIndex === -1) return null;
  return { headers, rowIndex: foundRowIndex };
}

// ─── API POST: Cập nhật thông tin công trình (Popup Edit) ────────────────────
function handleUpdateProject(payload) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_PROJECTS);
  const found = findTargetProjectRow(sheet, payload);

  if (!found) {
    return jsonResponse({
      status: 'error',
      message: 'Không tìm thấy công trình cần cập nhật.'
    });
  }

  const { headers, rowIndex } = found;
  const rowValues = sheet.getRange(rowIndex, 1, 1, headers.length).getValues()[0];

  const customerName = String(payload.customer_name || payload.KhachHang || '').trim();
  const projectName = String(payload.project_name || '').trim();
  const status = String(payload.status || '').trim();
  const address = String(payload.address || payload.DiaChi || '').trim();
  const mapsLink = String(payload.maps_link || payload.MapLink || '').trim();
  const quoteLink = String(payload.quote_link || payload.QuoteLink || '').trim();

  if (!customerName || !projectName) {
    return jsonResponse({
      status: 'error',
      message: 'Tên khách hàng và Tên công trình không được để trống.'
    });
  }

  const setByAliases = (aliases, val) => {
    const idx = headers.findIndex((h) => aliases.includes(h));
    if (idx !== -1) rowValues[idx] = val;
  };

  // Khách vừa chốt: website sẽ gọi tiếp createProjectInfo để tạo file và các đơn chờ đặt.
  const statusIdx = headers.findIndex((h) => ['status', 'trạng thái', 'trangthai'].includes(h));
  const isStarting = statusIdx !== -1 && isProjectStarting_(rowValues[statusIdx], status);

  setByAliases(['khachhang', 'khách hàng', 'customer_name'], customerName);
  setByAliases(['project_name', 'name'], projectName);
  if (status) setByAliases(['status', 'trạng thái', 'trangthai'], status);
  setByAliases(['diachi', 'địa chỉ', 'address'], address);
  setByAliases(['maplink', 'maps_link', 'map link'], mapsLink);
  setByAliases(['quotelink', 'quote_link', 'quote link'], quoteLink);

  if (payload.total_value !== undefined || payload.TongGiaTri !== undefined) {
    const totalVal = parseSheetNumber(payload.total_value ?? payload.TongGiaTri ?? 0);
    setByAliases(['tonggiatri', 'tổng giá trị', 'total_value'], totalVal);
  }

  sheet.getRange(rowIndex, 1, 1, headers.length).setValues([rowValues]);
  ensureCustomerInSheet(customerName, { address });

  return jsonResponse({
    status: 'success',
    message: 'Đã cập nhật thông tin công trình thành công!',
    data: { is_starting: isStarting }
  });
}

// ─── API POST: Xóa công trình ────────────────────────────────────────────────
function handleDeleteProject(payload) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_PROJECTS);
  const found = findTargetProjectRow(sheet, payload);

  if (!found) {
    return jsonResponse({
      status: 'error',
      message: 'Không tìm thấy công trình cần xóa.'
    });
  }

  sheet.deleteRow(found.rowIndex);

  return jsonResponse({
    status: 'success',
    message: 'Đã xóa công trình thành công.'
  });
}

function getOrderCategoriesFromSheet() {
  const sheetName = typeof SHEET_ORDER_CATEGORIES !== 'undefined'
    ? SHEET_ORDER_CATEGORIES
    : 'NhomHangHoa';
  const rows = getSheetRecords(sheetName);

  return rows
    .map((r) => {
      const categoryId = String(r.category_id || r.id || '').trim();
      const categoryName = String(
        r.category_name || r.name || r['tên phân loại'] || r['phân loại'] || ''
      ).trim();
      const status = String(r.status || r['trạng thái'] || '').trim();
      return { category_id: categoryId, category_name: categoryName, status };
    })
    .filter((item) => {
      if (!item.category_name) return false;
      const st = item.status.toLowerCase();
      return !st || st === 'active' || st === 'hoạt động' || st === 'enabled';
    });
}
