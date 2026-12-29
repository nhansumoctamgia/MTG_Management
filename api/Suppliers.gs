/**
 * Màn hình Nhà cung cấp: danh sách, sửa, xóa, gộp trùng, hoàn tác.
 * Đổi tên hoặc gộp sẽ cập nhật mọi trang DonHang_YYYY và KhoanChi_YYYY.
 */
const SHEET_SUPPLIER_LOG = 'LichSuNhaCungCap';
const SUPPLIER_LOG_HEADERS = [
  'op_id', 'thoi_gian', 'nguoi_thuc_hien', 'loai', 'trang', 'ten_cu', 'ten_moi', 'chi_tiet', 'trang_thai'
];

/** Trang giao dịch theo năm, kèm vị trí các cột cần dùng (tính từ 0). */
function supplierTxSheets_() {
  const specs = [
    { prefix: 'donhang_', kind: 'order', name: ['nhacungcap'], amount: ['giatri'] },
    { prefix: 'khoanchi_', kind: 'expense', name: ['nguoinhan'], amount: ['mucchi'] }
  ];
  const out = [];
  getSpreadsheet().getSheets().forEach((sheet) => {
    const title = sheet.getName();
    const spec = specs.find((s) => title.toLowerCase().indexOf(s.prefix) === 0 && /_\d{4}$/.test(title));
    if (!spec) return;
    const values = sheet.getDataRange().getValues();
    const headers = (values[0] || []).map((h) => String(h).trim().toLowerCase());
    const idCol = headers.indexOf('id');
    const nameCol = headers.findIndex((h) => spec.name.indexOf(h) !== -1);
    const amountCol = headers.findIndex((h) => spec.amount.indexOf(h) !== -1);
    if (idCol === -1 || nameCol === -1 || amountCol === -1) {
      throw new Error('Trang ' + title + ' thiếu cột id, tên nhà cung cấp hoặc số tiền.');
    }
    out.push({ sheet, title, kind: spec.kind, rows: values.slice(1), idCol, nameCol, amountCol });
  });
  return out;
}

/** Đọc 4 cột đầu (ID, Tên, Địa chỉ, Thể loại). Các cột tổng tiền là công thức nên không đụng tới. */
function readSupplierRows_() {
  const sheet = getSpreadsheet().getSheetByName(SHEET_SUPPLIERS);
  if (!sheet) throw new Error('Không tìm thấy trang ' + SHEET_SUPPLIERS + '.');
  const last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, 4).getValues();
  return { sheet, rows, items: rows.filter((r) => String(r[1]).trim()) };
}

/** Ghi lại danh sách liền nhau từ dòng 2, xóa trắng phần dư. Không xóa dòng để giữ công thức. */
function writeSupplierRows_(info, items) {
  const total = Math.max(info.rows.length, items.length);
  if (!total) return;
  const data = items.map((r) => r.slice(0, 4));
  while (data.length < total) data.push(['', '', '', '']);
  const max = info.sheet.getMaxRows();
  if (total + 1 > max) info.sheet.insertRowsAfter(max, total + 1 - max);
  info.sheet.getRange(2, 1, total, 4).setValues(data);
}

/** Thêm một nhà cung cấp vào dòng trống đầu tiên, ngay dưới danh sách. */
function writeSupplierRow_(sheet, row) {
  const last = sheet.getLastRow();
  const names = last < 2 ? [] : sheet.getRange(2, 2, last - 1, 1).getValues();
  let end = names.length;
  while (end > 0 && !String(names[end - 1][0]).trim()) end--;
  const target = end + 2;
  if (target > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
  sheet.getRange(target, 1, 1, 4).setValues([[row[0], row[1], row[2] || '', row[3] || '']]);
}

function supplierSummary_() {
  const map = new Map();
  readSupplierRows_().items.forEach((r) => {
    const name = String(r[1]);
    const key = normalizeTextKey(name);
    if (map.has(key)) return;
    map.set(key, {
      id: String(r[0]), name, address: String(r[2] || ''), category: String(r[3] || ''), in_list: true,
      order_count: 0, expense_count: 0, total_orders: 0, total_paid: 0
    });
  });
  supplierTxSheets_().forEach((tx) => tx.rows.forEach((row) => {
    const name = String(row[tx.nameCol]);
    const key = normalizeTextKey(name);
    if (!key) return;
    if (!map.has(key)) {
      map.set(key, {
        id: '', name, address: '', category: '', in_list: false,
        order_count: 0, expense_count: 0, total_orders: 0, total_paid: 0
      });
    }
    const item = map.get(key);
    const amount = parseSheetNumber(row[tx.amountCol]);
    if (tx.kind === 'order') { item.order_count++; item.total_orders += amount; }
    else { item.expense_count++; item.total_paid += amount; }
  }));
  const list = Array.from(map.values());
  list.forEach((s) => { s.remaining = s.total_orders - s.total_paid; });
  return list.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

function accentCount_(name) {
  return name.replace(/[\x00-\x7f]/g, '').length;
}

function supplierDuplicates_(suppliers) {
  const groups = new Map();
  suppliers.forEach((s) => {
    const loose = supplierLooseKey_(s.name);
    if (!groups.has(loose)) groups.set(loose, []);
    groups.get(loose).push(s);
  });
  const duplicates = [];
  groups.forEach((items) => {
    if (items.length < 2) return;
    const strict = new Set(items.map((s) => supplierKey_(s.name)));
    duplicates.push({
      level: strict.size === 1 ? 'same' : 'similar',
      names: items.map((s) => s.name),
      // Gợi ý giữ tên có nhiều giao dịch nhất, rồi tên có loại hàng, rồi tên viết đủ dấu
      suggested: items.slice().sort((a, b) =>
        (b.order_count + b.expense_count) - (a.order_count + a.expense_count) ||
        (b.category ? 1 : 0) - (a.category ? 1 : 0) ||
        accentCount_(b.name) - accentCount_(a.name))[0].name
    });
  });
  return duplicates;
}

function handleGetSuppliers() {
  const suppliers = supplierSummary_();
  return jsonResponse({
    status: 'success',
    data: { suppliers, duplicates: supplierDuplicates_(suppliers), categories: getOrderCategoriesFromSheet() }
  });
}

/** Tìm các ô cần đổi tên trong mọi trang giao dịch. Chưa ghi gì vào bảng. */
function planSupplierRename_(sourceKeys, target) {
  const plan = [];
  supplierTxSheets_().forEach((tx) => {
    const byOld = {};
    const cells = [];
    tx.rows.forEach((row, i) => {
      const old = String(row[tx.nameCol]);
      if (old === target || !sourceKeys.has(normalizeTextKey(old))) return;
      (byOld[old] = byOld[old] || []).push([String(row[tx.idCol]), i + 2]);
      cells.push(columnLetter_(tx.nameCol + 1) + (i + 2));
    });
    if (cells.length) plan.push({ sheet: tx.sheet, title: tx.title, cells, byOld });
  });
  return plan;
}

function columnLetter_(n) {
  let s = '';
  while (n > 0) { s = String.fromCharCode(65 + (n - 1) % 26) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/** Ghi nhật ký TRƯỚC rồi mới đổi dữ liệu, để lỗi giữa chừng vẫn hoàn tác được. */
function applySupplierRename_(type, sourceKeys, target, newItems, info, removedRows, user) {
  const plan = planSupplierRename_(sourceKeys, target);
  const opId = 'OP_' + Date.now() + '_' + Utilities.getUuid();
  const logRows = [];
  plan.forEach((p) => Object.keys(p.byOld).forEach((old) => {
    const rows = p.byOld[old];
    for (let i = 0; i < rows.length; i += 500) {
      logRows.push([opId, formatNowTimestamp(), user, type, p.title, old, target, JSON.stringify(rows.slice(i, i + 500)), 'done']);
    }
  }));
  logRows.push([opId, formatNowTimestamp(), user, type, SHEET_SUPPLIERS, removedRows.map((r) => r[1]).join(' + '), target,
    JSON.stringify(removedRows.map((r) => r.slice(0, 4).map(String))), 'done']);
  const logSheet = supplierLogSheet_();
  const start = logSheet.getLastRow() + 1;
  if (start + logRows.length - 1 > logSheet.getMaxRows()) {
    logSheet.insertRowsAfter(logSheet.getMaxRows(), logRows.length);
  }
  logSheet.getRange(start, 1, logRows.length, SUPPLIER_LOG_HEADERS.length).setNumberFormat('@').setValues(logRows);

  let changed = 0;
  plan.forEach((p) => {
    p.sheet.getRangeList(p.cells).setValue(target);
    changed += p.cells.length;
  });
  writeSupplierRows_(info, newItems);
  return { op_id: opId, changed_rows: changed };
}

function supplierLogSheet_() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_SUPPLIER_LOG);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_SUPPLIER_LOG);
    sheet.getRange(1, 1, 1, SUPPLIER_LOG_HEADERS.length).setValues([SUPPLIER_LOG_HEADERS]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function cleanSupplierName_(value) {
  return String(value || '').normalize('NFC').replace(/\s+/g, ' ').trim();
}

function supplierFail_(message) {
  return jsonResponse({ status: 'error', message });
}

function handleUpdateSupplier(payload) {
  const oldKey = normalizeTextKey(payload.old_name);
  const name = cleanSupplierName_(payload.name);
  if (!oldKey || !name) return supplierFail_('Thiếu tên nhà cung cấp.');
  if (/^[=+@<>]/.test(name)) return supplierFail_('Tên không được bắt đầu bằng các ký tự = + @ < >');

  const all = supplierSummary_();
  const current = all.find((s) => normalizeTextKey(s.name) === oldKey);
  if (!current) return supplierFail_('Không tìm thấy nhà cung cấp này. Hãy tải lại trang.');
  const clash = all.find((s) => normalizeTextKey(s.name) !== oldKey && supplierKey_(s.name) === supplierKey_(name));
  if (clash) return supplierFail_('Đã có nhà cung cấp "' + clash.name + '". Hãy dùng chức năng Gộp.');

  const info = readSupplierRows_();
  const before = info.items.filter((r) => normalizeTextKey(r[1]) === oldKey);
  const base = before[0] || ['NCC_' + Date.now(), '', '', ''];
  const updated = [base[0], name, String(payload.address ?? base[2] ?? ''), String(payload.category ?? base[3] ?? '')];
  const items = info.items.filter((r) => before.indexOf(r) === -1 || r === base)
    .map((r) => (r === base ? updated : r));
  if (!before.length) items.push(updated);

  const result = applySupplierRename_('sua', new Set([oldKey]), name, items, info, before, payload.created_by);
  return jsonResponse({ status: 'success', message: 'Đã lưu. Cập nhật ' + result.changed_rows + ' dòng giao dịch.', data: result });
}

function handleDeleteSupplier(payload) {
  const key = normalizeTextKey(payload.name);
  const current = supplierSummary_().find((s) => normalizeTextKey(s.name) === key);
  if (!key || !current || !current.in_list) return supplierFail_('Không tìm thấy nhà cung cấp này. Hãy tải lại trang.');
  if (current.order_count + current.expense_count > 0) {
    return supplierFail_('Nhà cung cấp đang có ' + (current.order_count + current.expense_count) + ' giao dịch nên không xóa được. Hãy dùng Gộp.');
  }
  const info = readSupplierRows_();
  const removed = info.items.filter((r) => normalizeTextKey(r[1]) === key);
  const result = applySupplierRename_('xoa', new Set(), '', info.items.filter((r) => removed.indexOf(r) === -1), info, removed, payload.created_by);
  return jsonResponse({ status: 'success', message: 'Đã xóa "' + current.name + '".', data: result });
}

function handleDeleteSuppliers(payload) {
  const names = Array.isArray(payload.names) ? payload.names : [];
  const keys = new Set(names.map(normalizeTextKey).filter(Boolean));
  if (keys.size === 0) return supplierFail_('Hãy chọn ít nhất một nhà cung cấp để xóa.');

  const all = supplierSummary_();
  const selected = Array.from(keys).map((key) => all.find((s) => normalizeTextKey(s.name) === key));
  const missing = Array.from(keys).filter((key, index) => !selected[index]);
  if (missing.length) {
    return supplierFail_('Không tìm thấy một số nhà cung cấp đã chọn. Hãy tải lại danh sách trước khi xóa.');
  }
  const notInList = selected.filter((s) => !s.in_list);
  if (notInList.length) {
    return supplierFail_('Chỉ xóa được nhà cung cấp trong danh sách; không thể xóa: ' +
      notInList.map((s) => s.name).join(', ') + '.');
  }
  const withTransactions = selected.filter((s) => s.order_count + s.expense_count > 0);
  if (withTransactions.length) {
    return supplierFail_('Không xóa nhà cung cấp đang có giao dịch. Cần gộp hoặc xử lý trước: ' +
      withTransactions.map((s) => s.name + ' (' + (s.order_count + s.expense_count) + ' giao dịch)').join(', ') + '.');
  }

  const info = readSupplierRows_();
  const removed = info.items.filter((r) => keys.has(normalizeTextKey(r[1])));
  const remaining = info.items.filter((r) => !keys.has(normalizeTextKey(r[1])));
  const result = applySupplierRename_('xoa', new Set(), '', remaining, info, removed, payload.created_by);
  return jsonResponse({
    status: 'success',
    message: 'Đã xóa ' + removed.length + ' nhà cung cấp.',
    data: result
  });
}

function handleMergeSuppliers(payload) {
  const target = cleanSupplierName_(payload.target);
  const names = Array.isArray(payload.names) ? payload.names : [];
  const all = supplierSummary_();
  const keys = new Set(names.map(normalizeTextKey).filter(Boolean));
  const known = new Set(all.map((s) => normalizeTextKey(s.name)));
  const unknown = names.filter((n) => !known.has(normalizeTextKey(n)));
  if (keys.size < 2) return supplierFail_('Hãy chọn ít nhất hai nhà cung cấp để gộp.');
  if (unknown.length) return supplierFail_('Không tìm thấy: ' + unknown.join(', ') + '. Hãy tải lại trang.');
  if (!keys.has(normalizeTextKey(target))) return supplierFail_('Tên giữ lại phải là một trong các tên đang gộp.');

  // Dùng đúng cách viết đang có trong danh sách
  const keep = all.find((s) => normalizeTextKey(s.name) === normalizeTextKey(target));
  const info = readSupplierRows_();
  const affected = info.items.filter((r) => keys.has(normalizeTextKey(r[1])));
  const base = affected.find((r) => normalizeTextKey(r[1]) === normalizeTextKey(keep.name)) || affected[0];
  const pick = (i) => String((base && base[i]) || (affected.find((r) => r[i]) || [])[i] || '');
  const merged = [base ? base[0] : 'NCC_' + Date.now(), keep.name, pick(2), pick(3)];
  const items = [];
  let placed = false;
  info.items.forEach((r) => {
    if (affected.indexOf(r) === -1) items.push(r);
    else if (!placed) { items.push(merged); placed = true; }
  });
  if (!placed) items.push(merged);

  const result = applySupplierRename_('gop', keys, keep.name, items, info, affected, payload.created_by);
  return jsonResponse({
    status: 'success',
    message: 'Đã gộp ' + keys.size + ' tên thành "' + keep.name + '", cập nhật ' + result.changed_rows + ' dòng giao dịch.',
    data: result
  });
}

function handleMergeAllSupplierDuplicates(payload) {
  const duplicates = supplierDuplicates_(supplierSummary_());
  if (duplicates.length === 0) return supplierFail_('Không còn nhóm nhà cung cấp trùng lặp để gộp.');

  let completed = 0;
  let changedRows = 0;
  for (const group of duplicates) {
    try {
      const response = handleMergeSuppliers({
        names: group.names,
        target: group.suggested,
        created_by: payload.created_by
      });
      const result = JSON.parse(response.getContent());
      if (result.status !== 'success') {
        return jsonResponse({
          status: 'error',
          message: 'Đã gộp ' + completed + '/' + duplicates.length + ' nhóm. Nhóm "' +
            group.names.join(' + ') + '" chưa gộp được: ' + result.message,
          data: { completed_groups: completed, refresh_required: true }
        });
      }
      completed++;
      changedRows += Number(result.data?.changed_rows) || 0;
    } catch (error) {
      return jsonResponse({
        status: 'error',
        message: 'Đã gộp ' + completed + '/' + duplicates.length +
          ' nhóm trước khi gặp lỗi: ' + (error.message || error),
        data: { completed_groups: completed, refresh_required: true }
      });
    }
  }

  return jsonResponse({
    status: 'success',
    message: 'Đã gộp toàn bộ ' + completed + ' nhóm trùng lặp, cập nhật ' + changedRows + ' dòng giao dịch.',
    data: { groups: completed, changed_rows: changedRows }
  });
}

function handleGetSupplierHistory() {
  const sheet = getSpreadsheet().getSheetByName(SHEET_SUPPLIER_LOG);
  const rows = !sheet || sheet.getLastRow() < 2 ? []
    : sheet.getRange(2, 1, sheet.getLastRow() - 1, SUPPLIER_LOG_HEADERS.length).getValues();
  const map = new Map();
  rows.forEach((r) => {
    const id = String(r[0]);
    if (!map.has(id)) {
      map.set(id, { op_id: id, time: String(r[1]), user: String(r[2]), type: String(r[3]), target: String(r[6]), sources: '', rows: 0, status: String(r[8]) });
    }
    const op = map.get(id);
    if (String(r[4]) === SHEET_SUPPLIERS) op.sources = String(r[5]);
    else op.rows += JSON.parse(String(r[7])).length;
  });
  return jsonResponse({ status: 'success', data: Array.from(map.values()).reverse().slice(0, 50) });
}

/** Chỉ hoàn tác thao tác gần nhất chưa hoàn tác, để tên không bị trả về sai thứ tự. */
function handleUndoSupplierChange(payload) {
  const logSheet = getSpreadsheet().getSheetByName(SHEET_SUPPLIER_LOG);
  if (!logSheet || logSheet.getLastRow() < 2) return supplierFail_('Chưa có thao tác nào để hoàn tác.');
  const logs = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, SUPPLIER_LOG_HEADERS.length).getValues();
  const active = logs.filter((r) => String(r[8]) === 'done');
  const opId = active.length ? String(active[active.length - 1][0]) : '';
  if (!opId || opId !== String(payload.op_id || '')) {
    return supplierFail_('Chỉ hoàn tác được thao tác gần nhất. Hãy tải lại trang.');
  }

  const op = active.filter((r) => String(r[0]) === opId);
  const target = String(op[0][6]);
  const txByTitle = {};
  supplierTxSheets_().forEach((tx) => { txByTitle[tx.title] = tx; });
  let restored = 0;
  let skipped = 0;

  op.filter((r) => String(r[4]) !== SHEET_SUPPLIERS).forEach((r) => {
    const tx = txByTitle[String(r[4])];
    const cells = [];
    JSON.parse(String(r[7])).forEach(([id, rowNumber]) => {
      const matches = (row) => row && String(row[tx.idCol]) === id && String(row[tx.nameCol]) === target;
      let index = tx && matches(tx.rows[rowNumber - 2]) ? rowNumber - 2 : -1;
      if (tx && index === -1 && id) {
        const found = tx.rows.map((row, i) => (matches(row) ? i : -1)).filter((i) => i !== -1);
        if (found.length === 1) index = found[0];
      }
      if (index === -1) { skipped++; return; }
      cells.push(columnLetter_(tx.nameCol + 1) + (index + 2));
    });
    if (cells.length) tx.sheet.getRangeList(cells).setValue(String(r[5]));
    restored += cells.length;
  });

  const listLog = op.find((r) => String(r[4]) === SHEET_SUPPLIERS);
  const oldRows = JSON.parse(String(listLog[7]));
  const info = readSupplierRows_();
  // Bỏ tên mới và các dòng trùng với tên cũ sắp trả lại, để không sinh ra dòng đôi.
  const drop = new Set([target].concat(oldRows.map((r) => r[1])).map(normalizeTextKey).filter(Boolean));
  const items = info.items.filter((r) => !drop.has(normalizeTextKey(r[1])));
  writeSupplierRows_(info, items.concat(oldRows));

  logs.forEach((r, i) => { if (String(r[0]) === opId) logSheet.getRange(i + 2, 9).setValue('undone'); });
  return jsonResponse({
    status: 'success',
    message: 'Đã hoàn tác ' + restored + ' dòng giao dịch.' + (skipped ? ' Bỏ qua ' + skipped + ' dòng đã bị sửa hoặc xóa sau đó.' : ''),
    data: { restored, skipped }
  });
}
