/**
 * Chống trùng nhà cung cấp.
 * Bỏ qua: chữ hoa/thường, dấu cách thừa, dấu cách quanh gạch nối, dấu chấm/phẩy.
 * KHÔNG bỏ qua dấu tiếng Việt: "Toàn" và "Toản" có thể là hai người khác nhau.
 */
function supplierKey_(name) {
  return String(name || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Khóa bỏ cả dấu tiếng Việt, chỉ dùng để cảnh báo tên gần giống. */
function supplierLooseKey_(name) {
  return supplierKey_(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

/** Tìm tên chuẩn trong danh sách. Trả về { name, similar }. */
function matchSupplier_(input, existingNames) {
  const clean = String(input || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const key = supplierKey_(clean);
  if (!key) return { name: clean, similar: '' };

  const names = existingNames.map((n) => String(n || '')).filter((n) => n.trim());
  // Ưu tiên tên gõ đúng y hệt, để chọn từ danh sách không bị chuyển sang tên thừa.
  const exact = names.find((n) => n.normalize('NFC').trim().toLowerCase() === clean.toLowerCase());
  const same = exact || names.find((n) => supplierKey_(n) === key);
  if (same) return { name: same, similar: '' };

  const looseKey = supplierLooseKey_(clean);
  const similar = names.find((n) => supplierLooseKey_(n) === looseKey) || '';
  return { name: clean, similar: similar };
}

/** Danh sách tên và các tên đã gộp, chỉ đọc bảng một lần cho mỗi yêu cầu. */
let supplierLookup_ = null;

function loadSupplierLookup_() {
  if (supplierLookup_) return supplierLookup_;
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_SUPPLIERS);
  const names = !sheet || sheet.getLastRow() < 2 ? []
    : sheet.getRange(2, 2, sheet.getLastRow() - 1, 1).getValues().flat().map(String).filter((n) => n.trim());

  // Tên cũ -> tên mới, lấy từ lịch sử gộp và đổi tên còn hiệu lực.
  const renamed = new Map();
  const log = ss.getSheetByName(SHEET_SUPPLIER_LOG);
  if (log && log.getLastRow() >= 2) {
    log.getRange(2, 1, log.getLastRow() - 1, SUPPLIER_LOG_HEADERS.length).getValues().forEach((r) => {
      const type = String(r[3]);
      const target = String(r[6]);
      if (String(r[8]) !== 'done' || !target || (type !== 'gop' && type !== 'sua')) return;
      const olds = String(r[4]) === SHEET_SUPPLIERS
        ? JSON.parse(String(r[7])).map((row) => row[1])
        : [r[5]];
      olds.forEach((old) => {
        const key = supplierKey_(old);
        if (key && key !== supplierKey_(target)) renamed.set(key, { target, type });
      });
    });
  }
  supplierLookup_ = { names, renamed };
  return supplierLookup_;
}

/**
 * Trả về { name, similar } với name là tên sẽ ghi vào bảng.
 * Thứ tự: tên có trong danh sách, rồi tên đã được gộp trước đây, cuối cùng mới là tên mới.
 */
function resolveSupplier_(input) {
  const lookup = loadSupplierLookup_();
  const listed = (name) => lookup.names.some((n) => supplierKey_(n) === supplierKey_(name));
  const result = matchSupplier_(input, lookup.names);
  if (!result.name || listed(result.name)) return result;

  let step = lookup.renamed.get(supplierKey_(result.name));
  if (step && step.type === 'gop') {
    const seen = new Set();
    while (step && !seen.has(step.target)) {
      seen.add(step.target);
      if (listed(step.target)) return matchSupplier_(step.target, lookup.names);
      step = lookup.renamed.get(supplierKey_(step.target));
    }
  }
  lookup.names.push(result.name); // các dòng sau trong cùng lần lưu sẽ dùng chung cách viết này
  return result;
}

/** Câu báo thêm cho người nhập khi tên được đổi hoặc gần giống tên đã có. */
function supplierNote_(input, match) {
  const typed = String(input || '').trim();
  if (match.name && match.name !== typed) return ' Tên "' + typed + '" được ghi thành "' + match.name + '".';
  if (match.similar) return ' Lưu ý: tên này gần giống "' + match.similar + '" đã có, hãy kiểm tra ở màn hình Nhà cung cấp.';
  return '';
}
