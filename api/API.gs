function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = params.action || 'getByDate';

    // ─── Màn hình Bảng lương ───
    const payrollGet = handlePayrollGet_(action, params);
    if (payrollGet) return payrollGet;

    if (action === 'getFinanceInitData') {
      return handleGetFinanceInitData();
    }

    if (action === 'getSuppliers') return handleGetSuppliers();
    if (action === 'getSupplierHistory') return handleGetSupplierHistory();

    if (action === 'getAccountBalances') {
      return handleGetAccountBalances();
    }

    if (action === 'getAccountTransactions') {
      return handleGetAccountTransactions(params);
    }

    // Màn hình Danh sách đơn hàng
    if (action === 'getOrdersData') {
      return handleGetOrdersData();
    }

    if (action === 'getProjectProfitSummary') {
      return handleGetProjectProfitSummary();
    }

    if (action === 'getProjectProfitDetails') {
      return handleGetProjectProfitDetails(params);
    }

    // Trả về danh sách tên công trình (trạng thái khác "Hủy") cho dropdown chấm công
    if (action === 'getProjects') {
      return jsonResponse({
        status: 'success',
        data: getActiveProjects()
      });
    }

    if (action === 'getOrderCategories') {
      return jsonResponse({
        status: 'success',
        data: getOrderCategoriesFromSheet()
      });
    }

    // Màn hình Danh sách & Thêm công trình: Lấy full thông tin công trình + danh sách khách hàng gợi ý
    if (action === 'getProjectsInitData') {
      return handleGetProjectsInitData();
    }

    if (action === 'getDebtsSummary') {
      return handleGetDebtsSummary();
    }

    if (action === 'getSupplierDebtDetail') {
      return handleGetSupplierDebtDetail(params);
    }

    if (action === 'getCustomerDebtDetail') {
      return handleGetCustomerDebtDetail(params);
    }

    if (action === 'getByDate') {
      const employeeName = (params.employee_name || '').trim();
      const workDate = (params.work_date || '').trim();

      if (!employeeName || !workDate) {
        return jsonResponse({
          status: 'error',
          message: 'Thiếu tham số employee_name hoặc work_date'
        });
      }

      const record = findAttendanceByDate(employeeName, workDate);

      if (record) {
        return jsonResponse({
          status: 'success',
          exists: true,
          data: record
        });
      }

      return jsonResponse({
        status: 'success',
        exists: false,
        data: {
          employee_name: employeeName,
          work_date: workDate,
          work_type: 'Cả ngày',
          work_days: 1,
          overtime_hours: 0,
          project_name: '',
          motorbike_km: 0,
          car_ride: 0,
          expense_amount: 0,
          note: ''
        }
      });
    }

    // Màn hình 2: Danh sách công hàng tháng
    if (action === 'getMonthlySummary') {
      const employeeName = (params.employee_name || '').trim();
      const year = (params.year || Utilities.formatDate(new Date(), TIMEZONE, 'yyyy')).trim();

      if (!employeeName) {
        return jsonResponse({
          status: 'error',
          message: 'Thiếu tham số employee_name'
        });
      }

      const summaryList = getMonthlySummary(employeeName, year);
      return jsonResponse({
        status: 'success',
        employee_name: employeeName,
        year: year,
        data: summaryList
      });
    }

    // Màn hình 3: Chi tiết hàng tháng
    if (action === 'getMonthlyDetails') {
      const employeeName = (params.employee_name || '').trim();
      const monthYear = (params.month_year || '').trim(); // Định dạng MM/YYYY
      let year = (params.year || '').trim();

      if (!employeeName) {
        return jsonResponse({
          status: 'error',
          message: 'Thiếu tham số employee_name'
        });
      }

      if (!year && monthYear) {
        const parts = monthYear.split('/');
        if (parts.length === 2 && parts[1].length === 4) {
          year = parts[1];
        }
      }

      if (!year) {
        year = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy');
      }

      const details = getMonthlyDetails(employeeName, year, monthYear);
      return jsonResponse({
        status: 'success',
        employee_name: employeeName,
        month_year: monthYear,
        year: year,
        data: details
      });
    }

    return jsonResponse({ status: 'error', message: 'Action không hợp lệ' });
  } catch (err) {
    return jsonResponse({ status: 'error', message: err.toString() });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let lockAcquired = false;
  try {
    lock.waitLock(10000);
    lockAcquired = true;

    const rawBody = e && e.postData ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);
    const action = payload.action || '';

    // ─── Màn hình Bảng lương ───
    const payrollPost = handlePayrollPost_(action, payload);
    if (payrollPost) return payrollPost;

    if (action === 'insertExpense') {
      return handleInsertExpense(payload);
    }

    if (action === 'insertIncome') {
      return handleInsertIncome(payload);
    }

    if (action === 'insertTransfer') {
      return handleInsertTransfer(payload);
    }

    if (action === 'updateAccountTransaction') {
      return handleUpdateAccountTransaction(payload);
    }

    if (action === 'deleteAccountTransaction') {
      return handleDeleteAccountTransaction(payload);
    }

    // ─── Các action CRUD cho nhóm màn hình Công trình ───
    if (action === 'insertProject') {
      return handleInsertProject(payload);
    }

    if (action === 'updateProject') {
      return handleUpdateProject(payload);
    }

    if (action === 'createProjectInfo') {
      return handleCreateProjectInfo(payload);
    }

    if (action === 'createWaitingOrders') {
      return handleCreateWaitingOrders(payload);
    }

    if (action === 'deleteProject') {
      return handleDeleteProject(payload);
    }

    // ─── Các action CRUD cho nhóm màn hình Đơn hàng ───
    if (action === 'insertOrder') {
      return handleInsertOrder(payload);
    }

    if (action === 'insertOrdersBatch') {
      return handleInsertOrdersBatch(payload);
    }

    if (action === 'updateOrder') {
      return handleUpdateOrder(payload);
    }

    if (action === 'deleteOrder') {
      return handleDeleteOrder(payload);
    }

    if (action === 'deleteWaitingOrders') {
      return handleDeleteWaitingOrders(payload);
    }

    if (action === 'recalculateDebtsSummary') {
      return handleRecalculateDebtsSummary(payload);
    }

    // ─── Màn hình Nhà cung cấp ───
    if (action === 'updateSupplier') return handleUpdateSupplier(payload);
    if (action === 'deleteSupplier') return handleDeleteSupplier(payload);
    if (action === 'deleteSuppliers') return handleDeleteSuppliers(payload);
    if (action === 'mergeSuppliers') return handleMergeSuppliers(payload);
    if (action === 'mergeAllSupplierDuplicates') return handleMergeAllSupplierDuplicates(payload);
    if (action === 'undoSupplierChange') return handleUndoSupplierChange(payload);

    // ─── Mặc định: Lưu chấm công ───
    const employeeName = (payload.employee_name || '').trim();
    const workDate = (payload.work_date || '').trim();

    if (!employeeName || !workDate) {
      return jsonResponse({
        status: 'error',
        message: 'Thiếu tên nhân viên hoặc ngày chấm công'
      });
    }

    const sheet = getAttendanceSheetByDate(workDate, true);
    const lookupKey = buildLookupKey(employeeName, workDate);
    const foundRowIndex = findRowIndexByKey(sheet, lookupKey);

    let existingId = '';
    if (foundRowIndex !== -1) {
      existingId = String(sheet.getRange(foundRowIndex, 1).getValue() || Date.now());
    }

    const parts = workDate.split('-');
    const monthYear = parts.length === 3 ? `${parts[1]}/${parts[0]}` : '';

    const workType = payload.work_type || 'Cả ngày';
    let workDays = Number(payload.work_days);
    if (isNaN(workDays)) {
      if (workType === 'Cả ngày') workDays = 1;
      else if (workType === 'Sáng' || workType === 'Chiều') workDays = 0.5;
      else workDays = 0;
    }

    const overtimeHours = Number(payload.overtime_hours) || 0;
    const projectName = (payload.project_name || '').trim();
    const motorbikeKm = Number(payload.motorbike_km) || 0;
    const carRide = payload.car_ride ? 1 : 0;
    const expenseAmount = Number(payload.expense_amount) || 0;
    const note = (payload.note || '').trim();
    const nowStr = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');

    const rowValues = [
      foundRowIndex !== -1 ? existingId : String(Date.now()), // A: id
      employeeName,                                           // B: employee_name
      workDate,                                               // C: work_date
      monthYear,                                              // D: month_year
      workType,                                               // E: work_type
      workDays,                                               // F: work_days
      overtimeHours,                                          // G: overtime_hours
      projectName,                                            // H: project_name
      motorbikeKm,                                            // I: motorbike_km
      carRide,                                                // J: car_ride
      expenseAmount,                                          // K: expense_amount
      note,                                                   // L: note
      nowStr,                                                 // M: created_at
      lookupKey                                               // N: lookup_key
    ];

    if (foundRowIndex !== -1) {
      sheet.getRange(foundRowIndex, 1, 1, rowValues.length).setValues([rowValues]);
      return jsonResponse({
        status: 'success',
        action: 'updated',
        message: 'Đã cập nhật dữ liệu chấm công'
      });
    }

    sheet.appendRow(rowValues);
    return jsonResponse({
      status: 'success',
      action: 'inserted',
      message: 'Đã lưu chấm công mới'
    });
  } catch (err) {
    const message = String(err && err.message || err);
    if (/lock|khóa/i.test(message)) {
      return jsonResponse({
        status: 'error',
        message: 'Hệ thống đang xử lý yêu cầu khác. Dữ liệu chưa được lưu; vui lòng đợi một chút rồi thử lại.'
      });
    }
    return jsonResponse({ status: 'error', message });
  } finally {
    if (lockAcquired) {
      try {
        // Ghi xong hẳn rồi mới nhả khóa, để người nhập kế tiếp thấy ngay nhà cung cấp vừa thêm.
        SpreadsheetApp.flush();
      } finally {
        lock.releaseLock();
      }
    }
  }
}
