/**
 * Khi khách chốt (công trình rời trạng thái "Đang tư vấn"): tạo file Thông tin công trình từ báo giá
 * và trả về các đơn dự kiến để người dùng chọn đơn cần tạo.
 * Phần bóc vật tư nằm ở ProjectInfo.gs.
 */
const PROJECT_INFO_HEADER = 'InfoLink'; // cột ở sheet CongTrinh lưu link file, tự thêm nếu chưa có

// Phân loại đơn theo nhóm vật tư, tên phải trùng sheet NhomHangHoa.
const WAITING_ORDER_CATEGORY = { VAN: 'Gỗ MDF', PK: 'Phụ kiện' };
const WAITING_ORDER_OTHER_CATEGORY = 'Nguyên vật liệu khác';

// Tên gọi ngắn trong nội dung đơn. Dòng khớp đầu tiên được dùng, không khớp thì lấy tên vật tư.
const WAITING_ORDER_LABELS = [
  ['VAN', /nep dan canh/, 'nẹp dán cạnh'],
  ['VAN', /picomat/, 'nhựa Picomat'],
  ['VAN', / alu /, 'tấm Alu'],
  ['VAN', /plywood/, 'ván Plywood'],
  ['VAN', /mdf/, 'ván MDF'],
  ['PK', / led /, 'Led'],
  ['PK', /ban le/, 'bản lề'],
  ['PK', / ray /, 'ray'],
  ['PK', /piston/, 'piston'],
  ['PK', /tay nam| num /, 'tay nắm'],
  ['PK', /grob|gia (xoong|bat|dao|gia vi)|thung gao/, 'giá kệ bếp']
];

function projectStatusKey_(status) {
  return String(status || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Đúng khi trạng thái đi từ "Đang tư vấn" sang một trạng thái thuộc tab Đang triển khai. */
function isProjectStarting_(oldStatus, newStatus) {
  const next = projectStatusKey_(newStatus);
  return projectStatusKey_(oldStatus) === 'dang tu van' &&
    next !== '' &&
    next !== 'dang tu van' &&
    next !== 'da ban giao' &&
    isProjectNotCancelled(newStatus);
}

/** Nội dung ngắn gọn, ví dụ: "Đặt ván MDF cho CT A", "Đặt phụ kiện (bản lề, ray) cho CT A". */
function waitingOrderContent_(items, projectName) {
  const boards = [];
  const accessories = [];
  const others = [];
  items.forEach((item) => {
    const key = VT_chuan(item.ten);
    const rule = WAITING_ORDER_LABELS.find((r) => r[0] === item.nhom && r[1].test(key));
    const label = rule ? rule[2] : item.ten.charAt(0).toLowerCase() + item.ten.slice(1);
    const list = item.nhom === 'VAN' ? boards : item.nhom === 'PK' ? accessories : others;
    if (!list.includes(label)) list.push(label);
  });
  const short = (list) => list.slice(0, 3).join(', ') + (list.length > 3 ? '...' : '');
  const parts = [];
  if (boards.length) parts.push(boards.join(', '));
  if (accessories.length) parts.push(`phụ kiện (${short(accessories)})`);
  if (others.length) parts.push(short(others));
  return `Đặt ${parts.join(' + ')} cho CT ${projectName}`;
}

/**
 * Gom vật tư "Chưa đặt" theo nhà cung cấp. Các đơn đã tạo hoặc vật tư cần xem lại sẽ không được đề xuất.
 */
function getWaitingOrderCandidates_(projectId, projectName, vatTu) {
  const groups = new Map();
  vatTu.forEach((item) => {
    if (item.trangThai !== 'Chưa đặt' || item.ncc === VT_XEM) return;
    if (!groups.has(item.ncc)) groups.set(item.ncc, []);
    groups.get(item.ncc).push(item);
  });

  const sheet = getOrCreateOrdersSheet();
  const lastRow = sheet.getLastRow();
  const existingIds = new Set(
    lastRow < 2 ? [] : sheet.getRange(2, 1, lastRow - 1, 1).getValues().map((r) => String(r[0]).trim())
  );
  return Array.from(groups, ([supplier, items]) => {
    const id = `AUTO_${projectId}_${VT_chuan(supplier).trim().replace(/ /g, '-')}`;
    return {
      id,
      supplier_key: VT_chuan(supplier).trim(),
      supplier: supplier === VT_CHUA_NCC ? '' : supplier,
      content: waitingOrderContent_(items, projectName),
      category: (items.every((item) => item.nhom === items[0].nhom) && WAITING_ORDER_CATEGORY[items[0].nhom]) ||
        WAITING_ORDER_OTHER_CATEGORY,
      items
    };
  }).filter((candidate) => !existingIds.has(candidate.id));
}

/**
 * Tạo các đơn được chọn. Để trống ngày đặt, ngày nhận, tổng đơn và link hóa đơn.
 */
function createWaitingOrders_(projectId, projectName, vatTu, createdBy, selectedSuppliers) {
  const selectedByKey = new Map();
  (Array.isArray(selectedSuppliers) ? selectedSuppliers : []).forEach((selection) => {
    const isLegacySelection = typeof selection === 'string';
    const supplierKey = String(
      isLegacySelection ? selection : selection?.supplier_key || ''
    ).trim();
    if (!supplierKey) return;
    selectedByKey.set(supplierKey, {
      supplier_key: supplierKey,
      supplier: isLegacySelection || !Object.prototype.hasOwnProperty.call(selection, 'supplier')
        ? null
        : String(selection.supplier || '').trim()
    });
  });
  const selected = Array.from(selectedByKey.values());
  if (!selected.length) throw new Error('Hãy chọn ít nhất một đơn hàng dự kiến.');

  const candidates = getWaitingOrderCandidates_(projectId, projectName, vatTu);
  const candidatesByKey = new Map(candidates.map((candidate) => [candidate.supplier_key, candidate]));
  const invalid = selected.filter((selection) => !candidatesByKey.has(selection.supplier_key));
  if (invalid.length) {
    throw new Error('Một số đơn dự kiến đã thay đổi hoặc được tạo trước đó. Hãy tải lại danh sách đơn.');
  }

  const rows = [];
  const createdAt = formatNowTimestamp();
  selected.forEach((selection) => {
    const candidate = candidatesByKey.get(selection.supplier_key);
    const supplier = selection.supplier === null ? candidate.supplier : selection.supplier;
    if (!supplier) {
      throw new Error('Vui lòng chọn nhà cung cấp cho tất cả đơn hàng đã chọn.');
    }
    rows.push([
      candidate.id,
      '',
      '',
      '',
      resolveSupplier_(supplier).name,
      candidate.content,
      '',
      projectName,
      candidate.category,
      '',
      createdBy || 'Admin',
      createdAt
    ]);
  });

  const sheet = getOrCreateOrdersSheet();
  const lastRow = sheet.getLastRow();
  if (rows.length > 0) {
    sheet.getRange(lastRow + 1, 1, rows.length, ORDER_HEADERS.length).setValues(rows);
  }
  return rows.map((row) => ({ supplier: row[4], content: row[5] }));
}

/** Vị trí cột InfoLink (tính từ 1), thêm cột vào cuối sheet CongTrinh nếu chưa có. */
function getInfoLinkColumn_(sheet) {
  const lastColumn = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map((h) => String(h).trim().toLowerCase());
  const idx = headers.indexOf(PROJECT_INFO_HEADER.toLowerCase());
  if (idx !== -1) return idx + 1;
  if (sheet.getMaxColumns() <= lastColumn) sheet.insertColumnAfter(lastColumn);
  sheet.getRange(1, lastColumn + 1).setValue(PROJECT_INFO_HEADER);
  return lastColumn + 1;
}

// ─── API POST: Tạo/cập nhật file Thông tin công trình, trả về đơn dự kiến ────
function handleCreateProjectInfo(payload) {
  const sheet = getOrCreateProjectsSheet();
  const found = findTargetProjectRow(sheet, payload);
  if (!found) {
    return jsonResponse({ status: 'error', message: 'Không tìm thấy công trình.' });
  }

  const { headers, rowIndex } = found;
  const values = sheet.getRange(rowIndex, 1, 1, headers.length).getValues()[0];
  const column = (names) => headers.findIndex((h) => names.includes(h));
  const read = (names) => {
    const idx = column(names);
    return idx === -1 ? '' : String(values[idx] || '').trim();
  };

  const projectName = read(['project_name', 'name']);
  const quoteLink = read(['quotelink', 'quote_link', 'quote link']);
  if (!quoteLink) {
    return jsonResponse({ status: 'error', message: 'Công trình chưa có link báo giá.' });
  }

  let projectId = read(['project_id', 'id']);
  if (!projectId) {
    projectId = 'CT_' + Date.now();
    sheet.getRange(rowIndex, column(['project_id', 'id']) + 1).setValue(projectId);
  }

  const linkColumn = getInfoLinkColumn_(sheet);
  const linkCell = sheet.getRange(rowIndex, linkColumn);
  const info = VT_taoFile(projectName, quoteLink, linkCell.getValue());
  linkCell.setValue(info.url);
  const orders = getWaitingOrderCandidates_(projectId, projectName, info.vatTu)
    .map(({ supplier_key, supplier, content }) => ({ supplier_key, supplier, content }));

  const unknown = info.vatTu.filter((v) => v.ncc === VT_XEM).map((v) => v.ten);
  const notes = unknown.length > 0
    ? [`Chưa nhận ra là vật tư gì nên chưa tạo đơn: ${unknown.join(', ')}.`].concat(info.nhac)
    : info.nhac;

  return jsonResponse({
    status: 'success',
    message: `${info.moi ? 'Đã tạo' : 'Đã cập nhật'} file Thông tin công trình. Có ${orders.length} đơn dự kiến chưa tạo.`,
    data: { info_link: info.url, orders, notes }
  });
}

// ─── API POST: Tạo các đơn dự kiến đã chọn ───────────────────────────────────
function handleCreateWaitingOrders(payload) {
  const sheet = getOrCreateProjectsSheet();
  const found = findTargetProjectRow(sheet, payload);
  if (!found) {
    return jsonResponse({ status: 'error', message: 'Không tìm thấy công trình.' });
  }

  const { headers, rowIndex } = found;
  const values = sheet.getRange(rowIndex, 1, 1, headers.length).getValues()[0];
  const read = (aliases) => {
    const idx = headers.findIndex((header) => aliases.includes(header));
    return idx === -1 ? '' : String(values[idx] || '').trim();
  };
  const projectName = read(['project_name', 'name']);
  const projectId = read(['project_id', 'id']);
  const quoteLink = read(['quotelink', 'quote_link', 'quote link']);
  const infoLinkColumn = headers.indexOf(PROJECT_INFO_HEADER.toLowerCase());
  const infoLink = infoLinkColumn === -1
    ? ''
    : String(values[infoLinkColumn] || '').trim();

  if (!projectName || !projectId) {
    return jsonResponse({ status: 'error', message: 'Thiếu mã hoặc tên công trình.' });
  }
  if (!quoteLink || !infoLink) {
    return jsonResponse({ status: 'error', message: 'Chưa có file Thông tin công trình cho công trình này.' });
  }

  const info = VT_taoFile(projectName, quoteLink, infoLink);
  const linkColumn = getInfoLinkColumn_(sheet);
  sheet.getRange(rowIndex, linkColumn).setValue(info.url);
  const orders = createWaitingOrders_(
    projectId,
    projectName,
    info.vatTu,
    String(payload.created_by || '').trim(),
    payload.selected_suppliers
  );
  const unknown = info.vatTu.filter((item) => item.ncc === VT_XEM).map((item) => item.ten);
  const notes = unknown.length > 0
    ? [`Chưa nhận ra là vật tư gì nên chưa tạo đơn: ${unknown.join(', ')}.`].concat(info.nhac)
    : info.nhac;

  return jsonResponse({
    status: 'success',
    message: `Đã tạo ${orders.length} đơn hàng.`,
    data: { info_link: info.url, orders, notes }
  });
}
