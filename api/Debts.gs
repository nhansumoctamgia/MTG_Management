function normalizeTextKey(val) {
  return String(val || '').trim().toLowerCase();
}

function getAllYearlyRowsByPrefix(prefix) {
  const ss = getSpreadsheet();
  const lowerPrefix = String(prefix || '').toLowerCase();
  const matchedSheets = ss.getSheets().filter((sh) => {
    const name = sh.getName().trim().toLowerCase();
    return name.startsWith(lowerPrefix) && /_\d{4}$/.test(name);
  });

  const all = [];
  matchedSheets.forEach((sh) => {
    const rows = getSheetRecords(sh.getName());
    rows.forEach((r) => all.push(r));
  });
  return all;
}

function getOrdersRawForDebts() {
  const sheetName = typeof SHEET_ORDERS !== 'undefined' ? SHEET_ORDERS : 'DonHang_2026';
  const rows = getSheetRecords(sheetName);
  return rows
    .filter((r) => Object.values(r).some((v) => String(v || '').trim() !== ''))
    .map((r) => {
      const orderDate = formatSheetDateISO(r.ngaydat || r.order_date || r['ngày đặt hàng'] || r['ngày đặt'] || '');
      const deliveryDate = formatSheetDateISO(r.ngaynhan || r.delivery_date || r['ngày nhận'] || '');
      const supplierName = String(
        r.nhacungcap || r['nhà cung cấp'] || r.supplier || r['tên nhà cc'] || ''
      ).trim();
      const content = String(
        r.noidung || r['nội dung'] || r.order_content || ''
      ).trim();
      const totalAmount = parseSheetNumber(
        r.giatri ?? r['giá trị'] ?? r['tổng đơn hàng'] ?? r.total_amount ?? 0
      );
      const projectName = String(
        r.congtrinh || r['công trình'] || r.project_name || ''
      ).trim();
      const category = String(
        r.phanloai || r['phân loại'] || r.category || ''
      ).trim();
      const invoiceLink = String(
        r.linkhoadoan || r.linkhoadon || r['link hóa đơn'] || r.invoice_link || ''
      ).trim();

      return {
        id: String(r.id || '').trim(),
        order_date: orderDate,
        delivery_date: deliveryDate,
        supplier_name: supplierName,
        content,
        total_amount: totalAmount,
        project_name: projectName,
        category,
        invoice_link: invoiceLink
      };
    });
}

function getExpensesRawForDebts() {
  const prefix = typeof EXPENSE_PREFIX !== 'undefined' ? EXPENSE_PREFIX : 'KhoanChi_';
  const rows = getAllYearlyRowsByPrefix(prefix);
  return rows
    .filter((r) => Object.values(r).some((v) => String(v || '').trim() !== ''))
    .map((r) => ({
      id: String(r.id || '').trim(),
      payment_date: formatSheetDateISO(r.ngaychi || r.expense_date || r['ngày chi'] || r['ngày thanh toán'] || ''),
      amount: parseSheetNumber(r.mucchi ?? r.giatri ?? r.amount ?? r['mức chi'] ?? r['mức thanh toán'] ?? 0),
      recipient: String(
        r.nguoinhan || r['người nhận'] || r.nhacungcap || r['nhà cung cấp'] || r.recipient || ''
      ).trim(),
      account_name: String(
        r.taikhoanchi || r.taikhoan || r['tài khoản chi'] || r['tài khoản thanh toán'] || r.account_name || ''
      ).trim(),
      content: String(r.noidung || r['nội dung'] || r.description || '').trim()
    }));
}

function getIncomesRawForDebts() {
  const prefix = typeof INCOME_PREFIX !== 'undefined' ? INCOME_PREFIX : 'KhoanThu_';
  const rows = getAllYearlyRowsByPrefix(prefix);
  return rows
    .filter((r) => Object.values(r).some((v) => String(v || '').trim() !== ''))
    .map((r) => ({
      id: String(r.id || '').trim(),
      sender: String(
        r.nguoichuyen || r['người chuyển'] || r.khachhang || r['khách hàng'] || r.sender || ''
      ).trim(),
      amount: parseSheetNumber(r.giatri ?? r.amount ?? r['giá trị'] ?? r['mức chuyển'] ?? 0),
      payment_date: formatSheetDateISO(r.ngaynhan || r.transfer_date || r['ngày nhận'] || r['ngày chuyển'] || ''),
      project_name: String(r.congtrinh || r['công trình'] || r.project_name || '').trim(),
      account_name: String(
        r.taikhoannhan || r.taikhoan || r['tài khoản nhận'] || r['tài khoản'] || r.account_name || ''
      ).trim(),
      note: String(r.ghichu || r['ghi chú'] || r.note || '').trim()
    }));
}

function getProjectsRawForDebts() {
  const rows = getSheetRecords(SHEET_PROJECTS);
  return rows
    .filter((r) => Object.values(r).some((v) => String(v || '').trim() !== ''))
    .map((r) => ({
      project_id: String(r.project_id || r.id || '').trim(),
      project_name: String(r.project_name || r['tên công trình'] || r.name || '').trim(),
      status: String(r.status || r['trạng thái'] || '').trim(),
      customer_name: String(
        r.khachhang || r['khách hàng'] || r.customer_name || ''
      ).trim(),
      total_value: parseSheetNumber(
        r.tonggiatri ?? r['tổng giá trị công trình'] ?? r['tổng giá trị'] ?? r.total_value ?? 0
      )
    }));
}

function getSuppliersDebtList() {
  const rows = getSheetRecords(SHEET_SUPPLIERS);
  const orders = getOrdersRawForDebts();
  const expenses = getExpensesRawForDebts();

  const orderTotalsByKey = {};
  orders.forEach((o) => {
    const k = normalizeTextKey(o.supplier_name);
    if (!k) return;
    orderTotalsByKey[k] = (orderTotalsByKey[k] || 0) + (Number(o.total_amount) || 0);
  });

  const paidTotalsByKey = {};
  expenses.forEach((ex) => {
    const k = normalizeTextKey(ex.recipient);
    if (!k) return;
    paidTotalsByKey[k] = (paidTotalsByKey[k] || 0) + (Number(ex.amount) || 0);
  });

  const mapByKey = new Map();

  rows.forEach((r) => {
    const name = String(
      r.tennhacungcap || r['tên nhà cung cấp'] || r['tên nhà cc'] || r['ten nha cc'] || r.name || r.supplier_name || ''
    ).trim();
    if (!name) return;

    const key = normalizeTextKey(name);
    const hasTongDon = r.tongdonhang !== undefined && String(r.tongdonhang).trim() !== '';
    const hasTongTT = r.tongthanhtoan !== undefined && String(r.tongthanhtoan).trim() !== '';
    const hasConLai = r.conlai !== undefined && String(r.conlai).trim() !== '';

    const totalOrders = hasTongDon ? parseSheetNumber(r.tongdonhang) : (orderTotalsByKey[key] || 0);
    const totalPaid = hasTongTT ? parseSheetNumber(r.tongthanhtoan) : (paidTotalsByKey[key] || 0);
    const remaining = hasConLai ? parseSheetNumber(r.conlai) : (totalOrders - totalPaid);

    mapByKey.set(key, {
      id: String(r.id || '').trim(),
      name,
      address: String(r.diachi || r['địa chỉ'] || r.address || '').trim(),
      category: String(r.theloai || r['thể loại'] || r['thể loại hàng'] || r.category || '').trim(),
      total_orders: totalOrders,
      total_paid: totalPaid,
      remaining
    });
  });

  // Bổ sung NCC phát sinh trên đơn hàng / khoản chi nếu chưa có trong bảng NhaCungCap
  Object.keys(orderTotalsByKey).forEach((key) => {
    if (!mapByKey.has(key)) {
      const sample = orders.find((o) => normalizeTextKey(o.supplier_name) === key);
      const totalOrders = orderTotalsByKey[key] || 0;
      const totalPaid = paidTotalsByKey[key] || 0;
      mapByKey.set(key, {
        id: '',
        name: sample ? sample.supplier_name : key,
        address: '',
        category: '',
        total_orders: totalOrders,
        total_paid: totalPaid,
        remaining: totalOrders - totalPaid
      });
    }
  });

  return Array.from(mapByKey.values()).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

function getCustomersDebtList() {
  const rows = getSheetRecords(SHEET_KHACH_HANG);
  const projects = getProjectsRawForDebts();
  const incomes = getIncomesRawForDebts();

  // Map công trình theo tên KH và cả theo tên công trình
  const projectValueByCustomerKey = {};
  const projectCustomerByProjectKey = {};

  projects.forEach((p) => {
    if (!isProjectNotCancelled(p.status) && !p.customer_name) return;
    const custKey = normalizeTextKey(p.customer_name);
    if (custKey && isProjectNotCancelled(p.status)) {
      projectValueByCustomerKey[custKey] =
        (projectValueByCustomerKey[custKey] || 0) + (Number(p.total_value) || 0);
    }
    const projKey = normalizeTextKey(p.project_name);
    if (projKey && custKey) {
      projectCustomerByProjectKey[projKey] = custKey;
    }
  });

  const paidTotalsByCustomerKey = {};
  incomes.forEach((inc) => {
    let custKey = normalizeTextKey(inc.sender);
    const projKey = normalizeTextKey(inc.project_name);
    if (!custKey && projKey && projectCustomerByProjectKey[projKey]) {
      custKey = projectCustomerByProjectKey[projKey];
    }
    if (!custKey) return;
    paidTotalsByCustomerKey[custKey] =
      (paidTotalsByCustomerKey[custKey] || 0) + (Number(inc.amount) || 0);
  });

  const mapByKey = new Map();

  rows.forEach((r) => {
    const name = String(
      r.tenkh || r['tên kh'] || r['ten kh'] || r.name || ''
    ).trim();
    if (!name) return;

    const key = normalizeTextKey(name);
    const hasTongCT = r.giatritongcongtrinh !== undefined && String(r.giatritongcongtrinh).trim() !== '';
    const hasTongTT = r.tongthanhtoan !== undefined && String(r.tongthanhtoan).trim() !== '';
    const hasConLai = r.conlai !== undefined && String(r.conlai).trim() !== '';

    const totalProjectsValue = hasTongCT
      ? parseSheetNumber(r.giatritongcongtrinh)
      : (projectValueByCustomerKey[key] || 0);
    const totalPaid = hasTongTT
      ? parseSheetNumber(r.tongthanhtoan)
      : (paidTotalsByCustomerKey[key] || 0);
    const remaining = hasConLai
      ? parseSheetNumber(r.conlai)
      : (totalProjectsValue - totalPaid);

    mapByKey.set(key, {
      id: String(r.id || '').trim(),
      name,
      address: String(r.diachi || r['địa chỉ'] || r.address || '').trim(),
      phone: String(r.sdt || r['sđt'] || r.phone || '').trim(),
      occupation: String(r.nghenghiep || r['nghề nghiệp'] || r.occupation || '').trim(),
      category: String(r.theloai || r['thể loại'] || r.category || '').trim(),
      total_projects_value: totalProjectsValue,
      total_paid: totalPaid,
      remaining
    });
  });

  Object.keys(projectValueByCustomerKey).forEach((key) => {
    if (!mapByKey.has(key)) {
      const sample = projects.find((p) => normalizeTextKey(p.customer_name) === key);
      const totalProjectsValue = projectValueByCustomerKey[key] || 0;
      const totalPaid = paidTotalsByCustomerKey[key] || 0;
      mapByKey.set(key, {
        id: '',
        name: sample ? sample.customer_name : key,
        address: '',
        phone: '',
        occupation: '',
        category: '',
        total_projects_value: totalProjectsValue,
        total_paid: totalPaid,
        remaining: totalProjectsValue - totalPaid
      });
    }
  });

  return Array.from(mapByKey.values()).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

function handleGetDebtsSummary() {
  const allSuppliers = getSuppliersDebtList();
  const allCustomers = getCustomersDebtList();
  const accounts = getAccountBalancesData();
  const projectRows = getSheetRecords(SHEET_PROJECTS).map((row) => ({
    project_id: String(row.project_id || row.id || '').trim(),
    project_name: String(row.project_name || row['tên công trình'] || row.name || '').trim(),
    status: String(row.status || row['trạng thái'] || '').trim(),
    remaining: parseSheetNumber(row.chiphiconlai ?? row['chi phí còn lại'] ?? 0)
  }));
  const plannedExpenses = projectRows.filter(
    (project) => project.project_name && project.remaining !== 0
  );

  const suppliers = allSuppliers.filter((s) => (Number(s.remaining) || 0) !== 0);
  const customers = allCustomers.filter((c) => (Number(c.remaining) || 0) !== 0);

  // Tổng toàn bộ danh sách (kể cả mục còn lại bằng 0)
  const totalSupplierDebt = allSuppliers.reduce((sum, s) => sum + (Number(s.remaining) || 0), 0);
  const totalCustomerDebt = allCustomers.reduce((sum, c) => sum + (Number(c.remaining) || 0), 0);
  const totalAccountBalance = accounts.reduce((sum, account) => sum + (Number(account.balance) || 0), 0);
  const totalPlannedExpense = projectRows.reduce((sum, project) => sum + project.remaining, 0);
  const totalAssets =
    totalAccountBalance + totalCustomerDebt - totalSupplierDebt - totalPlannedExpense;

  return jsonResponse({
    status: 'success',
    data: {
      total_account_balance: totalAccountBalance,
      total_supplier_debt: totalSupplierDebt,
      total_customer_debt: totalCustomerDebt,
      total_planned_expense: totalPlannedExpense,
      total_assets: totalAssets,
      accounts,
      suppliers,
      customers,
      planned_expenses: plannedExpenses
    }
  });
}

function handleGetSupplierDebtDetail(params) {
  const supplierName = String(params.supplier || params.name || '').trim();
  const supplierId = String(params.id || '').trim();

  if (!supplierName && !supplierId) {
    return jsonResponse({
      status: 'error',
      message: 'Thiếu thông tin nhà cung cấp.'
    });
  }

  const suppliers = getSuppliersDebtList();
  const matchedSupplier = suppliers.find((s) => {
    if (supplierId && s.id && s.id === supplierId) return true;
    return supplierName && normalizeTextKey(s.name) === normalizeTextKey(supplierName);
  });

  const resolvedName = matchedSupplier ? matchedSupplier.name : supplierName;
  const resolvedKey = normalizeTextKey(resolvedName);

  const orders = getOrdersRawForDebts()
    .filter((o) => normalizeTextKey(o.supplier_name) === resolvedKey)
    .sort((a, b) => String(b.order_date || '').localeCompare(String(a.order_date || '')));

  const payments = getExpensesRawForDebts()
    .filter((ex) => normalizeTextKey(ex.recipient) === resolvedKey)
    .sort((a, b) => String(b.payment_date || '').localeCompare(String(a.payment_date || '')));

  const totalOrders = orders.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);
  const totalPaid = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  return jsonResponse({
    status: 'success',
    data: {
      supplier: matchedSupplier || {
        id: supplierId,
        name: resolvedName,
        address: '',
        category: '',
        total_orders: totalOrders,
        total_paid: totalPaid,
        remaining: totalOrders - totalPaid
      },
      orders,
      payments
    }
  });
}

function handleGetCustomerDebtDetail(params) {
  const customerName = String(params.customer || params.name || '').trim();
  const customerId = String(params.id || '').trim();

  if (!customerName && !customerId) {
    return jsonResponse({
      status: 'error',
      message: 'Thiếu thông tin khách hàng.'
    });
  }

  const customers = getCustomersDebtList();
  const matchedCustomer = customers.find((c) => {
    if (customerId && c.id && c.id === customerId) return true;
    return customerName && normalizeTextKey(c.name) === normalizeTextKey(customerName);
  });

  const resolvedName = matchedCustomer ? matchedCustomer.name : customerName;
  const resolvedKey = normalizeTextKey(resolvedName);

  const projects = getProjectsRawForDebts()
    .filter((p) => normalizeTextKey(p.customer_name) === resolvedKey);

  const customerProjectKeys = new Set(
    projects.map((p) => normalizeTextKey(p.project_name)).filter(Boolean)
  );

  const payments = getIncomesRawForDebts()
    .filter((inc) => {
      const senderKey = normalizeTextKey(inc.sender);
      const projKey = normalizeTextKey(inc.project_name);
      return senderKey === resolvedKey || (projKey && customerProjectKeys.has(projKey));
    })
    .sort((a, b) => String(b.payment_date || '').localeCompare(String(a.payment_date || '')));

  const totalProjectsValue = projects
    .filter((p) => isProjectNotCancelled(p.status))
    .reduce((sum, p) => sum + (Number(p.total_value) || 0), 0);
  const totalPaid = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  return jsonResponse({
    status: 'success',
    data: {
      customer: matchedCustomer || {
        id: customerId,
        name: resolvedName,
        address: '',
        phone: '',
        occupation: '',
        category: '',
        total_projects_value: totalProjectsValue,
        total_paid: totalPaid,
        remaining: totalProjectsValue - totalPaid
      },
      projects,
      payments
    }
  });
}

// Hàm tiện ích đồng bộ lại các cột tổng hợp trên NhaCungCap & KhachHang
function handleRecalculateDebtsSummary() {
  const ss = getSpreadsheet();

  const supSheet = ss.getSheetByName(SHEET_SUPPLIERS);
  if (supSheet && supSheet.getLastRow() >= 2) {
    const orders = getOrdersRawForDebts();
    const expenses = getExpensesRawForDebts();
    const lastCol = supSheet.getLastColumn();
    const headers = supSheet.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h).trim().toLowerCase());
    const nameIdx = headers.findIndex((h) => ['tennhacungcap', 'tên nhà cung cấp', 'tên nhà cc', 'name'].includes(h));
    const ordIdx = headers.findIndex((h) => ['tongdonhang', 'tổng đơn hàng'].includes(h));
    const paidIdx = headers.findIndex((h) => ['tongthanhtoan', 'tổng thanh toán'].includes(h));
    const remIdx = headers.findIndex((h) => ['conlai', 'còn lại'].includes(h));

    if (nameIdx !== -1 && ordIdx !== -1 && paidIdx !== -1 && remIdx !== -1) {
      const dataRange = supSheet.getRange(2, 1, supSheet.getLastRow() - 1, lastCol);
      const vals = dataRange.getValues();
      vals.forEach((row) => {
        const key = normalizeTextKey(row[nameIdx]);
        if (!key) return;
        const tongDon = orders
          .filter((o) => normalizeTextKey(o.supplier_name) === key)
          .reduce((s, o) => s + (Number(o.total_amount) || 0), 0);
        const tongTT = expenses
          .filter((e) => normalizeTextKey(e.recipient) === key)
          .reduce((s, e) => s + (Number(e.amount) || 0), 0);
        row[ordIdx] = tongDon;
        row[paidIdx] = tongTT;
        row[remIdx] = tongDon - tongTT;
      });
      dataRange.setValues(vals);
    }
  }

  const custSheet = ss.getSheetByName(SHEET_KHACH_HANG);
  if (custSheet && custSheet.getLastRow() >= 2) {
    const projects = getProjectsRawForDebts();
    const incomes = getIncomesRawForDebts();
    const lastCol = custSheet.getLastColumn();
    const headers = custSheet.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h).trim().toLowerCase());
    const nameIdx = headers.findIndex((h) => ['tenkh', 'tên kh', 'name'].includes(h));
    const projValIdx = headers.findIndex((h) => ['giatritongcongtrinh', 'giá trị tổng công trình'].includes(h));
    const paidIdx = headers.findIndex((h) => ['tongthanhtoan', 'tổng thanh toán'].includes(h));
    const remIdx = headers.findIndex((h) => ['conlai', 'còn lại'].includes(h));

    if (nameIdx !== -1 && projValIdx !== -1 && paidIdx !== -1 && remIdx !== -1) {
      const dataRange = custSheet.getRange(2, 1, custSheet.getLastRow() - 1, lastCol);
      const vals = dataRange.getValues();
      vals.forEach((row) => {
        const key = normalizeTextKey(row[nameIdx]);
        if (!key) return;
        const custProjects = projects.filter((p) => normalizeTextKey(p.customer_name) === key);
        const projKeys = new Set(custProjects.map((p) => normalizeTextKey(p.project_name)).filter(Boolean));
        const tongCT = custProjects
          .filter((p) => isProjectNotCancelled(p.status))
          .reduce((s, p) => s + (Number(p.total_value) || 0), 0);
        const tongTT = incomes
          .filter((inc) => {
            const sk = normalizeTextKey(inc.sender);
            const pk = normalizeTextKey(inc.project_name);
            return sk === key || (pk && projKeys.has(pk));
          })
          .reduce((s, inc) => s + (Number(inc.amount) || 0), 0);
        row[projValIdx] = tongCT;
        row[paidIdx] = tongTT;
        row[remIdx] = tongCT - tongTT;
      });
      dataRange.setValues(vals);
    }
  }

  return jsonResponse({
    status: 'success',
    message: 'Đã đồng bộ lại tổng công nợ Nhà cung cấp và Khách hàng.'
  });
}
