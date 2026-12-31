function normalizeProjectProfitKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function getProjectProfitCategoryGroups() {
  const categories = getSheetRecords(SHEET_ORDER_CATEGORIES);
  if (categories.length === 0) {
    throw new Error(`Sheet "${SHEET_ORDER_CATEGORIES}" không có dữ liệu phân nhóm chi phí.`);
  }
  const groupsByCategory = {};

  categories.forEach((row) => {
    const categoryGroup = normalizeProjectProfitKey(
      row.grouops || row.groups || row.group || row.group_name || ''
    ).replace(/\s/g, '');
    const categoryId = normalizeProjectProfitKey(row.category_id || row.id || '');
    const categoryName = normalizeProjectProfitKey(
      row.category_name || row.name || row['tên phân loại'] || row['phân loại'] || ''
    );
    if (!categoryGroup) return;

    if (categoryId) groupsByCategory[categoryId] = categoryGroup;
    if (categoryName) groupsByCategory[categoryName] = categoryGroup;
  });

  return groupsByCategory;
}

function getProjectProfitCategoryGroup(category, categoryGroups) {
  const categoryKey = normalizeProjectProfitKey(category);
  const sourceGroup = String(categoryGroups[categoryKey] || '').replace(/\s/g, '');
  if (!sourceGroup) {
    throw new Error(
      `Không tìm thấy nhóm cho phân loại "${category}". Kiểm tra category_name và grouops trong sheet "${SHEET_ORDER_CATEGORIES}".`
    );
  }

  if (sourceGroup === 'nguyenvatlieu') return 'material';
  if (sourceGroup === 'nhancong') return 'labor';

  // ChiPhiCoDinh, ChiPhiVanHanh, PhatSinh và nhóm khác gộp vào bảng Phát sinh.
  return 'other';
}

function getProjectProfitProjects() {
  return getSheetRecords(SHEET_PROJECTS)
    .map((row, idx) => ({
      row_number: idx + 2,
      project_id: String(row.project_id || row.id || '').trim(),
      project_name: String(row.project_name || row['tên công trình'] || row.name || '').trim(),
      status: String(row.status || row['trạng thái'] || '').trim(),
      customer_name: String(row.khachhang || row.customer_name || row['khách hàng'] || '').trim(),
      address: String(row.diachi || row.address || row['địa chỉ'] || '').trim(),
      total_value: parseSheetNumber(
        row.tonggiatri ?? row['tổng giá trị công trình'] ?? row['tổng giá trị'] ?? row.total_value ?? 0
      )
    }))
    .filter((project) => project.project_name && isProjectNotCancelled(project.status));
}

function getProjectProfitOrders() {
  const ss = getSpreadsheet();
  const orderSheetNames = ss.getSheets()
    .map((sheet) => sheet.getName())
    .filter((name) => /^DonHang_\d{4}$/i.test(name));
  const orders = [];

  orderSheetNames.forEach((sheetName) => {
    getSheetRecords(sheetName).forEach((row) => {
      const projectName = String(row.congtrinh || row['công trình'] || row.project_name || '').trim();
      const category = String(row.phanloai || row['phân loại'] || row.category || '').trim();
      if (!projectName) return;
      if (!category) return;

      orders.push({
        project_name: projectName,
        supplier: String(row.nhacungcap || row['nhà cung cấp'] || row.supplier || '').trim(),
        content: String(row.noidung || row['nội dung'] || row.order_content || '').trim(),
        amount: parseSheetNumber(row.giatri ?? row['giá trị'] ?? row.total_amount ?? 0),
        category
      });
    });
  });

  return orders;
}

function buildProjectProfitSummary(projects, orders, categoryGroups) {
  const ordersByProject = {};
  orders.forEach((order) => {
    const key = normalizeProjectProfitKey(order.project_name);
    if (!key) return;
    if (!ordersByProject[key]) {
      ordersByProject[key] = { material_cost: 0, labor_cost: 0, other_cost: 0 };
    }

    const group = getProjectProfitCategoryGroup(order.category, categoryGroups);
    ordersByProject[key][`${group}_cost`] += order.amount;
  });

  return projects.map((project) => {
    const costs = ordersByProject[normalizeProjectProfitKey(project.project_name)] || {
      material_cost: 0,
      labor_cost: 0,
      other_cost: 0
    };

    return {
      row_number: project.row_number,
      project_id: project.project_id,
      project_name: project.project_name,
      status: project.status,
      customer_name: project.customer_name,
      address: project.address,
      total_value: project.total_value,
      material_cost: costs.material_cost,
      labor_cost: costs.labor_cost,
      other_cost: costs.other_cost
    };
  });
}

function handleGetProjectProfitSummary() {
  const projects = getProjectProfitProjects();
  const orders = getProjectProfitOrders();
  const categoryGroups = getProjectProfitCategoryGroups();

  return jsonResponse({
    status: 'success',
    data: buildProjectProfitSummary(projects, orders, categoryGroups)
  });
}

function handleGetProjectProfitDetails(params) {
  const projectId = String(params.project_id || '').trim();
  const projectName = String(params.project_name || '').trim();
  if (!projectId && !projectName) {
    return jsonResponse({
      status: 'error',
      message: 'Thiếu tham số project_id hoặc project_name.'
    });
  }

  const projects = getProjectProfitProjects();
  const project = projects.find((item) => projectId && item.project_id === projectId) ||
    projects.find((item) =>
      projectName && normalizeProjectProfitKey(item.project_name) === normalizeProjectProfitKey(projectName)
    );

  if (!project) {
    return jsonResponse({
      status: 'error',
      message: 'Không tìm thấy công trình.'
    });
  }

  const projectKey = normalizeProjectProfitKey(project.project_name);
  const categoryGroups = getProjectProfitCategoryGroups();
  const costs = getProjectProfitOrders()
    .filter((order) => normalizeProjectProfitKey(order.project_name) === projectKey)
    .map((order) => ({
      group: getProjectProfitCategoryGroup(order.category, categoryGroups),
      content: order.content,
      amount: order.amount,
      supplier: order.supplier
    }));

  return jsonResponse({
    status: 'success',
    data: {
      project,
      costs
    }
  });
}
