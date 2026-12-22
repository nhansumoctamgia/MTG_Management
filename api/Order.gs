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

function uploadOrderInvoiceImage(invoiceImage, orderId) {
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
  const todayISO = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  const orderDate = formatSheetDateISO(payload.NgayDat || payload.order_date) || todayISO;
  const deliveryDate = formatSheetDateISO(payload.NgayNhan || payload.delivery_date);
  const monthYear = String(payload.ThangDat || payload.month_year || '').trim() || formatMonthYear(orderDate);
  const createdBy = String(payload.NguoiNhap || payload.created_by || 'Admin').trim();
  const createdAt = typeof formatNowTimestamp === 'function'
    ? formatNowTimestamp()
    : Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');

  if (!supplier || !content || amount <= 0) {
    return jsonResponse({
      status: 'error',
      message: 'Vui lòng nhập đầy đủ Nhà cung cấp, Nội dung đơn và Tổng giá trị (> 0).'
    });
  }

  const sheet = getOrCreateOrdersSheet();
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
    supplier,
    content,
    amount,
    projectName,
    category,
    invoiceLink,
    createdBy,
    createdAt
  ]);

  if (typeof ensureRecipientInUsers === 'function') {
    ensureRecipientInUsers(supplier, { category });
  }

  return jsonResponse({
    status: 'success',
    message: 'Đã tạo đơn hàng thành công!',
    data: {
      id: orderId,
      LinkHoaDoan: invoiceLink
    }
  });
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

  if (orderDate) sheet.getRange(targetRow, 2).setValue(orderDate);
  sheet.getRange(targetRow, 3).setValue(deliveryDate);
  if (monthYear) sheet.getRange(targetRow, 4).setValue(monthYear);
  sheet.getRange(targetRow, 7).setValue(amount);
  sheet.getRange(targetRow, 8).setValue(projectName);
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