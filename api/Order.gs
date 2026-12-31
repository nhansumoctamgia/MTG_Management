function getOrCreateOrdersSheet() {
  const ss = getSpreadsheet();
  const sheetName = typeof SHEET_ORDERS !== 'undefined' ? SHEET_ORDERS : 'DonHang_2026';
  const headers = typeof ORDER_HEADERS !== 'undefined'
    ? ORDER_HEADERS
    : [
        'id', 'NgayDat', 'NgayNhan', 'ThangDat', 'NhaCungCap',
        'NoiDung', 'GiaTri', 'CongTrinh', 'PhanLoai', 'LinkHoaDoan',
        'NguoiNhap', 'NgayNhap'
      ];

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

function getOrderInvoiceFolder() {
  if (typeof ORDER_INVOICE_FOLDER_ID !== 'undefined' && ORDER_INVOICE_FOLDER_ID && ORDER_INVOICE_FOLDER_ID !== 'YOUR_ORDER_INVOICE_FOLDER_ID') {
    return DriveApp.getFolderById(ORDER_INVOICE_FOLDER_ID);
  }
  const folderName = 'HoaDon_DonHang_2026';
  const it = DriveApp.getFoldersByName(folderName);
  return it.hasNext() ? it.next() : DriveApp.createFolder(folderName);
}

function uploadOrderInvoiceImage(invoiceImage, orderId, createdFiles = []) {
  if (!invoiceImage || !invoiceImage.base64) return '';
  const folder = getOrderInvoiceFolder();
  const decoded = Utilities.base64Decode(invoiceImage.base64);
  const safeName = `${orderId}_${String(invoiceImage.fileName || 'invoice.jpg').replace(/[^\w.\-]/g, '_')}`;
  const blob = Utilities.newBlob(
    decoded,
    invoiceImage.mimeType || 'image/jpeg',
    safeName
  );
  const file = folder.createFile(blob);
  createdFiles.push(file);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

function handleGetOrdersData() {
  const sheet = getOrCreateOrdersSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return jsonResponse({ status: 'success', data: [] });
  }

  const values = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
  const rows = values
    .filter((r) => r.some((cell) => String(cell || '').trim() !== ''))
    .map((r) => {
      const orderDate = formatSheetDateISO(r[1]);
      const deliveryDate = formatSheetDateISO(r[2]);
      const monthYear = String(r[3] || '').trim() || (orderDate ? formatMonthYear(orderDate) : '');

      return {
        id: String(r[0] || '').trim(),
        NgayDat: orderDate,
        NgayNhan: deliveryDate,
        ThangDat: monthYear,
        NhaCungCap: String(r[4] || '').trim(),
        NoiDung: String(r[5] || '').trim(),
        GiaTri: parseSheetNumber(r[6]),
        CongTrinh: String(r[7] || '').trim(),
        PhanLoai: String(r[8] || '').trim(),
        LinkHoaDoan: String(r[9] || '').trim(),
        NguoiNhap: String(r[10] || '').trim(),
        NgayNhap: formatSheetDateISO(r[11])
      };
    })
    .reverse();

  return jsonResponse({
    status: 'success',
    data: rows
  });
}

function handleInsertOrder(payload) {
  const supplier = String(payload.NhaCungCap || payload.supplier || '').trim();
  const content = String(payload.NoiDung || payload.order_content || '').trim();
  const amount = parseSheetNumber(payload.GiaTri ?? payload.total_amount ?? 0);
  const projectName = String(payload.CongTrinh || payload.project_name || '').trim();
  const category = String(payload.PhanLoai || payload.category || '').trim();
  const rawOrderDate = String(payload.NgayDat || payload.order_date || '').trim();
  const orderDate = rawOrderDate ? formatSheetDateISO(rawOrderDate) : '';
  const deliveryDate = formatSheetDateISO(payload.NgayNhan || payload.delivery_date);
  const monthYear = String(payload.ThangDat || payload.month_year || '').trim() ||
    (orderDate ? formatMonthYear(orderDate) : '');
  const createdBy = String(payload.NguoiNhap || payload.created_by || 'Admin').trim();
  const createdAt = typeof formatNowTimestamp === 'function'
    ? formatNowTimestamp()
    : Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');

  if (!supplier || !content || amount < 0 ||
      (rawOrderDate && !/^\d{4}-\d{2}-\d{2}$/.test(orderDate))) {
    return jsonResponse({
      status: 'error',
      message: 'Vui lòng nhập Nhà cung cấp và Nội dung đơn; Tổng giá trị không được âm và Ngày đặt (nếu có) phải hợp lệ.'
    });
  }

  const sheet = getOrCreateOrdersSheet();
  const supplierMatch = resolveSupplier_(supplier);
  const supplierName = supplierMatch.name;
  const orderId = 'ORD_' + Date.now();

  let invoiceLink = String(payload.LinkHoaDoan || payload.invoice_link || '').trim();
  if (payload.invoice_image && payload.invoice_image.base64) {
    invoiceLink = uploadOrderInvoiceImage(payload.invoice_image, orderId);
  }

  sheet.appendRow([
    orderId,
    orderDate,
    deliveryDate,
    monthYear,
    supplierName,
    content,
    amount > 0 ? amount : '',
    projectName,
    category,
    invoiceLink,
    createdBy,
    createdAt
  ]);

  if (typeof ensureRecipientInUsers === 'function') {
    ensureRecipientInUsers(supplierName, { category });
  }

  return jsonResponse({
    status: 'success',
    message: 'Đã tạo đơn hàng thành công!' + supplierNote_(supplier, supplierMatch),
    data: {
      id: orderId,
      LinkHoaDoan: invoiceLink
    }
  });
}

function handleInsertOrdersBatch(payload) {
  const inputOrders = Array.isArray(payload.orders) ? payload.orders : [];
  if (inputOrders.length === 0) {
    return jsonResponse({ status: 'error', message: 'Hãy thêm ít nhất một đơn hàng.' });
  }
  if (inputOrders.length > 50) {
    return jsonResponse({ status: 'error', message: 'Mỗi lần chỉ có thể tạo tối đa 50 đơn hàng.' });
  }

  const createdByDefault = String(payload.created_by || 'Admin').trim() || 'Admin';
  const createdAt = typeof formatNowTimestamp === 'function'
    ? formatNowTimestamp()
    : Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  const validationErrors = [];
  const orders = inputOrders.map((input, index) => {
    const order = input && typeof input === 'object' ? input : {};
    const supplier = resolveSupplier_(order.supplier || order.NhaCungCap).name;
    const content = String(order.order_content || order.NoiDung || '').trim();
    const amount = parseSheetNumber(order.total_amount ?? order.GiaTri ?? 0);
    const projectName = String(order.project_name || order.CongTrinh || '').trim();
    const category = String(order.category || order.PhanLoai || '').trim();
    const rawOrderDate = String(order.order_date || order.NgayDat || '').trim();
    const orderDate = rawOrderDate ? formatSheetDateISO(rawOrderDate) : '';
    const rawDeliveryDate = String(order.delivery_date || order.NgayNhan || '').trim();
    const deliveryDate = rawDeliveryDate ? formatSheetDateISO(rawDeliveryDate) : '';

    if (!supplier || !content || amount < 0 || !category ||
        (rawOrderDate && !/^\d{4}-\d{2}-\d{2}$/.test(orderDate))) {
      validationErrors.push(
        `Dòng ${index + 1}: cần có nhà cung cấp, nội dung, phân loại; giá trị không được âm và ngày đặt (nếu có) phải hợp lệ.`
      );
    }
    if (rawDeliveryDate && !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) {
      validationErrors.push(`Dòng ${index + 1}: ngày nhận không hợp lệ.`);
    }

    return {
      supplier,
      content,
      amount,
      projectName,
      category,
      orderDate,
      deliveryDate,
      monthYear: orderDate ? formatMonthYear(orderDate) : '',
      createdBy: String(order.created_by || createdByDefault).trim() || createdByDefault,
      invoiceImage: order.invoice_image || null
    };
  });

  if (validationErrors.length > 0) {
    return jsonResponse({
      status: 'error',
      message: validationErrors.join(' ')
    });
  }

  const uploadedFiles = [];
  try {
    const timestamp = Date.now();
    const rows = orders.map((order, index) => {
      const orderId = `ORD_${timestamp}_${index + 1}`;
      const invoiceLink = order.invoiceImage?.base64
        ? uploadOrderInvoiceImage(order.invoiceImage, orderId, uploadedFiles)
        : '';
      return [
        orderId,
        order.orderDate,
        order.deliveryDate,
        order.monthYear,
        order.supplier,
        order.content,
        order.amount > 0 ? order.amount : '',
        order.projectName,
        order.category,
        invoiceLink,
        order.createdBy,
        createdAt
      ];
    });

    const sheet = getOrCreateOrdersSheet();
    const firstNewRow = sheet.getLastRow() + 1;
    sheet.getRange(firstNewRow, 1, rows.length, ORDER_HEADERS.length).setValues(rows);

    const recipientSyncErrors = [];
    if (typeof ensureRecipientInUsers === 'function') {
      const recipients = new Map();
      orders.forEach((order) => recipients.set(order.supplier.toLowerCase(), order));
      recipients.forEach((order) => {
        try {
          ensureRecipientInUsers(order.supplier, { category: order.category });
        } catch (error) {
          console.error(`Không đồng bộ được nhà cung cấp "${order.supplier}":`, error);
          recipientSyncErrors.push(order.supplier);
        }
      });
    }

    return jsonResponse({
      status: 'success',
      message: recipientSyncErrors.length > 0
        ? `Đã lưu ${orders.length} đơn hàng, nhưng chưa đồng bộ được nhà cung cấp: ${recipientSyncErrors.join(', ')}.`
        : `Đã tạo ${orders.length} đơn hàng thành công!`,
      data: {
        count: orders.length,
        ids: orders.map((_, index) => `ORD_${timestamp}_${index + 1}`)
      }
    });
  } catch (error) {
    uploadedFiles.forEach((file) => {
      try {
        file.setTrashed(true);
      } catch (cleanupError) {
        console.error('Không thể dọn ảnh hóa đơn khi lưu đơn hàng hàng loạt thất bại:', cleanupError);
      }
    });
    throw error;
  }
}

function handleUpdateOrder(payload) {
  const orderId = String(payload.id || '').trim();
  if (!orderId) {
    return jsonResponse({
      status: 'error',
      message: 'Thiếu mã đơn hàng (id).'
    });
  }

  const sheet = getOrCreateOrdersSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return jsonResponse({
      status: 'error',
      message: 'Không tìm thấy đơn hàng cần cập nhật.'
    });
  }

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  let targetRow = -1;
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim() === orderId) {
      targetRow = i + 2;
      break;
    }
  }

  if (targetRow === -1) {
    return jsonResponse({
      status: 'error',
      message: 'Không tìm thấy đơn hàng cần cập nhật.'
    });
  }

  const orderDate = formatSheetDateISO(payload.NgayDat || payload.order_date);
  const deliveryDate = formatSheetDateISO(payload.NgayNhan || payload.delivery_date);
  const monthYear = String(payload.ThangDat || payload.month_year || '').trim() ||
    (orderDate ? formatMonthYear(orderDate) : '');
  const amount = parseSheetNumber(payload.GiaTri ?? payload.total_amount ?? 0);
  const projectName = String(payload.CongTrinh || payload.project_name || '').trim();
  const invoiceLink = String(payload.LinkHoaDoan ?? payload.invoice_link ?? '').trim();

  // Có gửi ngày đặt thì ghi đúng như vậy, kể cả để trống (đơn chờ đặt hàng).
  const hasOrderDate = Object.prototype.hasOwnProperty.call(payload, 'NgayDat') ||
    Object.prototype.hasOwnProperty.call(payload, 'order_date');
  if (hasOrderDate) sheet.getRange(targetRow, 2).setValue(orderDate);
  sheet.getRange(targetRow, 3).setValue(deliveryDate);
  if (monthYear || hasOrderDate) sheet.getRange(targetRow, 4).setValue(monthYear);
  if (Object.prototype.hasOwnProperty.call(payload, 'NhaCungCap') ||
      Object.prototype.hasOwnProperty.call(payload, 'supplier')) {
    sheet.getRange(targetRow, 5).setValue(resolveSupplier_(payload.NhaCungCap ?? payload.supplier).name);
  }
  if (Object.prototype.hasOwnProperty.call(payload, 'NoiDung') ||
      Object.prototype.hasOwnProperty.call(payload, 'order_content')) {
    sheet.getRange(targetRow, 6).setValue(String(payload.NoiDung ?? payload.order_content ?? '').trim());
  }
  sheet.getRange(targetRow, 7).setValue(amount > 0 || orderDate ? amount : '');
  sheet.getRange(targetRow, 8).setValue(projectName);
  if (Object.prototype.hasOwnProperty.call(payload, 'PhanLoai') ||
      Object.prototype.hasOwnProperty.call(payload, 'category')) {
    sheet.getRange(targetRow, 9).setValue(String(payload.PhanLoai ?? payload.category ?? '').trim());
  }
  sheet.getRange(targetRow, 10).setValue(invoiceLink);

  return jsonResponse({
    status: 'success',
    message: 'Đã cập nhật đơn hàng thành công!'
  });
}

function handleDeleteOrder(payload) {
  const orderId = String(payload.id || '').trim();
  if (!orderId) {
    return jsonResponse({
      status: 'error',
      message: 'Thiếu mã đơn hàng (id).'
    });
  }
  const sheet = getOrCreateOrdersSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return jsonResponse({
      status: 'error',
      message: 'Không tìm thấy đơn hàng cần xóa.'
    });
  }

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim() === orderId) {
      sheet.deleteRow(i + 2);
      return jsonResponse({
        status: 'success',
        message: 'Đã xóa đơn hàng thành công!'
      });
    }
  }

  return jsonResponse({
    status: 'error',
    message: 'Không tìm thấy đơn hàng để xóa.'
  });
}

function handleDeleteWaitingOrders(payload) {
  const ids = Array.isArray(payload.ids)
    ? Array.from(new Set(payload.ids.map((id) => String(id || '').trim()).filter(Boolean)))
    : [];
  if (!ids.length) return jsonResponse({ status: 'error', message: 'Hãy chọn ít nhất một đơn hàng.' });

  const sheet = getOrCreateOrdersSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return jsonResponse({ status: 'error', message: 'Không tìm thấy các đơn hàng đã chọn.' });
  }
  const values = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  const rowsById = new Map();
  values.forEach((row, index) => {
    const id = String(row[0] || '').trim();
    if (!id) return;
    if (!rowsById.has(id)) rowsById.set(id, []);
    rowsById.get(id).push({ rowNumber: index + 2, orderDate: row[1], deliveryDate: row[2] });
  });

  const selected = ids.map((id) => ({ id, rows: rowsById.get(id) || [] }));
  const invalid = selected.filter(({ rows }) =>
    rows.length !== 1 || String(rows[0].orderDate || '').trim() || String(rows[0].deliveryDate || '').trim()
  );
  if (invalid.length) {
    return jsonResponse({
      status: 'error',
      message: `Không xóa được. Đơn đã chọn không còn ở trạng thái "Chờ đặt hàng" hoặc mã không hợp lệ: ${invalid.map(({ id }) => id).join(', ')}. Hãy tải lại danh sách.`
    });
  }

  const deleted = [];
  const failed = [];
  selected.map(({ id, rows }) => ({ id, rowNumber: rows[0].rowNumber }))
    .sort((a, b) => b.rowNumber - a.rowNumber)
    .forEach(({ id, rowNumber }) => {
      try {
        sheet.deleteRow(rowNumber);
        deleted.push(id);
      } catch (error) {
        failed.push({ id, message: error.message || String(error) });
      }
    });

  const message = failed.length
    ? `Đã xóa ${deleted.length}/${ids.length} đơn hàng; ${failed.length} đơn chưa xóa được.`
    : `Đã xóa ${deleted.length} đơn hàng chờ đặt hàng.`;
  return jsonResponse({
    status: failed.length ? 'error' : 'success',
    message,
    data: { deleted, failed }
  });
}