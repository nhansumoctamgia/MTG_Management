// attendance.js - Toàn bộ logic cho các trang chấm công, thu chi, đơn hàng & tài chính

const API_URL = window.MTG_API_CONFIG?.apiUrl || '';
const FINANCE_INIT_CACHE_KEY = 'mtg_finance_init_cache_v1';
const FINANCE_INIT_TTL_MS = 5 * 60 * 1000; // 5 phút
const CHIEN_ACCOUNT_NAME = 'Quốc Chiến';

// ─── Utility ─────────────────────────────────────────────────────────────────

function getTodayISO() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatVND(num) {
  return new Intl.NumberFormat('vi-VN').format(Number(num) || 0) + ' ₫';
}

function parseVND(str) {
  const digits = String(str || '').replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

function attachCurrencyInput(inputEl, { allowZero = false } = {}) {
  if (!inputEl) return;
  inputEl.addEventListener('input', (e) => {
    const raw = parseVND(e.target.value);
    if (raw > 0) {
      e.target.value = raw.toLocaleString('vi-VN');
    } else {
      e.target.value = allowZero ? '0' : '';
    }
  });
}

function formatNumber(val) {
  const num = Number(val) || 0;
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
}

// Chuyển YYYY-MM-DD hoặc chuỗi ngày bất kỳ → DD/MM/YYYY (thứ)
function formatVietnameseDate(dateInput) {
  if (!dateInput) return '';
  const raw = String(dateInput).trim();
  const weekdays = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch.map(Number);
    const date = new Date(y, m - 1, d);
    const wd = !isNaN(date.getTime()) ? ` (${weekdays[date.getDay()]})` : '';
    return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}${wd}`;
  }

  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    const d = String(parsed.getDate()).padStart(2, '0');
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const y = parsed.getFullYear();
    return `${d}/${m}/${y} (${weekdays[parsed.getDay()]})`;
  }

  return raw;
}

function formatShortDateVN(isoDate) {
  if (!isoDate) return '';
  const match = String(isoDate).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [, y, m, d] = match;
    return `${d}/${m}/${y}`;
  }
  return String(isoDate);
}

// Chuẩn hoá hiển thị MM/YYYY
function formatMonthYearDisplay(val) {
  if (!val) return '';
  const str = String(val).trim();
  const matchSlash = str.match(/^(\d{1,2})\/(\d{4})$/);
  if (matchSlash) return `${matchSlash[1].padStart(2, '0')}/${matchSlash[2]}`;
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    return `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }
  return str;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getEl(id) {
  return document.getElementById(id);
}

function getEmployeeName() {
  return (
    window.EMPLOYEE_NAME ||
    localStorage.getItem('attendance_employee_name') ||
    ''
  ).trim();
}

function getCurrentUserName() {
  return getEmployeeName() || 'Admin';
}

function navigateBack(fallbackUrl = 'finance.html') {
  if (window.history.length > 1) {
    window.history.back();
  } else {
    window.location.href = fallbackUrl;
  }
}

function populateSelect(selectEl, items, { placeholder = '-- Chọn --', getValue, getLabel, selectedValue = '' } = {}) {
  if (!selectEl) return;
  selectEl.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>`;
  (Array.isArray(items) ? items : []).forEach((item) => {
    const val = getValue ? getValue(item) : item;
    const lbl = getLabel ? getLabel(item) : item;
    if (!val) return;
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = lbl;
    if (selectedValue && String(val) === String(selectedValue)) {
      opt.selected = true;
    }
    selectEl.appendChild(opt);
  });
}

async function fetchFinanceInitData({ forceRefresh = false } = {}) {
  if (!forceRefresh) {
    try {
      const raw = sessionStorage.getItem(FINANCE_INIT_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw);
        if (cached && cached.expiresAt > Date.now() && cached.payload) {
          return cached.payload;
        }
      }
    } catch {
      // Bỏ qua lỗi sessionStorage nếu trình duyệt chặn
    }
  }

  const res = await fetch(`${API_URL}?action=getFinanceInitData`);
  const json = await res.json();

  if (json && json.status === 'success' && json.data) {
    try {
      sessionStorage.setItem(
        FINANCE_INIT_CACHE_KEY,
        JSON.stringify({ expiresAt: Date.now() + FINANCE_INIT_TTL_MS, payload: json })
      );
    } catch {
      // Bỏ qua nếu đầy bộ nhớ
    }
  }
  return json;
}

async function postJson(payload) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  return res.json();
}

// ─── Trang chấm công (index.html / dont.html / ...) ──────────────────────────

function initAttendancePage() {
  const employeeName = getEmployeeName();
  window.EMPLOYEE_NAME = employeeName;

  const el = {
    form: getEl('attendanceForm'),
    summaryBtn: getEl('summaryBtn'),
    employeeNameDisplay: getEl('employeeNameDisplay'),
    workDate: getEl('workDate'),
    loadingDateText: getEl('loadingDateText'),
    customWorkDaysGroup: getEl('customWorkDaysGroup'),
    customWorkDays: getEl('customWorkDays'),
    overtimeHours: getEl('overtimeHours'),
    projectName: getEl('projectName'),
    motorbikeKm: getEl('motorbikeKm'),
    carRide: getEl('carRide'),
    expenseAmount: getEl('expenseAmount'),
    note: getEl('note'),
    saveBtn: getEl('saveBtn'),
    statusBanner: getEl('statusBanner')
  };

  if (el.summaryBtn) {
    el.summaryBtn.addEventListener('click', () => {
      window.location.href = `summary.html?employee_name=${encodeURIComponent(employeeName)}`;
    });
  }

  function showStatus(type, message) {
    el.statusBanner.className = `status-banner ${type}`;
    el.statusBanner.textContent = message;
  }

  function hideStatus() {
    el.statusBanner.className = 'status-banner';
    el.statusBanner.textContent = '';
  }

  function getSelectedWorkType() {
    const checked = document.querySelector('input[name="workType"]:checked');
    return checked ? checked.value : 'Cả ngày';
  }

  function setWorkType(workType, workDays) {
    const radios = document.querySelectorAll('input[name="workType"]');
    let matched = false;
    radios.forEach((r) => {
      if (r.value === workType) { r.checked = true; matched = true; }
    });
    if (!matched) {
      const other = document.querySelector('input[name="workType"][value="Khác"]');
      if (other) other.checked = true;
    }
    if (getSelectedWorkType() === 'Khác') {
      el.customWorkDaysGroup.classList.remove('hidden');
      el.customWorkDays.value = workDays ?? 0;
    } else {
      el.customWorkDaysGroup.classList.add('hidden');
      el.customWorkDays.value = '';
    }
  }

  function calculateWorkDays() {
    const type = getSelectedWorkType();
    if (type === 'Cả ngày') return 1;
    if (type === 'Sáng' || type === 'Chiều') return 0.5;
    if (type === 'Trống việc' || type === 'Nghỉ') return 0;
    return Number(el.customWorkDays.value) || 0;
  }

  function resetToDefaultForm(dateVal) {
    el.workDate.value = dateVal;
    setWorkType('Cả ngày', 1);
    el.overtimeHours.value = 0;
    el.projectName.value = el.projectName.options[0]?.value || '';
    el.motorbikeKm.value = 0;
    el.carRide.checked = false;
    el.expenseAmount.value = formatVND(0);
    el.note.value = '';
  }

  function fillFormWithData(data) {
    setWorkType(data.work_type || 'Cả ngày', data.work_days);
    el.overtimeHours.value = data.overtime_hours ?? 0;
    if (data.project_name) {
      const exists = Array.from(el.projectName.options).some(o => o.value === data.project_name);
      if (!exists) {
        const opt = document.createElement('option');
        opt.value = opt.textContent = data.project_name;
        el.projectName.appendChild(opt);
      }
      el.projectName.value = data.project_name;
    } else {
      el.projectName.value = '';
    }
    el.motorbikeKm.value = data.motorbike_km ?? 0;
    el.carRide.checked = Number(data.car_ride) === 1 || data.car_ride === true;
    el.expenseAmount.value = formatVND(data.expense_amount ?? 0);
    el.note.value = data.note || '';
  }

  async function loadProjects() {
    try {
      const res = await fetch(`${API_URL}?action=getProjects`);
      const json = await res.json();
      el.projectName.innerHTML = '<option value="">-- Chọn công trình --</option>';
      if (json.status === 'success' && Array.isArray(json.data)) {
        json.data.forEach((name) => {
          const opt = document.createElement('option');
          opt.value = opt.textContent = name;
          el.projectName.appendChild(opt);
        });
      }
    } catch {
      el.projectName.innerHTML = '<option value="">-- Không tải được công trình --</option>';
    }
  }

  async function fetchAttendanceByDate() {
    const dateVal = el.workDate.value;
    if (!dateVal || !employeeName) return;

    el.loadingDateText.classList.remove('hidden');
    hideStatus();

    try {
      const url = `${API_URL}?action=getByDate&employee_name=${encodeURIComponent(employeeName)}&work_date=${encodeURIComponent(dateVal)}`;
      const json = await (await fetch(url)).json();
      if (json.status === 'success') {
        if (json.exists && json.data) {
          fillFormWithData(json.data);
          showStatus('success', `Đã tải dữ liệu chấm công ngày ${dateVal}.`);
        } else {
          resetToDefaultForm(dateVal);
        }
      } else {
        showStatus('error', json.message || 'Lỗi khi lấy dữ liệu ngày chấm.');
      }
    } catch {
      showStatus('error', 'Không kết nối được API khi tải dữ liệu ngày.');
    } finally {
      el.loadingDateText.classList.add('hidden');
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    hideStatus();

    const dateVal = el.workDate.value;
    const workType = getSelectedWorkType();
    const workDays = calculateWorkDays();

    if (!dateVal) {
      showStatus('error', 'Vui lòng chọn ngày chấm.');
      return;
    }
    if (workType === 'Khác' && (isNaN(workDays) || workDays < 0)) {
      showStatus('error', 'Vui lòng nhập số công hợp lệ cho mục Khác.');
      return;
    }

    const payload = {
      employee_name: employeeName,
      work_date: dateVal,
      work_type: workType,
      work_days: workDays,
      overtime_hours: Number(el.overtimeHours.value) || 0,
      project_name: el.projectName.value,
      motorbike_km: Number(el.motorbikeKm.value) || 0,
      car_ride: el.carRide.checked ? 1 : 0,
      expense_amount: parseVND(el.expenseAmount.value),
      note: el.note.value.trim()
    };

    el.saveBtn.disabled = true;
    el.saveBtn.textContent = 'Đang lưu...';

    try {
      const json = await postJson(payload);
      if (json.status === 'success') {
        showStatus('success', json.message || 'Lưu chấm công thành công!');
      } else {
        showStatus('error', json.message || 'Lưu thất bại.');
      }
    } catch {
      showStatus('error', 'Lỗi kết nối khi gửi dữ liệu lên API.');
    } finally {
      el.saveBtn.disabled = false;
      el.saveBtn.textContent = 'Save';
    }
  }

  document.querySelectorAll('input[name="workType"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.value === 'Khác') {
        el.customWorkDaysGroup.classList.remove('hidden');
        if (!el.customWorkDays.value) el.customWorkDays.value = 0;
      } else {
        el.customWorkDaysGroup.classList.add('hidden');
      }
    });
  });

  el.workDate.addEventListener('change', fetchAttendanceByDate);
  attachCurrencyInput(el.expenseAmount, { allowZero: true });
  el.form.addEventListener('submit', handleSave);

  (async function () {
    if (el.employeeNameDisplay) el.employeeNameDisplay.textContent = employeeName || 'Chưa xác định';
    const editDate = localStorage.getItem('attendance_edit_date');
    if (editDate) {
      localStorage.removeItem('attendance_edit_date');
      el.workDate.value = editDate;
    } else {
      el.workDate.value = getTodayISO();
    }
    el.expenseAmount.value = formatVND(0);
    await loadProjects();
    await fetchAttendanceByDate();
  })();
}

// ─── Trang tổng hợp (summary.html) ───────────────────────────────────────────

function initSummaryPage() {
  const params = new URLSearchParams(window.location.search);
  const employeeName = (params.get('employee_name') || getEmployeeName()).trim();

  const el = {
    backBtn: getEl('backBtn'),
    employeeNameText: getEl('employeeNameText'),
    yearSelect: getEl('yearSelect'),
    loadingBox: getEl('loadingBox'),
    errorBox: getEl('errorBox'),
    emptyBox: getEl('emptyBox'),
    summaryTable: getEl('summaryTable'),
    summaryBody: getEl('summaryBody')
  };

  el.backBtn?.addEventListener('click', () => navigateBack('index.html'));

  function initYearOptions() {
    const currentYear = new Date().getFullYear();
    [currentYear - 1, currentYear, currentYear + 1].forEach((y) => {
      const opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = `Năm ${y}`;
      if (y === currentYear) opt.selected = true;
      el.yearSelect.appendChild(opt);
    });
  }

  function showError(msg) {
    el.loadingBox.classList.add('hidden');
    el.summaryTable.classList.add('hidden');
    el.emptyBox.classList.add('hidden');
    el.errorBox.textContent = msg;
    el.errorBox.classList.remove('hidden');
  }

  async function loadMonthlySummary() {
    if (!employeeName) {
      showError('Không xác định được tên nhân viên. Vui lòng quay lại màn hình chấm công.');
      return;
    }

    const selectedYear = el.yearSelect.value;
    el.loadingBox.classList.remove('hidden');
    el.errorBox.classList.add('hidden');
    el.emptyBox.classList.add('hidden');
    el.summaryTable.classList.add('hidden');
    el.summaryBody.innerHTML = '';

    try {
      const url = `${API_URL}?action=getMonthlySummary&employee_name=${encodeURIComponent(employeeName)}&year=${encodeURIComponent(selectedYear)}`;
      const json = JSON.parse(await (await fetch(url)).text());

      el.loadingBox.classList.add('hidden');

      if (json.status !== 'success') {
        showError(json.message || 'Lỗi khi tải dữ liệu tổng hợp.');
        return;
      }

      const list = Array.isArray(json.data) ? json.data : [];
      if (list.length === 0) { el.emptyBox.classList.remove('hidden'); return; }

      list.forEach((row) => {
        const monthLabel = formatMonthYearDisplay(row.month_year);
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td class="month-cell">${escapeHtml(monthLabel)}</td>
          <td class="num">${formatNumber(row.total_work_days)}</td>
          <td class="num">${formatNumber(row.total_overtime_hours)} giờ</td>
        `;
        tr.addEventListener('click', () => {
          window.location.href = `detail.html?employee_name=${encodeURIComponent(employeeName)}&month_year=${encodeURIComponent(monthLabel)}`;
        });
        el.summaryBody.appendChild(tr);
      });

      el.summaryTable.classList.remove('hidden');
    } catch (err) {
      showError(`Không kết nối được tới API: ${err.message || err}`);
    }
  }

  el.yearSelect.addEventListener('change', loadMonthlySummary);

  el.employeeNameText.textContent = employeeName || 'Chưa xác định';
  initYearOptions();
  loadMonthlySummary();
}

// ─── Trang chi tiết tháng (detail.html) ──────────────────────────────────────

function initDetailPage() {
  const params = new URLSearchParams(window.location.search);
  const employeeName = (params.get('employee_name') || getEmployeeName()).trim();
  const monthYear = (params.get('month_year') || '').trim();

  const el = {
    backBtn: getEl('backBtn'),
    employeeNameText: getEl('employeeNameText'),
    monthYearBadge: getEl('monthYearBadge'),
    summaryStrip: getEl('summaryStrip'),
    sumWorkDays: getEl('sumWorkDays'),
    sumOvertime: getEl('sumOvertime'),
    sumTransport: getEl('sumTransport'),
    sumExpense: getEl('sumExpense'),
    loadingBox: getEl('loadingBox'),
    errorBox: getEl('errorBox'),
    emptyBox: getEl('emptyBox'),
    dayList: getEl('dayList')
  };

  el.backBtn?.addEventListener('click', () => {
    const yearPart = monthYear.includes('/') ? monthYear.split('/')[1] : '';
    window.location.href = yearPart
      ? `summary.html?employee_name=${encodeURIComponent(employeeName)}&year=${encodeURIComponent(yearPart)}`
      : `summary.html?employee_name=${encodeURIComponent(employeeName)}`;
  });

  function showError(msg) {
    el.loadingBox.classList.add('hidden');
    el.summaryStrip.classList.add('hidden');
    el.dayList.classList.add('hidden');
    el.emptyBox.classList.add('hidden');
    el.errorBox.textContent = msg;
    el.errorBox.classList.remove('hidden');
  }

  function renderSummaryStrip(items) {
    let totalDays = 0, totalOt = 0, totalKm = 0, totalCar = 0, totalExp = 0;
    items.forEach((it) => {
      totalDays += Number(it.work_days) || 0;
      totalOt += Number(it.overtime_hours) || 0;
      totalKm += Number(it.motorbike_km) || 0;
      totalCar += Number(it.car_ride) ? 1 : 0;
      totalExp += Number(it.expense_amount) || 0;
    });
    el.sumWorkDays.textContent = `${formatNumber(totalDays)} công`;
    el.sumOvertime.textContent = `${formatNumber(totalOt)} giờ`;
    el.sumTransport.textContent = `${formatNumber(totalKm)} km · ${totalCar} lần`;
    el.sumExpense.textContent = formatVND(totalExp);
    el.summaryStrip.classList.remove('hidden');
  }

  async function loadMonthlyDetails() {
    if (!employeeName || !monthYear) {
      showError('Thiếu thông tin nhân viên hoặc tháng năm.');
      return;
    }

    el.loadingBox.classList.remove('hidden');
    el.errorBox.classList.add('hidden');
    el.emptyBox.classList.add('hidden');
    el.dayList.classList.add('hidden');
    el.summaryStrip.classList.add('hidden');
    el.dayList.innerHTML = '';

    try {
      const url = `${API_URL}?action=getMonthlyDetails&employee_name=${encodeURIComponent(employeeName)}&month_year=${encodeURIComponent(monthYear)}`;
      const json = JSON.parse(await (await fetch(url)).text());

      el.loadingBox.classList.add('hidden');

      if (json.status !== 'success') {
        showError(json.message || 'Lỗi khi tải chi tiết tháng.');
        return;
      }

      const list = Array.isArray(json.data) ? json.data : [];
      if (list.length === 0) { el.emptyBox.classList.remove('hidden'); return; }

      renderSummaryStrip(list);

      list.forEach((item) => {
        const card = document.createElement('div');
        card.className = 'day-card';
        card.innerHTML = `
          <div class="day-top">
            <div class="day-date">${escapeHtml(formatVietnameseDate(item.work_date))}</div>
            <div class="day-type-pill">${escapeHtml(item.work_type || 'Cả ngày')} · ${formatNumber(item.work_days)} công</div>
          </div>
          <div class="day-metrics">
            <span>Tăng ca: <strong>${formatNumber(item.overtime_hours)}h</strong></span>
            <span>Xe máy: <strong>${formatNumber(item.motorbike_km)} km</strong></span>
            <span>Ô tô: <strong>${Number(item.car_ride) === 1 ? 'Có' : 'Không'}</strong></span>
            <span>Chi hộ: <strong>${formatVND(item.expense_amount)}</strong></span>
          </div>
          ${item.project_name ? `<div class="day-project">Công trình: <strong>${escapeHtml(item.project_name)}</strong></div>` : ''}
          ${item.note ? `<div class="day-note">Ghi chú: ${escapeHtml(item.note)}</div>` : ''}
        `;
        if (item.work_date) {
          card.addEventListener('click', () => {
            localStorage.setItem('attendance_edit_date', item.work_date);
            window.location.href = 'index.html';
          });
        }
        el.dayList.appendChild(card);
      });

      el.dayList.classList.remove('hidden');
    } catch (err) {
      showError(`Không kết nối được tới API: ${err.message || err}`);
    }
  }

  el.employeeNameText.textContent = employeeName || 'Chưa xác định';
  el.monthYearBadge.textContent = monthYear || '--/----';
  loadMonthlyDetails();
}

// ─── 1. Trang Insert khoản chi (expense.html) ────────────────────────────────

function initExpensePage() {
  const isChienGroup = new URLSearchParams(window.location.search).get('group') === 'chien';
  const el = {
    backBtn: getEl('backBtn'),
    form: getEl('expenseForm'),
    description: getEl('description'),
    amountDisplay: getEl('amountDisplay'),
    recipient: getEl('recipient'),
    recipientList: getEl('recipientList'),
    accountName: getEl('accountName'),
    expenseDate: getEl('expenseDate'),
    submitBtn: getEl('submitBtn'),
    msgBox: getEl('msgBox')
  };

  if (isChienGroup) {
    el.recipient.required = false;
    el.recipient.closest('.form-group')?.querySelector('.req')?.classList.add('hidden');
  }

  let knownRecipients = [];

  function showMsg(text, type) {
    el.msgBox.textContent = text;
    el.msgBox.className = `msg ${type}`;
  }

  function hideMsg() {
    el.msgBox.className = 'msg';
    el.msgBox.textContent = '';
  }

  function renderRecipientDatalist(recipients) {
    if (!el.recipientList) return;
    el.recipientList.innerHTML = '';
    (Array.isArray(recipients) ? recipients : []).forEach((item) => {
      const name = typeof item === 'string' ? item : item.name;
      const role = typeof item === 'object' && item.role ? ` (${item.role})` : '';
      if (!name) return;
      const opt = document.createElement('option');
      opt.value = name;
      if (role) opt.label = `${name}${role}`;
      el.recipientList.appendChild(opt);
    });
  }

  el.backBtn?.addEventListener('click', () => navigateBack('finance.html'));
  attachCurrencyInput(el.amountDisplay);

  async function loadInitData({ forceRefresh = false } = {}) {
    try {
      const json = await fetchFinanceInitData({ forceRefresh });
      const accounts = json.data?.accounts || [];
      knownRecipients = json.data?.recipients || [];
      const availableAccounts = isChienGroup && !accounts.some(
        (account) => account.account_name === CHIEN_ACCOUNT_NAME
      )
        ? [{ account_name: CHIEN_ACCOUNT_NAME }, ...accounts]
        : accounts;

      populateSelect(el.accountName, availableAccounts, {
        placeholder: '-- Chọn tài khoản chi --',
        getValue: (a) => a.account_name,
        getLabel: (a) => a.account_name,
        selectedValue: isChienGroup ? CHIEN_ACCOUNT_NAME : ''
      });

      renderRecipientDatalist(knownRecipients);
    } catch {
      const fallbackAccounts = isChienGroup ? [{ account_name: CHIEN_ACCOUNT_NAME }] : [];
      populateSelect(el.accountName, fallbackAccounts, {
        placeholder: 'Lỗi tải tài khoản',
        getValue: (a) => a.account_name,
        getLabel: (a) => a.account_name,
        selectedValue: isChienGroup ? CHIEN_ACCOUNT_NAME : ''
      });
    }
  }

  el.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideMsg();

    const amount = parseVND(el.amountDisplay.value);
    const recipientName = el.recipient.value.trim();
    const selectedDate = el.expenseDate?.value || getTodayISO();

    if (amount <= 0) {
      showMsg('Vui lòng nhập mức chi lớn hơn 0.', 'error');
      return;
    }
    if (!recipientName && !isChienGroup) {
      showMsg('Vui lòng nhập hoặc chọn người nhận.', 'error');
      return;
    }
    if (!el.accountName.value) {
      showMsg('Vui lòng chọn tài khoản chi.', 'error');
      return;
    }
    if (!selectedDate) {
      showMsg('Vui lòng chọn ngày chi.', 'error');
      return;
    }

    el.submitBtn.disabled = true;
    el.submitBtn.textContent = 'Đang lưu...';

    const payload = {
      action: 'insertExpense',
      expense_date: selectedDate,
      description: el.description.value.trim(),
      amount,
      recipient: recipientName,
      account_name: el.accountName.value,
      created_by: getCurrentUserName()
    };

    try {
      const json = await postJson(payload);
      if (json.status === 'success') {
        showMsg(json.message || 'Đã lưu khoản chi thành công!', 'success');

        if (json.data?.is_new_recipient_added) {
          knownRecipients.push({ name: recipientName, role: 'Nhà Cung Cấp' });
          renderRecipientDatalist(knownRecipients);
          try { sessionStorage.removeItem(FINANCE_INIT_CACHE_KEY); } catch {}
        }

        el.form.reset();
        if (el.expenseDate) el.expenseDate.value = getTodayISO();
        if (isChienGroup) el.accountName.value = CHIEN_ACCOUNT_NAME;
      } else {
        showMsg(json.message || 'Không thể lưu khoản chi.', 'error');
      }
    } catch {
      showMsg('Lỗi kết nối tới máy chủ.', 'error');
    } finally {
      el.submitBtn.disabled = false;
      el.submitBtn.textContent = 'Lưu khoản chi';
    }
  });

  if (el.expenseDate) {
    el.expenseDate.value = getTodayISO();
  }
  loadInitData();
}

// ─── 2. Trang Insert khoản thu (income.html) ─────────────────────────────────

function initIncomePage() {
  const el = {
    backBtn: getEl('backBtn'),
    form: getEl('incomeForm'),
    sender: getEl('sender'),
    customerList: getEl('customerList'),
    amountDisplay: getEl('amountDisplay'),
    transferDate: getEl('transferDate'),
    projectName: getEl('projectName'),
    accountName: getEl('accountName'),
    note: getEl('note'),
    submitBtn: getEl('submitBtn'),
    msgBox: getEl('msgBox')
  };

  let knownCustomers = [];
  let allProjects = []; // [{ project_name, customer_name }]

  function showMsg(text, type) {
    el.msgBox.textContent = text;
    el.msgBox.className = `msg ${type}`;
  }

  function hideMsg() {
    el.msgBox.className = 'msg';
    el.msgBox.textContent = '';
  }

  function normalizeProjects(rawProjects) {
    return (Array.isArray(rawProjects) ? rawProjects : [])
      .map((p) => {
        if (typeof p === 'string') {
          return { project_name: p.trim(), customer_name: '' };
        }
        return {
          project_name: String(p.project_name || p.name || '').trim(),
          customer_name: String(p.customer_name || p.khachhang || p.customer || '').trim()
        };
      })
      .filter((p) => p.project_name);
  }

  function renderCustomerDatalist(customers) {
    if (!el.customerList) return;
    el.customerList.innerHTML = '';
    (Array.isArray(customers) ? customers : []).forEach((item) => {
      const name = typeof item === 'string' ? item : item.name;
      if (!name) return;
      const meta = typeof item === 'object'
        ? [item.category, item.address].filter(Boolean).join(' · ')
        : '';
      const opt = document.createElement('option');
      opt.value = name;
      if (meta) opt.label = `${name} (${meta})`;
      el.customerList.appendChild(opt);
    });
  }

  function updateProjectsByCustomer(customerName, { preserveSelection = false } = {}) {
    const cleanCustomer = String(customerName || '').trim().toLowerCase();
    const prevSelected = preserveSelection ? el.projectName.value : '';

    if (!cleanCustomer) {
      populateSelect(el.projectName, [], {
        placeholder: '-- Chọn khách hàng trước --'
      });
      return;
    }

    const matchedProjects = allProjects.filter(
      (p) => p.customer_name.toLowerCase() === cleanCustomer
    );

    if (matchedProjects.length === 0) {
      populateSelect(el.projectName, [], {
        placeholder: '-- Khách hàng chưa có công trình --'
      });
      return;
    }

    const selectedVal =
      prevSelected && matchedProjects.some((p) => p.project_name === prevSelected)
        ? prevSelected
        : matchedProjects.length === 1
          ? matchedProjects[0].project_name
          : '';

    populateSelect(el.projectName, matchedProjects, {
      placeholder: '-- Chọn công trình --',
      getValue: (p) => p.project_name,
      getLabel: (p) => p.project_name,
      selectedValue: selectedVal
    });
  }

  el.backBtn?.addEventListener('click', () => navigateBack('finance.html'));
  attachCurrencyInput(el.amountDisplay);

  el.sender.addEventListener('input', () => {
    updateProjectsByCustomer(el.sender.value);
  });
  el.sender.addEventListener('change', () => {
    updateProjectsByCustomer(el.sender.value);
  });

  async function loadInitData({ forceRefresh = false } = {}) {
    try {
      const json = await fetchFinanceInitData({ forceRefresh });
      allProjects = normalizeProjects(json.data?.projects || []);
      const accounts = json.data?.accounts || [];
      knownCustomers = json.data?.customers || [];

      populateSelect(el.accountName, accounts, {
        placeholder: '-- Chọn tài khoản nhận --',
        getValue: (a) => a.account_name,
        getLabel: (a) => a.account_name
      });

      renderCustomerDatalist(knownCustomers);
      updateProjectsByCustomer(el.sender.value, { preserveSelection: true });
    } catch {
      populateSelect(el.projectName, [], { placeholder: 'Lỗi tải công trình' });
      populateSelect(el.accountName, [], { placeholder: 'Lỗi tải tài khoản' });
    }
  }

  el.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideMsg();

    const amount = parseVND(el.amountDisplay.value);
    const senderName = el.sender.value.trim();

    if (!senderName) {
      showMsg('Vui lòng nhập hoặc chọn người chuyển.', 'error');
      return;
    }
    if (amount <= 0) {
      showMsg('Vui lòng nhập mức chuyển lớn hơn 0.', 'error');
      return;
    }

    el.submitBtn.disabled = true;
    el.submitBtn.textContent = 'Đang lưu...';

    const payload = {
      action: 'insertIncome',
      sender: senderName,
      amount,
      transfer_date: el.transferDate.value,
      project_name: el.projectName.value,
      account_name: el.accountName.value,
      note: el.note.value.trim(),
      created_by: getCurrentUserName()
    };

    try {
      const json = await postJson(payload);
      if (json.status === 'success') {
        showMsg(json.message || 'Đã lưu khoản thu thành công!', 'success');

        if (json.data?.is_new_customer_added) {
          knownCustomers.push({ name: senderName });
          renderCustomerDatalist(knownCustomers);
          try { sessionStorage.removeItem(FINANCE_INIT_CACHE_KEY); } catch {}
        }

        el.form.reset();
        el.transferDate.value = getTodayISO();
        updateProjectsByCustomer('');
      } else {
        showMsg(json.message || 'Không thể lưu khoản thu.', 'error');
      }
    } catch {
      showMsg('Lỗi kết nối tới máy chủ.', 'error');
    } finally {
      el.submitBtn.disabled = false;
      el.submitBtn.textContent = 'Lưu khoản thu';
    }
  });

  el.transferDate.value = getTodayISO();
  updateProjectsByCustomer('');
  loadInitData();
}

// ─── 3. Trang Insert đơn hàng (order.html) ───────────────────────────────────

function initOrderPage() {
  let deliveryTouched = false;
  let paymentContentTouched = false;
  let paymentAmountTouched = false;
  let paymentDateTouched = false;
  let imagePayload = null;

  const el = {
    backBtn: getEl('backBtn'),
    form: getEl('orderForm'),
    supplier: getEl('supplier'),
    orderContent: getEl('orderContent'),
    totalAmountDisplay: getEl('totalAmountDisplay'),
    orderDate: getEl('orderDate'),
    deliveryDate: getEl('deliveryDate'),
    projectName: getEl('projectName'),
    category: getEl('category'),
    invoiceFile: getEl('invoiceFile'),
    previewWrap: getEl('previewWrap'),
    previewImg: getEl('previewImg'),
    removeImgBtn: getEl('removeImgBtn'),
    isPaidCheckbox: getEl('isPaidCheckbox'),
    paymentSection: getEl('paymentSection'),
    paymentAccount: getEl('paymentAccount'),
    paymentContent: getEl('paymentContent'),
    paymentAmountDisplay: getEl('paymentAmountDisplay'),
    paymentDate: getEl('paymentDate'),
    submitBtn: getEl('submitBtn'),
    msgBox: getEl('msgBox')
  };

  function showMsg(text, type) {
    el.msgBox.textContent = text;
    el.msgBox.className = `msg ${type}`;
  }

  function hideMsg() {
    el.msgBox.className = 'msg';
    el.msgBox.textContent = '';
  }

  function syncPaymentDefaults({ force = false } = {}) {
    if (force || !paymentContentTouched) {
      el.paymentContent.value = el.orderContent.value;
    }
    if (force || !paymentAmountTouched) {
      const rawTotal = parseVND(el.totalAmountDisplay.value);
      el.paymentAmountDisplay.value = rawTotal > 0 ? rawTotal.toLocaleString('vi-VN') : '';
    }
    if (force || !paymentDateTouched) {
      el.paymentDate.value = el.orderDate.value;
    }
  }

  function setPaymentRequired(isRequired) {
    el.paymentAccount.required = isRequired;
    el.paymentContent.required = isRequired;
    el.paymentAmountDisplay.required = isRequired;
    el.paymentDate.required = isRequired;
  }

  function togglePaymentSection() {
    const checked = Boolean(el.isPaidCheckbox.checked);
    el.paymentSection.classList.toggle('hidden', !checked);
    setPaymentRequired(checked);
    if (checked) {
      syncPaymentDefaults();
    }
  }

  function compressImageToBase64(file, maxWidth = 1280, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxWidth / img.width);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve({
            dataUrl,
            base64: dataUrl.split(',')[1],
            mimeType: 'image/jpeg',
            fileName: file.name.replace(/\.[^.]+$/, '') + '.jpg'
          });
        };
        img.onerror = reject;
        img.src = event.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  el.backBtn?.addEventListener('click', () => navigateBack('finance.html'));
  attachCurrencyInput(el.totalAmountDisplay);
  attachCurrencyInput(el.paymentAmountDisplay);

  el.orderContent.addEventListener('input', () => {
    if (el.isPaidCheckbox.checked && !paymentContentTouched) {
      el.paymentContent.value = el.orderContent.value;
    }
  });

  el.totalAmountDisplay.addEventListener('input', () => {
    if (el.isPaidCheckbox.checked && !paymentAmountTouched) {
      const rawTotal = parseVND(el.totalAmountDisplay.value);
      el.paymentAmountDisplay.value = rawTotal > 0 ? rawTotal.toLocaleString('vi-VN') : '';
    }
  });

  el.orderDate.addEventListener('change', () => {
    if (!deliveryTouched) {
      el.deliveryDate.value = el.orderDate.value;
    }
    if (el.isPaidCheckbox.checked && !paymentDateTouched) {
      el.paymentDate.value = el.orderDate.value;
    }
  });

  el.deliveryDate.addEventListener('change', () => {
    deliveryTouched = true;
  });

  el.paymentContent.addEventListener('input', () => {
    paymentContentTouched = true;
  });

  el.paymentAmountDisplay.addEventListener('input', () => {
    paymentAmountTouched = true;
  });

  el.paymentDate.addEventListener('change', () => {
    paymentDateTouched = true;
  });

  el.isPaidCheckbox.addEventListener('change', togglePaymentSection);

  el.invoiceFile.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const compressed = await compressImageToBase64(file);
      imagePayload = {
        base64: compressed.base64,
        mimeType: compressed.mimeType,
        fileName: compressed.fileName
      };
      el.previewImg.src = compressed.dataUrl;
      el.previewWrap.style.display = 'block';
    } catch {
      showMsg('Không đọc được tệp hình ảnh.', 'error');
    }
  });

  el.removeImgBtn.addEventListener('click', () => {
    imagePayload = null;
    el.invoiceFile.value = '';
    el.previewWrap.style.display = 'none';
    el.previewImg.src = '';
  });

  async function loadInitData() {
    try {
      const json = await fetchFinanceInitData();
      const projects = json.data?.projects || [];
      const categories = json.data?.order_categories || [];
      const accounts = json.data?.accounts || [];

      populateSelect(el.projectName, projects, {
        placeholder: '-- Chọn công trình --',
        getValue: (p) => (typeof p === 'string' ? p : p.project_name),
        getLabel: (p) => (typeof p === 'string' ? p : p.project_name)
      });

      populateSelect(el.category, categories, {
        placeholder: '-- Chọn phân loại --',
        getValue: (c) => (typeof c === 'string' ? c : c.category_name),
        getLabel: (c) => (typeof c === 'string' ? c : c.category_name)
      });

      populateSelect(el.paymentAccount, accounts, {
        placeholder: '-- Chọn tài khoản thanh toán --',
        getValue: (a) => (typeof a === 'string' ? a : a.account_name),
        getLabel: (a) => (typeof a === 'string' ? a : a.account_name)
      });
    } catch {
      populateSelect(el.projectName, [], { placeholder: 'Lỗi tải dữ liệu' });
      populateSelect(el.category, [], { placeholder: 'Lỗi tải dữ liệu' });
      populateSelect(el.paymentAccount, [], { placeholder: 'Lỗi tải tài khoản' });
    }
  }

  el.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideMsg();

    const totalAmount = parseVND(el.totalAmountDisplay.value);
    if (totalAmount < 0) {
      showMsg('Tổng giá trị không được âm.', 'error');
      return;
    }

    const isPaid = Boolean(el.isPaidCheckbox.checked);
    let paymentData = null;

    if (isPaid) {
      const paymentAmount = parseVND(el.paymentAmountDisplay.value);
      if (!el.paymentAccount.value) {
        showMsg('Vui lòng chọn tài khoản thanh toán.', 'error');
        return;
      }
      if (!el.paymentContent.value.trim()) {
        showMsg('Vui lòng nhập nội dung thanh toán.', 'error');
        return;
      }
      if (paymentAmount <= 0) {
        showMsg('Vui lòng nhập giá trị thanh toán lớn hơn 0.', 'error');
        return;
      }
      if (!el.paymentDate.value) {
        showMsg('Vui lòng chọn ngày thanh toán.', 'error');
        return;
      }

      paymentData = {
        account_name: el.paymentAccount.value,
        content: el.paymentContent.value.trim(),
        amount: paymentAmount,
        payment_date: el.paymentDate.value
      };
    }

    el.submitBtn.disabled = true;
    el.submitBtn.textContent = 'Đang lưu đơn hàng...';

    const payload = {
      action: 'insertOrder',
      supplier: el.supplier.value.trim(),
      order_content: el.orderContent.value.trim(),
      total_amount: totalAmount > 0 ? totalAmount : '',
      order_date: el.orderDate.value,
      delivery_date: el.deliveryDate.value,
      project_name: el.projectName.value,
      category: el.category.value,
      invoice_image: imagePayload,
      is_paid: isPaid,
      payment: paymentData,
      created_by: getCurrentUserName()
    };

    try {
      const json = await postJson(payload);
      if (json.status === 'success') {
        showMsg('Đã lưu đơn hàng thành công!', 'success');
        el.form.reset();
        imagePayload = null;
        el.previewWrap.style.display = 'none';
        el.previewImg.src = '';
        deliveryTouched = false;
        paymentContentTouched = false;
        paymentAmountTouched = false;
        paymentDateTouched = false;
        const today = getTodayISO();
        el.orderDate.value = today;
        el.deliveryDate.value = today;
        el.paymentDate.value = today;
        togglePaymentSection();
      } else {
        showMsg(json.message || 'Không thể lưu đơn hàng.', 'error');
      }
    } catch {
      showMsg('Lỗi kết nối tới máy chủ.', 'error');
    } finally {
      el.submitBtn.disabled = false;
      el.submitBtn.textContent = 'Lưu đơn hàng';
    }
  });

  const today = getTodayISO();
  el.orderDate.value = today;
  el.deliveryDate.value = today;
  el.paymentDate.value = today;
  togglePaymentSection();
  loadInitData();
}

// ─── 4. Trang Thống kê tài chính (finance.html) ─────────────────────────────

function initFinancePage() {
  const el = {
    yearSelect: getEl('yearSelect'),
    totalCashFlowText: getEl('totalCashFlowText'),
    totalIncomeText: getEl('totalIncomeText'),
    totalExpenseText: getEl('totalExpenseText'),
    loadingBox: getEl('loadingBox'),
    errorBox: getEl('errorBox'),
    emptyBox: getEl('emptyBox'),
    accountTable: getEl('accountTable'),
    accountBody: getEl('accountBody')
  };
  let loadRequestId = 0;

  function initYearOptions() {
    const currentYear = new Date().getFullYear();
    [currentYear, currentYear - 1, currentYear + 1].forEach((y) => {
      const opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = `Năm ${y}`;
      if (y === currentYear) opt.selected = true;
      el.yearSelect.appendChild(opt);
    });
  }

  function showError(msg, preserveAccountTable = false) {
    el.loadingBox.classList.add('hidden');
    if (!preserveAccountTable) el.accountTable.classList.add('hidden');
    el.emptyBox.classList.add('hidden');
    el.totalCashFlowText.textContent = '--';
    el.totalIncomeText.textContent = '--';
    el.totalExpenseText.textContent = '--';
    el.errorBox.textContent = msg;
    el.errorBox.classList.remove('hidden');
  }

  async function fetchAccountTransactions(accountName, type, year) {
    const url = `${API_URL}?action=getAccountTransactions&account_name=${encodeURIComponent(accountName)}&type=${encodeURIComponent(type)}&year=${encodeURIComponent(year)}&_ts=${Date.now()}`;
    const res = await fetch(url);
    const json = await res.json();
    if (json.status !== 'success') {
      throw new Error(json.message || `Lỗi tải dữ liệu ${type === 'income' ? 'thu' : 'chi'} của tài khoản "${accountName}".`);
    }
    return Array.isArray(json.data) ? json.data : [];
  }

  async function loadAccountBalances() {
    const requestId = ++loadRequestId;
    const year = el.yearSelect.value;
    let hasAccountBalances = false;
    el.loadingBox.classList.remove('hidden');
    el.errorBox.classList.add('hidden');
    el.emptyBox.classList.add('hidden');
    el.accountTable.classList.add('hidden');
    el.accountBody.innerHTML = '';
    el.totalCashFlowText.textContent = '--';
    el.totalIncomeText.textContent = '--';
    el.totalExpenseText.textContent = '--';

    try {
      const res = await fetch(`${API_URL}?action=getAccountSummary&year=${encodeURIComponent(year)}&_ts=${Date.now()}`);
      const json = await res.json();
      if (requestId !== loadRequestId) return;

      if (json.status !== 'success') {
        showError(json.message || 'Lỗi tải thống kê tài chính.');
        return;
      }

      const list = Array.isArray(json.data) ? json.data : [];
      if (list.length === 0) {
        el.totalCashFlowText.textContent = formatVND(0);
        el.totalIncomeText.textContent = formatVND(0);
        el.totalExpenseText.textContent = formatVND(0);
        el.loadingBox.classList.add('hidden');
        el.emptyBox.classList.remove('hidden');
        return;
      }

      list.forEach((item) => {
        const bal = Number(item.balance) || 0;
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td class="acc-name">${escapeHtml(item.account_name)}</td>
          <td class="num ${bal < 0 ? 'bal-neg' : 'bal-pos'}">${formatVND(bal)}</td>
        `;
        tr.addEventListener('click', () => {
          window.location.href = `account-detail.html?account_name=${encodeURIComponent(item.account_name)}&year=${encodeURIComponent(year)}`;
        });
        el.accountBody.appendChild(tr);
      });
      hasAccountBalances = true;
      el.accountTable.classList.remove('hidden');

      const transactionsByAccount = await Promise.all(list.map(async (item) => {
        const [incomeRows, expenseRows] = await Promise.all([
          fetchAccountTransactions(item.account_name, 'income', year),
          fetchAccountTransactions(item.account_name, 'expense', year)
        ]);
        return { incomeRows, expenseRows };
      }));
      if (requestId !== loadRequestId) return;

      let totalIncome = 0;
      let totalExpense = 0;
      transactionsByAccount.forEach(({ incomeRows, expenseRows }) => {
        totalIncome += incomeRows.reduce((total, row) => total + (Number(row.amount) || 0), 0);
        totalExpense += expenseRows.reduce((total, row) => total + (Number(row.amount) || 0), 0);
      });

      el.totalCashFlowText.textContent = formatVND(totalIncome - totalExpense);
      el.totalIncomeText.textContent = formatVND(totalIncome);
      el.totalExpenseText.textContent = formatVND(totalExpense);
      el.loadingBox.classList.add('hidden');
      el.accountTable.classList.remove('hidden');
    } catch (err) {
      if (requestId === loadRequestId) {
        showError(err.message || 'Không kết nối được tới API.', hasAccountBalances);
      }
    }
  }

  el.yearSelect.addEventListener('change', loadAccountBalances);
  initYearOptions();
  loadAccountBalances();
}

// ─── 5. Trang Chi tiết tài khoản (account-detail.html) ───────────────────────

function initAccountDetailPage() {
  const params = new URLSearchParams(window.location.search);
  const isChienGroup = params.get('group') === 'chien';
  const initialAccount = isChienGroup
    ? CHIEN_ACCOUNT_NAME
    : (params.get('account_name') || '').trim();
  const initialType = params.get('type') === 'income' ? 'income' : 'expense';

  const el = {
    backBtn: getEl('backBtn'),
    pageTitle: getEl('pageTitle'),
    accountSelect: getEl('accountSelect'),
    currentBalanceText: getEl('currentBalanceText'),
    monthFilterSelect: getEl('monthFilterSelect'),
    totalIncomeLabel: getEl('totalIncomeLabel'),
    totalIncomeVal: getEl('totalIncomeVal'),
    totalExpenseLabel: getEl('totalExpenseLabel'),
    totalExpenseVal: getEl('totalExpenseVal'),
    tabExpense: getEl('tabExpense'),
    tabIncome: getEl('tabIncome'),
    summaryLabel: getEl('summaryLabel'),
    summaryTotal: getEl('summaryTotal'),
    loadingBox: getEl('loadingBox'),
    errorBox: getEl('errorBox'),
    emptyBox: getEl('emptyBox'),
    detailTable: getEl('detailTable'),
    detailBody: getEl('detailBody'),
    editModal: getEl('editModal'),
    closeEditModalBtn: getEl('closeEditModalBtn'),
    cancelEditBtn: getEl('cancelEditBtn'),
    editTxForm: getEl('editTxForm'),
    editTxDate: getEl('editTxDate'),
    editTxRecipient: getEl('editTxRecipient'),
    editTxRecipientList: getEl('editTxRecipientList'),
    editTxRecipientSuggestions: getEl('editTxRecipientSuggestions'),
    editTxAmount: getEl('editTxAmount'),
    editTxContent: getEl('editTxContent'),
    saveEditBtn: getEl('saveEditBtn')
  };

  let activeTxType = initialType; // 'expense' | 'income'
  let balanceByAccount = {};
  let editingRow = null;
  const recipientSuggestions = new Set();
  const memoryCache = {}; // { [accountName]: { [filterKey]: { expense: [...], income: [...] } } }

  el.accountSelect.disabled = isChienGroup;
  el.backBtn?.addEventListener('click', () => navigateBack('finance.html'));
  attachCurrencyInput(el.editTxAmount);
  el.editTxRecipient?.addEventListener('focus', showRecipientSuggestions);
  el.editTxRecipient?.addEventListener('input', showRecipientSuggestions);
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.recipient-suggestion-wrap')) {
      el.editTxRecipientSuggestions?.classList.add('hidden');
    }
  });

  function renderRecipientSuggestions(recipients) {
    (Array.isArray(recipients) ? recipients : []).forEach((item) => {
      const name = typeof item === 'string' ? item : item?.name;
      if (name && String(name).trim()) recipientSuggestions.add(String(name).trim());
    });

    if (el.editTxRecipientList) {
      el.editTxRecipientList.innerHTML = Array.from(recipientSuggestions)
        .sort((a, b) => a.localeCompare(b, 'vi'))
        .map((name) => `<option value="${escapeHtml(name)}"></option>`)
        .join('');
    }
  }

  function showRecipientSuggestions() {
    if (!el.editTxRecipientSuggestions) return;
    const keyword = el.editTxRecipient.value.trim().toLocaleLowerCase('vi');
    const matches = Array.from(recipientSuggestions)
      .filter((name) => !keyword || name.toLocaleLowerCase('vi').includes(keyword))
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .slice(0, 20);

    if (matches.length === 0) {
      el.editTxRecipientSuggestions.classList.add('hidden');
      el.editTxRecipientSuggestions.innerHTML = '';
      return;
    }

    el.editTxRecipientSuggestions.innerHTML = matches.map((name) => `
      <button type="button" class="recipient-suggestion-item" data-recipient="${escapeHtml(name)}">
        ${escapeHtml(name)}
      </button>
    `).join('');
    el.editTxRecipientSuggestions.classList.remove('hidden');

    el.editTxRecipientSuggestions.querySelectorAll('.recipient-suggestion-item').forEach((button) => {
      button.addEventListener('mousedown', (event) => {
        event.preventDefault();
      });
      button.addEventListener('click', () => {
        el.editTxRecipient.value = button.dataset.recipient || '';
        el.editTxRecipientSuggestions.classList.add('hidden');
      });
    });
  }

  async function loadRecipientSuggestions() {
    try {
      const json = await fetchFinanceInitData({ forceRefresh: true });
      renderRecipientSuggestions(json?.data?.recipients || []);
    } catch {
      // Không chặn việc sửa giao dịch nếu danh sách suggestion không tải được
    }
  }

  function openEditModal(row) {
    if (!row || !el.editModal) return;
    editingRow = row;
    if (row.recipient) recipientSuggestions.add(String(row.recipient).trim());
    el.editTxDate.value = String(row.date || '').slice(0, 10);
    el.editTxRecipient.value = row.recipient || '';
    el.editTxAmount.value =
      Number(row.amount) > 0 ? Number(row.amount).toLocaleString('vi-VN') : '';
    el.editTxContent.value = row.content || '';
    el.editModal.classList.remove('hidden');
    el.editTxRecipient?.focus();
    showRecipientSuggestions();
  }

  function closeEditModal() {
    editingRow = null;
    el.editModal?.classList.add('hidden');
    el.editTxRecipientSuggestions?.classList.add('hidden');
    el.editTxForm?.reset();
  }

  async function handleDeleteRow(row) {
    const ok = window.confirm(
      `Bạn có chắc muốn xóa giao dịch ngày ${formatShortDateVN(row.date)} (${formatVND(row.amount)}) không?`
    );
    if (!ok) return;

    const selectedFilter = el.monthFilterSelect?.value || 'all';
    const year =
      String(row.date || '').match(/^(\d{4})/)?.[1] ||
      (selectedFilter.includes('/') ? selectedFilter.split('/')[1] : String(new Date().getFullYear()));

    try {
      const json = await postJson({
        action: 'deleteAccountTransaction',
        id: row.id || '',
        row_number: row.row_number || '',
        source: row.source || (activeTxType === 'income' ? 'income' : 'expense'),
        type: activeTxType,
        year
      });
      if (json.status !== 'success') {
        alert(json.message || 'Xóa giao dịch thất bại.');
        return;
      }
      window.location.reload();
    } catch {
      alert('Lỗi kết nối khi xóa giao dịch.');
    }
  }

  el.closeEditModalBtn?.addEventListener('click', closeEditModal);
  el.cancelEditBtn?.addEventListener('click', closeEditModal);
  el.editModal?.addEventListener('click', (e) => {
    if (e.target === el.editModal) closeEditModal();
  });

  el.editTxForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!editingRow) return;

    const amount = parseVND(el.editTxAmount.value);
    const dateVal = el.editTxDate.value;
    const recipientVal = el.editTxRecipient.value.trim();
    const contentVal = el.editTxContent.value.trim();

    if (!dateVal || amount <= 0) {
      alert('Vui lòng nhập ngày hợp lệ và mức tiền lớn hơn 0.');
      return;
    }

    const year =
      String(editingRow.date || '').match(/^(\d{4})/)?.[1] ||
      dateVal.slice(0, 4);

    if (el.saveEditBtn) {
      el.saveEditBtn.disabled = true;
      el.saveEditBtn.textContent = 'Đang lưu...';
    }

    try {
      const json = await postJson({
        action: 'updateAccountTransaction',
        id: editingRow.id || '',
        row_number: editingRow.row_number || '',
        source: editingRow.source || (activeTxType === 'income' ? 'income' : 'expense'),
        type: activeTxType,
        year,
        date: dateVal,
        recipient: recipientVal,
        amount,
        content: contentVal
      });
      if (json.status !== 'success') {
        alert(json.message || 'Cập nhật giao dịch thất bại.');
        return;
      }
      closeEditModal();
      window.location.reload();
    } catch {
      alert('Lỗi kết nối khi cập nhật giao dịch.');
    } finally {
      if (el.saveEditBtn) {
        el.saveEditBtn.disabled = false;
        el.saveEditBtn.textContent = 'Lưu thay đổi';
      }
    }
  });

  function getRecentMonths(count = 6) {
    const now = new Date();
    const months = [];
    for (let i = 0; i < count; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      months.push(`${mm}/${yyyy}`);
    }
    return months;
  }

  function populateMonthOptions() {
    if (!el.monthFilterSelect) return;
    const prevVal = el.monthFilterSelect.value || 'all';
    const recentMonths = getRecentMonths(6);
    const presetValues = ['all', '7d', '30d', ...recentMonths];

    el.monthFilterSelect.innerHTML = `
      <option value="all">Toàn bộ</option>
      <option value="7d">7 ngày</option>
      <option value="30d">30 ngày</option>
    `;

    recentMonths.forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = `Tháng ${m}`;
      el.monthFilterSelect.appendChild(opt);
    });

    el.monthFilterSelect.value = presetValues.includes(prevVal) ? prevVal : 'all';
  }

  function getFilterLabel(filterVal) {
    if (filterVal === '7d') return '7 ngày gần nhất';
    if (filterVal === '30d') return '30 ngày gần nhất';
    if (!filterVal || filterVal === 'all') return 'Toàn bộ';
    return filterVal;
  }

  function getCachedBucket(accountName, filterKey) {
    if (!memoryCache[accountName]) memoryCache[accountName] = {};
    if (!memoryCache[accountName][filterKey]) {
      memoryCache[accountName][filterKey] = { expense: null, income: null };
    }
    return memoryCache[accountName][filterKey];
  }

  function renderCurrentBalance(accountName) {
    if (!el.currentBalanceText) return;
    if (!accountName || !Object.prototype.hasOwnProperty.call(balanceByAccount, accountName)) {
      el.currentBalanceText.textContent = '--';
      el.currentBalanceText.className = 'pos';
      return;
    }
    const bal = Number(balanceByAccount[accountName]) || 0;
    el.currentBalanceText.textContent = formatVND(bal);
    el.currentBalanceText.className = bal < 0 ? 'neg' : 'pos';
  }

  function setActiveTab(txType) {
    activeTxType = txType === 'income' ? 'income' : 'expense';
    el.tabExpense?.classList.toggle('active', activeTxType === 'expense');
    el.tabIncome?.classList.toggle('active', activeTxType === 'income');

    const filterVal = el.monthFilterSelect?.value || 'all';
    const suffix = getFilterLabel(filterVal);
    const baseLabel = activeTxType === 'income' ? 'Tổng khoản thu' : 'Tổng khoản chi';
    el.summaryLabel.textContent = `${baseLabel} (${suffix}):`;
    if (el.totalIncomeLabel) el.totalIncomeLabel.textContent = `Tổng thu (${suffix}):`;
    if (el.totalExpenseLabel) el.totalExpenseLabel.textContent = `Tổng chi (${suffix}):`;
  }

  function showError(msg) {
    el.loadingBox.classList.add('hidden');
    el.detailTable.classList.add('hidden');
    el.emptyBox.classList.add('hidden');
    el.errorBox.textContent = msg;
    el.errorBox.classList.remove('hidden');
  }

  function extractRowMonthYear(row) {
    if (row.month_year) return formatMonthYearDisplay(row.month_year);
    const match = String(row.date || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[2]}/${match[1]}`;
    return '';
  }

  function filterRowsBySelection(rows, selectedFilter) {
    if (!Array.isArray(rows)) return [];
    if (!selectedFilter || selectedFilter === 'all' || selectedFilter === '7d' || selectedFilter === '30d') {
      return rows;
    }
    return rows.filter((row) => extractRowMonthYear(row) === selectedFilter);
  }

  function sumRowsBySelection(rows, selectedFilter) {
    return filterRowsBySelection(rows, selectedFilter).reduce(
      (acc, row) => acc + (Number(row.amount) || 0),
      0
    );
  }

  function updateGlobalIncomeExpenseSummary(bucket, selectedFilter) {
    const hasIncome = Array.isArray(bucket?.income);
    const hasExpense = Array.isArray(bucket?.expense);

    if (el.totalIncomeVal) {
      el.totalIncomeVal.textContent = hasIncome
        ? formatVND(sumRowsBySelection(bucket.income, selectedFilter))
        : '--';
    }
    if (el.totalExpenseVal) {
      el.totalExpenseVal.textContent = hasExpense
        ? formatVND(sumRowsBySelection(bucket.expense, selectedFilter))
        : '--';
    }
  }

  function renderActiveTabView(bucket) {
    const selectedFilter = el.monthFilterSelect?.value || 'all';
    setActiveTab(activeTxType);
    updateGlobalIncomeExpenseSummary(bucket, selectedFilter);

    el.loadingBox.classList.add('hidden');
    el.errorBox.classList.add('hidden');
    el.emptyBox.classList.add('hidden');
    el.detailTable.classList.add('hidden');
    el.detailBody.innerHTML = '';

    const sourceRows = Array.isArray(bucket?.[activeTxType]) ? bucket[activeTxType] : [];
    const filtered = filterRowsBySelection(sourceRows, selectedFilter);

    if (filtered.length === 0) {
      el.summaryTotal.textContent = formatVND(0);
      el.emptyBox.classList.remove('hidden');
      return;
    }

    let total = 0;
    filtered.forEach((row) => {
      const amt = Number(row.amount) || 0;
      total += amt;
      if (row.recipient) recipientSuggestions.add(String(row.recipient).trim());

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="date-cell">${escapeHtml(formatShortDateVN(row.date))}</td>
        <td class="recipient-cell">${escapeHtml(row.recipient || '--')}</td>
        <td class="num ${activeTxType === 'income' ? 'amt-in' : 'amt-out'}">${formatVND(amt)}</td>
        <td>${escapeHtml(row.content || '')}</td>
        <td class="act-col">
          <div class="row-actions">
            <button type="button" class="icon-btn edit" title="Sửa" aria-label="Sửa">✎</button>
            <button type="button" class="icon-btn delete" title="Xóa" aria-label="Xóa">🗑</button>
          </div>
        </td>
      `;
      tr.querySelector('.icon-btn.edit')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openEditModal(row);
      });
      tr.querySelector('.icon-btn.delete')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        handleDeleteRow(row);
      });
      el.detailBody.appendChild(tr);
    });

    el.summaryTotal.textContent = formatVND(total);
    el.detailTable.classList.remove('hidden');
  }

  async function fetchSingleTypeTransactions(accountName, txType, selectedFilter) {
    const query = new URLSearchParams({
      action: 'getAccountTransactions',
      account_name: accountName,
      type: txType,
      _ts: String(Date.now())
    });

    if (selectedFilter === '7d' || selectedFilter === '30d') {
      query.set('range', selectedFilter);
    } else if (selectedFilter && selectedFilter !== 'all' && selectedFilter.includes('/')) {
      query.set('year', selectedFilter.split('/')[1]);
    } else {
      query.set('year', String(new Date().getFullYear()));
    }

    const res = await fetch(`${API_URL}?${query.toString()}`);
    const json = await res.json();
    if (json.status !== 'success') {
      throw new Error(json.message || 'Lỗi tải chi tiết tài khoản.');
    }
    return Array.isArray(json.data) ? json.data : [];
  }

  async function loadAccountsAndBalances() {
    if (initialAccount) {
      populateSelect(el.accountSelect, [{ account_name: initialAccount }], {
        placeholder: '-- Tài khoản --',
        getValue: (a) => a.account_name,
        getLabel: (a) => a.account_name,
        selectedValue: initialAccount
      });
    }

    try {
      const res = await fetch(`${API_URL}?action=getAccountBalances&_ts=${Date.now()}`);
      const json = await res.json();
      const accounts = json.status === 'success' && Array.isArray(json.data) ? json.data : [];

      if (accounts.length > 0) {
        balanceByAccount = {};
        accounts.forEach((a) => {
          if (a && a.account_name) {
            balanceByAccount[a.account_name] = Number(a.balance) || 0;
          }
        });

        const accountOptions = isChienGroup ? [{ account_name: CHIEN_ACCOUNT_NAME }] : accounts;
        const currentVal = isChienGroup
          ? CHIEN_ACCOUNT_NAME
          : el.accountSelect.value || initialAccount || accounts[0].account_name;
        populateSelect(el.accountSelect, accountOptions, {
          placeholder: '-- Chọn tài khoản --',
          getValue: (a) => a.account_name,
          getLabel: (a) => a.account_name,
          selectedValue: currentVal
        });
      }
    } catch {
      const fallbackJson = await fetchFinanceInitData({ forceRefresh: true });
      const accounts = fallbackJson.data?.accounts || [];
      if (accounts.length > 0) {
        const accountOptions = isChienGroup ? [{ account_name: CHIEN_ACCOUNT_NAME }] : accounts;
        const currentVal = isChienGroup
          ? CHIEN_ACCOUNT_NAME
          : el.accountSelect.value || initialAccount || accounts[0].account_name;
        populateSelect(el.accountSelect, accountOptions, {
          placeholder: '-- Chọn tài khoản --',
          getValue: (a) => a.account_name,
          getLabel: (a) => a.account_name,
          selectedValue: currentVal
        });
      }
    }

    renderCurrentBalance(el.accountSelect.value);
  }

  async function loadDetails() {
    const accountName = el.accountSelect.value;
    if (!accountName) return;

    el.pageTitle.textContent = accountName;
    renderCurrentBalance(accountName);

    const selectedFilter = el.monthFilterSelect?.value || 'all';
    const bucket = getCachedBucket(accountName, selectedFilter);

    // Đã có cache trong phiên hiện tại -> hiển thị ngay lập tức
    if (Array.isArray(bucket[activeTxType])) {
      renderActiveTabView(bucket);

      const otherType = activeTxType === 'expense' ? 'income' : 'expense';
      if (!Array.isArray(bucket[otherType])) {
        fetchSingleTypeTransactions(accountName, otherType, selectedFilter)
          .then((otherRows) => {
            bucket[otherType] = otherRows;
            updateGlobalIncomeExpenseSummary(bucket, el.monthFilterSelect?.value || 'all');
          })
          .catch(() => {});
      }
      return;
    }

    setActiveTab(activeTxType);
    updateGlobalIncomeExpenseSummary(bucket, selectedFilter);
    el.loadingBox.classList.remove('hidden');
    el.errorBox.classList.add('hidden');
    el.emptyBox.classList.add('hidden');
    el.detailTable.classList.add('hidden');
    el.detailBody.innerHTML = '';

    try {
      const primaryRows = await fetchSingleTypeTransactions(accountName, activeTxType, selectedFilter);
      bucket[activeTxType] = primaryRows;
      renderActiveTabView(bucket);

      const otherType = activeTxType === 'expense' ? 'income' : 'expense';
      if (!Array.isArray(bucket[otherType])) {
        fetchSingleTypeTransactions(accountName, otherType, selectedFilter)
          .then((otherRows) => {
            bucket[otherType] = otherRows;
            updateGlobalIncomeExpenseSummary(bucket, el.monthFilterSelect?.value || 'all');
          })
          .catch(() => {});
      }
    } catch (err) {
      showError(err.message || 'Không kết nối được tới API.');
    }
  }

  el.accountSelect.addEventListener('change', loadDetails);

  el.tabExpense?.addEventListener('click', () => {
    if (activeTxType !== 'expense') {
      activeTxType = 'expense';
      loadDetails();
    }
  });

  el.tabIncome?.addEventListener('click', () => {
    if (activeTxType !== 'income') {
      activeTxType = 'income';
      loadDetails();
    }
  });

  el.monthFilterSelect?.addEventListener('change', loadDetails);

  window.addEventListener('pageshow', async (event) => {
    if (!event.persisted) return;

    try {
      Object.keys(memoryCache).forEach((accountName) => delete memoryCache[accountName]);
      await loadAccountsAndBalances();
      await loadDetails();
    } catch {
      showError('Lỗi tải lại dữ liệu chi tiết tài khoản.');
    }
  });

  (async function init() {
    try {
      populateMonthOptions();
      setActiveTab(activeTxType);
      loadRecipientSuggestions();
      await loadAccountsAndBalances();
      await loadDetails();
    } catch {
      showError('Lỗi khởi tạo màn hình chi tiết tài khoản.');
    }
  })();
}

// ─── 6. Trang Lưu chuyển tiền (transfer.html) ────────────────────────────────

function initTransferPage() {
  const el = {
    backBtn: getEl('backBtn'),
    form: getEl('transferForm'),
    fromAccount: getEl('fromAccount'),
    fromBalanceText: getEl('fromBalanceText'),
    toAccount: getEl('toAccount'),
    toBalanceText: getEl('toBalanceText'),
    amountDisplay: getEl('amountDisplay'),
    warningBox: getEl('warningBox'),
    transferDate: getEl('transferDate'),
    note: getEl('note'),
    submitBtn: getEl('submitBtn'),
    msgBox: getEl('msgBox')
  };

  let balanceByAccount = {}; // { [account_name]: number }

  function showMsg(text, type) {
    el.msgBox.textContent = text;
    el.msgBox.className = `msg ${type}`;
  }

  function hideMsg() {
    el.msgBox.className = 'msg';
    el.msgBox.textContent = '';
  }

  function renderSingleBalance(targetEl, accountName) {
    if (!targetEl) return;
    if (!accountName || !Object.prototype.hasOwnProperty.call(balanceByAccount, accountName)) {
      targetEl.innerHTML = 'Số tiền còn lại: <strong>--</strong>';
      return;
    }
    const bal = Number(balanceByAccount[accountName]) || 0;
    const cls = bal < 0 ? ' class="neg"' : '';
    targetEl.innerHTML = `Số tiền còn lại: <strong${cls}>${escapeHtml(formatVND(bal))}</strong>`;
  }

  function checkAmountWarning() {
    if (!el.warningBox) return;
    const fromAcc = el.fromAccount.value;
    const amount = parseVND(el.amountDisplay.value);

    if (!fromAcc || amount <= 0 || !Object.prototype.hasOwnProperty.call(balanceByAccount, fromAcc)) {
      el.warningBox.textContent = '';
      el.warningBox.classList.remove('show');
      return;
    }

    const remaining = Number(balanceByAccount[fromAcc]) || 0;
    if (amount > remaining) {
      el.warningBox.textContent =
        `Cảnh báo: Số tiền chuyển (${formatVND(amount)}) lớn hơn số tiền còn lại của "${fromAcc}" (${formatVND(remaining)}). Bạn vẫn có thể lưu giao dịch.`;
      el.warningBox.classList.add('show');
    } else {
      el.warningBox.textContent = '';
      el.warningBox.classList.remove('show');
    }
  }

  function updateBalancesUI() {
    renderSingleBalance(el.fromBalanceText, el.fromAccount.value);
    renderSingleBalance(el.toBalanceText, el.toAccount.value);
    checkAmountWarning();
  }

  el.backBtn?.addEventListener('click', () => navigateBack('finance.html'));
  attachCurrencyInput(el.amountDisplay);

  el.fromAccount.addEventListener('change', updateBalancesUI);
  el.toAccount.addEventListener('change', updateBalancesUI);
  el.amountDisplay.addEventListener('input', checkAmountWarning);

  async function loadAccountsFresh() {
    try {
      const url = `${API_URL}?action=getAccountBalances&_ts=${Date.now()}`;
      const res = await fetch(url);
      const json = await res.json();

      let accounts = [];
      if (json.status === 'success' && Array.isArray(json.data)) {
        accounts = json.data;
      } else {
        const fallbackJson = await fetchFinanceInitData({ forceRefresh: true });
        accounts = (fallbackJson.data?.accounts || []).map((a) => ({
          ...a,
          balance: Number(a.balance ?? a.opening_balance ?? 0) || 0
        }));
      }

      balanceByAccount = {};
      accounts.forEach((a) => {
        if (a && a.account_name) {
          balanceByAccount[a.account_name] = Number(a.balance) || 0;
        }
      });

      const prevFrom = el.fromAccount.value;
      const prevTo = el.toAccount.value;

      populateSelect(el.fromAccount, accounts, {
        placeholder: '-- Chọn tài khoản chuyển --',
        getValue: (a) => a.account_name,
        getLabel: (a) => a.account_name,
        selectedValue: prevFrom
      });

      populateSelect(el.toAccount, accounts, {
        placeholder: '-- Chọn tài khoản nhận --',
        getValue: (a) => a.account_name,
        getLabel: (a) => a.account_name,
        selectedValue: prevTo
      });

      updateBalancesUI();
    } catch (err) {
      console.error('Lỗi tải danh sách tài khoản:', err);
      populateSelect(el.fromAccount, [], { placeholder: 'Lỗi tải tài khoản' });
      populateSelect(el.toAccount, [], { placeholder: 'Lỗi tải tài khoản' });
      updateBalancesUI();
    }
  }

  el.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideMsg();

    const fromAcc = el.fromAccount.value;
    const toAcc = el.toAccount.value;
    const amount = parseVND(el.amountDisplay.value);

    if (fromAcc === toAcc) {
      showMsg('Tài khoản chuyển và tài khoản nhận không được trùng nhau.', 'error');
      return;
    }
    if (amount <= 0) {
      showMsg('Vui lòng nhập số tiền chuyển lớn hơn 0.', 'error');
      return;
    }

    el.submitBtn.disabled = true;
    el.submitBtn.textContent = 'Đang xử lý...';

    const payload = {
      action: 'insertTransfer',
      from_account: fromAcc,
      to_account: toAcc,
      amount,
      transfer_date: el.transferDate.value,
      note: el.note.value.trim(),
      created_by: getCurrentUserName()
    };

    try {
      const json = await postJson(payload);
      if (json.status === 'success') {
        showMsg('Đã lưu chuyển tiền thành công!', 'success');
        el.form.reset();
        el.transferDate.value = getTodayISO();
        await loadAccountsFresh();
      } else {
        showMsg(json.message || 'Không thể lưu chuyển tiền.', 'error');
      }
    } catch {
      showMsg('Lỗi kết nối tới máy chủ.', 'error');
    } finally {
      el.submitBtn.disabled = false;
      el.submitBtn.textContent = 'Xác nhận chuyển tiền';
    }
  });

  el.transferDate.value = getTodayISO();
  loadAccountsFresh();
}

// ─── Trang Quản lý (index.html / management.html) ────────────────────────────

function initManagementPage() {
  const menu = getEl('managementMenu');
  if (!menu) return;

  menu.querySelectorAll('.menu-btn[data-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-target');
      if (target) {
        window.location.href = target;
      }
    });
  });

  const el = {
    loading: getEl('accountsLoading'),
    error: getEl('accountsError'),
    empty: getEl('accountsEmpty'),
    list: getEl('accountsList'),
    totalRow: getEl('accountsTotalRow'),
    grandTotal: getEl('accountsGrandTotal')
  };

  if (!el.list) return;

  function showAccountError(msg) {
    el.loading?.classList.add('hidden');
    el.empty?.classList.add('hidden');
    el.list.classList.add('hidden');
    el.totalRow?.classList.add('hidden');
    if (el.error) {
      el.error.textContent = msg;
      el.error.classList.remove('hidden');
    }
  }

  async function loadTotalAccounts() {
    el.loading?.classList.remove('hidden');
    el.error?.classList.add('hidden');
    el.empty?.classList.add('hidden');
    el.list.classList.add('hidden');
    el.totalRow?.classList.add('hidden');
    el.list.innerHTML = '';

    try {
      const res = await fetch(`${API_URL}?action=getAccountBalances&_ts=${Date.now()}`);
      const json = await res.json();
      el.loading?.classList.add('hidden');

      if (json.status !== 'success') {
        showAccountError(json.message || 'Không tải được danh sách tài khoản.');
        return;
      }

      const accounts = Array.isArray(json.data) ? json.data : [];
      if (accounts.length === 0) {
        el.empty?.classList.remove('hidden');
        return;
      }

      let grandTotal = 0;
      accounts.forEach((acc) => {
        const name = String(acc.account_name || '').trim();
        if (!name) return;
        const bal = Number(acc.balance) || 0;
        grandTotal += bal;

        const li = document.createElement('li');
        li.className = 'account-summary-item';
        li.innerHTML = `
          <span class="account-summary-name">${escapeHtml(name)}</span>
          <span class="account-summary-bal ${bal < 0 ? 'neg' : 'pos'}">${formatVND(bal)}</span>
        `;
        li.addEventListener('click', () => {
          window.location.href = `account-detail.html?account_name=${encodeURIComponent(name)}`;
        });
        el.list.appendChild(li);
      });

      if (el.grandTotal) {
        el.grandTotal.textContent = formatVND(grandTotal);
      }

      el.list.classList.remove('hidden');
      el.totalRow?.classList.remove('hidden');
    } catch {
      showAccountError('Không kết nối được tới máy chủ.');
    }
  }

  loadTotalAccounts();
}

// ─── Báo cáo lợi nhuận công trình ────────────────────────────────────────────

// Nhóm trạng thái công trình: 'consulting' | 'profit' (đã bàn giao) | 'active' | 'cancelled'
function getProjectGroup(status) {
  const key = String(status || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (['huy', 'da huy', 'cancel', 'cancelled', 'canceled'].includes(key)) return 'cancelled';
  if (key === 'da ban giao') return 'profit';
  if (key === 'dang tu van') return 'consulting';
  return 'active';
}

// Bảng lợi nhuận ở tab Đã bàn giao, kèm nút sửa và xóa công trình.
function initProjectProfitPage({ onEdit, onDelete } = {}) {
  // API contract: each summary row has project_id, project_name, status, total_value,
  // customer_name, address, material_cost, labor_cost, and other_cost.
  const el = {
    loading: getEl('projectProfitLoading'),
    error: getEl('projectProfitError'),
    empty: getEl('projectProfitEmpty'),
    filters: getEl('projectProfitFilters'),
    customerFilter: getEl('projectProfitCustomerFilter'),
    customerSuggestions: getEl('projectProfitCustomerSuggestions'),
    addressFilter: getEl('projectProfitAddressFilter'),
    addressSuggestions: getEl('projectProfitAddressSuggestions'),
    sort: getEl('projectProfitSort'),
    tableWrap: getEl('projectProfitTableWrap'),
    tbody: getEl('projectProfitTableBody')
  };
  let projectRows = [];

  function getAmount(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : 0;
  }

  function normalizeFilterText(value) {
    return String(value || '')
      .trim()
      .toLocaleLowerCase('vi')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd');
  }

  function isCancelledProject(project) {
    const status = normalizeFilterText(project.status)
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    return ['huy', 'da huy', 'cancel', 'cancelled', 'canceled'].includes(status);
  }

  function populateFilterSuggestions() {
    const customers = [...new Set(
      projectRows.map((project) => project.customer_name).filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, 'vi'));
    const addresses = [...new Set(
      projectRows.map((project) => project.address).filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, 'vi'));

    el.customerSuggestions.innerHTML = customers
      .map((customer) => `<option value="${escapeHtml(customer)}"></option>`)
      .join('');
    el.addressSuggestions.innerHTML = addresses
      .map((address) => `<option value="${escapeHtml(address)}"></option>`)
      .join('');
  }

  function renderProjectProfits() {
    const customerKeyword = normalizeFilterText(el.customerFilter.value);
    const addressKeyword = normalizeFilterText(el.addressFilter.value);
    const sortMode = el.sort.value;
    const filtered = projectRows.filter((project) =>
      (!customerKeyword || normalizeFilterText(project.customer_name).includes(customerKeyword)) &&
      (!addressKeyword || normalizeFilterText(project.address).includes(addressKeyword))
    );

    if (sortMode.startsWith('profit-')) {
      const direction = sortMode === 'profit-desc' ? -1 : 1;
      filtered.sort((a, b) => direction * (a.profitPercent - b.profitPercent));
    } else if (sortMode.startsWith('status-')) {
      const direction = sortMode === 'status-asc' ? 1 : -1;
      filtered.sort((a, b) =>
        direction * a.status.localeCompare(b.status, 'vi', { sensitivity: 'base' })
      );
    }

    if (filtered.length === 0) {
      el.tbody.innerHTML = '';
      el.tableWrap.classList.add('hidden');
      el.empty.classList.remove('hidden');
      return;
    }

    el.empty.classList.add('hidden');
    el.tableWrap.classList.remove('hidden');
    el.tbody.innerHTML = filtered.map((project) => {
      const params = new URLSearchParams();
      if (project.project_id) params.set('project_id', project.project_id);
      if (project.project_name) params.set('project_name', project.project_name);
      const href = `project-profit-detail.html?${params.toString()}`;

      return `
        <tr>
          <td class="name"><a href="${escapeHtml(href)}">${escapeHtml(project.project_name || 'Chưa đặt tên')}</a></td>
          <td>${escapeHtml(project.status || '--')}</td>
          <td class="num">${formatVND(project.totalValue)}</td>
          <td class="num">${formatVND(project.materialCost)}</td>
          <td class="num">${formatVND(project.laborCost)}</td>
          <td class="num">${formatVND(project.otherCost)}</td>
          <td class="num profit-value ${project.profit < 0 ? 'loss' : ''}">${formatVND(project.profit)}</td>
          <td class="num profit-value ${project.profit < 0 ? 'loss' : ''}">${project.profitPercent.toFixed(2)}%</td>
          <td>
            <div class="row-actions">
              <button type="button" class="icon-btn edit" data-id="${escapeHtml(project.project_id)}"
                data-row="${project.row_number || ''}" title="Sửa công trình" aria-label="Sửa công trình">✎</button>
              <button type="button" class="icon-btn delete" data-id="${escapeHtml(project.project_id)}"
                data-row="${project.row_number || ''}" title="Xóa công trình" aria-label="Xóa công trình">🗑</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    el.tbody.querySelectorAll('.icon-btn').forEach((btn) => {
      const handler = btn.classList.contains('edit') ? onEdit : onDelete;
      btn.addEventListener('click', () => handler?.(btn.dataset.id, Number(btn.dataset.row) || 0));
    });
  }

  el.customerFilter?.addEventListener('input', renderProjectProfits);
  el.addressFilter?.addEventListener('input', renderProjectProfits);
  el.sort?.addEventListener('change', renderProjectProfits);

  async function loadProjectProfits() {
    el.loading?.classList.remove('hidden');
    el.error?.classList.add('hidden');
    el.empty?.classList.add('hidden');
    el.tableWrap?.classList.add('hidden');

    try {
      const response = await fetch(`${API_URL}?action=getProjectProfitSummary&_ts=${Date.now()}`, {
        cache: 'no-store'
      });
      const json = await response.json();
      if (json.status !== 'success') {
        throw new Error(json.message || 'Không thể tải dữ liệu lợi nhuận công trình.');
      }

      const projects = Array.isArray(json.data)
        ? json.data
        : Array.isArray(json.data?.projects)
          ? json.data.projects
          : null;
      if (!projects) throw new Error('Dữ liệu lợi nhuận công trình không đúng định dạng.');

      projectRows = projects
        .filter((project) => !isCancelledProject(project))
        .map((project) => {
          const totalValue = getAmount(project.total_value);
          const materialCost = getAmount(project.material_cost);
          const laborCost = getAmount(project.labor_cost);
          const otherCost = getAmount(project.other_cost);
          const profit = totalValue - materialCost - laborCost - otherCost;
          return {
            row_number: Number(project.row_number) || 0,
            project_id: String(project.project_id || ''),
            project_name: String(project.project_name || ''),
            status: String(project.status || ''),
            customer_name: String(project.customer_name || ''),
            address: String(project.address || ''),
            totalValue,
            materialCost,
            laborCost,
            otherCost,
            profit,
            profitPercent: totalValue > 0 ? (profit / totalValue) * 100 : 0
          };
        });

      if (projectRows.length === 0) {
        el.empty?.classList.remove('hidden');
        return;
      }

      populateFilterSuggestions();
      el.filters?.classList.remove('hidden');
      renderProjectProfits();
    } catch (error) {
      console.error('loadProjectProfits error:', error);
      if (el.error) {
        el.error.textContent = `Lỗi tải lợi nhuận công trình: ${error.message || error}`;
        el.error.classList.remove('hidden');
      }
    } finally {
      el.loading?.classList.add('hidden');
    }
  }

  loadProjectProfits();
  return { reload: loadProjectProfits };
}

function initProjectManagementTabs() {
  const tabs = [...document.querySelectorAll('[data-main-tab]')];
  const panels = {
    overview: getEl('projectsOverviewPanel'),
    profit: getEl('projectsProfitPanel')
  };

  function setActiveTab(tabName, updateUrl = true) {
    const activeTab = tabName === 'profit' ? 'profit' : 'overview';
    const activePanel = activeTab;
    tabs.forEach((tab) => {
      const isActive = tab.dataset.mainTab === activeTab;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', String(isActive));
      tab.tabIndex = isActive ? 0 : -1;
    });
    Object.entries(panels).forEach(([name, panel]) => {
      if (panel) panel.hidden = name !== activePanel;
    });

    if (updateUrl) {
      const url = new URL(window.location.href);
      url.hash = activeTab === 'profit' ? 'profit' : '';
      window.history.replaceState(null, '', url);
    }
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => setActiveTab(tab.dataset.mainTab));
  });
  setActiveTab(window.location.hash === '#profit' ? 'profit' : 'overview', false);
}

function initProjectProfitDetailPage() {
  // API contract: data contains project {project_id, project_name, status, total_value}
  // and costs [{group: material|labor|other, content, amount, supplier}].
  const params = new URLSearchParams(window.location.search);
  const projectId = params.get('project_id') || '';
  const projectName = params.get('project_name') || '';
  const groupLabels = {
    material: 'Nguyên vật liệu',
    labor: 'Nhân công',
    other: 'Phát sinh'
  };
  const el = {
    title: getEl('projectProfitDetailTitle'),
    meta: getEl('projectProfitDetailMeta'),
    loading: getEl('projectProfitDetailLoading'),
    error: getEl('projectProfitDetailError'),
    content: getEl('projectProfitDetailContent'),
    totalValue: getEl('projectTotalValue'),
    materialCost: getEl('projectMaterialCost'),
    laborCost: getEl('projectLaborCost'),
    otherCost: getEl('projectOtherCost'),
    grossProfit: getEl('projectGrossProfit'),
    tables: getEl('projectCostTables')
  };

  function getAmount(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : 0;
  }

  async function loadProjectProfitDetail() {
    if (!projectId && !projectName) {
      el.loading?.classList.add('hidden');
      if (el.error) {
        el.error.textContent = 'Thiếu mã hoặc tên công trình.';
        el.error.classList.remove('hidden');
      }
      return;
    }

    el.title.textContent = projectName || 'Chi tiết công trình';
    const query = new URLSearchParams({ action: 'getProjectProfitDetails', _ts: String(Date.now()) });
    if (projectId) query.set('project_id', projectId);
    if (projectName) query.set('project_name', projectName);

    try {
      const response = await fetch(`${API_URL}?${query.toString()}`, { cache: 'no-store' });
      const json = await response.json();
      if (json.status !== 'success') {
        throw new Error(json.message || 'Không thể tải chi tiết lợi nhuận công trình.');
      }

      const project = json.data?.project;
      const costs = json.data?.costs;
      if (!project || !Array.isArray(costs)) {
        throw new Error('Dữ liệu chi tiết công trình không đúng định dạng.');
      }

      const totalValue = getAmount(project.total_value);
      const totals = { material: 0, labor: 0, other: 0 };
      const groupedCosts = { material: [], labor: [], other: [] };
      costs.forEach((cost) => {
        const group = String(cost.group || '').trim().toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(groupedCosts, group)) return;
        const item = {
          content: String(cost.content || ''),
          amount: getAmount(cost.amount),
          supplier: String(cost.supplier || '')
        };
        groupedCosts[group].push(item);
        totals[group] += item.amount;
      });
      const grossProfit = totalValue - totals.material - totals.labor - totals.other;

      el.title.textContent = project.project_name || projectName || 'Chi tiết công trình';
      el.meta.textContent = project.status ? `Trạng thái: ${project.status}` : '';
      el.totalValue.textContent = formatVND(totalValue);
      el.materialCost.textContent = formatVND(totals.material);
      el.laborCost.textContent = formatVND(totals.labor);
      el.otherCost.textContent = formatVND(totals.other);
      el.grossProfit.textContent = formatVND(grossProfit);
      el.grossProfit.classList.toggle('loss', grossProfit < 0);
      el.grossProfit.classList.toggle('profit', grossProfit >= 0);

      el.tables.innerHTML = Object.entries(groupLabels).map(([group, label]) => {
        const rows = groupedCosts[group];
        const body = rows.length
          ? rows.map((item) => `
              <tr>
                <td>${escapeHtml(item.content || '--')}</td>
                <td class="num">${formatVND(item.amount)}</td>
                <td>${escapeHtml(item.supplier || '--')}</td>
              </tr>
            `).join('')
          : '<tr><td colspan="3" class="empty">Chưa có khoản chi.</td></tr>';
        return `
          <section>
            <h2>${label}</h2>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Nội dung chi</th><th class="num">Mức chi</th><th>Đơn vị cung cấp</th></tr></thead>
                <tbody>${body}</tbody>
              </table>
            </div>
          </section>
        `;
      }).join('');
      el.content?.classList.remove('hidden');
    } catch (error) {
      console.error('loadProjectProfitDetail error:', error);
      if (el.error) {
        el.error.textContent = `Lỗi tải chi tiết công trình: ${error.message || error}`;
        el.error.classList.remove('hidden');
      }
    } finally {
      el.loading?.classList.add('hidden');
    }
  }

  loadProjectProfitDetail();
}

// ─── 7. Trang Danh sách công trình (projects.html) ──────────────────────────

function initProjectsPage({ onChanged } = {}) {
  let projectsData = [];
  let activeGroup = ['consulting', 'cancelled'].includes(window.location.hash.slice(1))
    ? window.location.hash.slice(1)
    : 'active';
  let customersData = [];
  let isSubmitting = false;
  let projectForOrderSelection = null;
  let orderSelectionNotes = [];

  const el = {
    alert: getEl('pageAlert'),
    tableWrap: getEl('projectTableWrap'),
    thead: getEl('projectTableHead'),
    tbody: getEl('projectTableBody'),
    empty: getEl('emptyProjectState'),
    countText: getEl('projectCountText'),
    refreshBtn: getEl('refreshBtn'),
    filterStatus: getEl('filterStatus'),
    filterCustomer: getEl('filterCustomer'),
    clearCustomerBtn: getEl('clearCustomerFilterBtn'),
    filterCustomerSuggestions: getEl('filterCustomerSuggestions'),
    quickTabs: document.querySelectorAll('#quickFilterTabs .filter-chip'),
    groupTabs: document.querySelectorAll('#projectGroupTabs [data-project-group]'),
    modal: getEl('editProjectModal'),
    form: getEl('editProjectForm'),
    editId: getEl('editProjectId'),
    editRowNumber: getEl('editRowNumber'),
    editCustomer: getEl('editCustomerName'),
    editName: getEl('editProjectName'),
    editStatus: getEl('editProjectStatus'),
    handoverDateField: getEl('handoverDateField'),
    editHandoverDate: getEl('editHandoverDate'),
    cancelReasonField: getEl('cancelReasonField'),
    editCancelReason: getEl('editCancelReason'),
    editAddress: getEl('editProjectAddress'),
    editMaps: getEl('editMapsLink'),
    editQuote: getEl('editQuoteLink'),
    editTotal: getEl('editProjectTotal'),
    saveEditBtn: getEl('saveEditBtn'),
    closeModalBtn: getEl('closeEditModalBtn'),
    cancelEditBtn: getEl('cancelEditBtn'),
    orderSelectionModal: getEl('projectOrderSelectionModal'),
    orderSelectionTitle: getEl('projectOrderSelectionTitle'),
    orderCandidates: getEl('projectOrderCandidates'),
    orderSupplierSuggestions: getEl('projectOrderSupplierSuggestions'),
    orderSelectionSummary: getEl('projectOrderSelectionSummary'),
    selectAllOrders: getEl('selectAllProjectOrders'),
    selectAllOrdersLabel: getEl('selectAllProjectOrdersLabel'),
    createSelectedOrdersBtn: getEl('createSelectedProjectOrdersBtn'),
    closeOrderSelectionBtn: getEl('closeProjectOrderSelectionBtn'),
    cancelOrderSelectionBtn: getEl('cancelProjectOrderSelectionBtn')
  };

  attachCurrencyInput(el.editTotal);

  function extractStatusText(rawStatus) {
    if (rawStatus == null) return '';
    if (typeof rawStatus === 'string' || typeof rawStatus === 'number') {
      return String(rawStatus).trim();
    }
    if (typeof rawStatus === 'object') {
      const candidate =
        rawStatus.name ??
        rawStatus.label ??
        rawStatus.value ??
        rawStatus.status ??
        rawStatus.text ??
        '';
      if (typeof candidate === 'string' || typeof candidate === 'number') {
        return String(candidate).trim();
      }
      const firstString = Object.values(rawStatus).find(
        (v) => typeof v === 'string' && v.trim()
      );
      return firstString ? firstString.trim() : '';
    }
    return '';
  }

  function syncClearCustomerButton() {
    if (!el.clearCustomerBtn || !el.filterCustomer) return;
    const hasText = Boolean(el.filterCustomer.value.trim());
    el.clearCustomerBtn.classList.toggle('hidden', !hasText);
  }

  function syncStatusConditionalFields(defaultHandoverDate = '') {
    const statusVal = (el.editStatus?.value || '').trim();
    const isHandover = statusVal === 'Đã bàn giao';
    const isCancelled = statusVal === 'Đã hủy';

    el.handoverDateField?.classList.toggle('hidden', !isHandover);
    if (el.editHandoverDate) {
      el.editHandoverDate.required = isHandover;
      if (isHandover && !el.editHandoverDate.value) {
        const cleanDate = String(defaultHandoverDate || '').slice(0, 10);
        el.editHandoverDate.value = cleanDate || getTodayISO();
      }
    }

    el.cancelReasonField?.classList.toggle('hidden', !isCancelled);
    if (el.editCancelReason) {
      el.editCancelReason.required = isCancelled;
    }
  }

  function setEditProjectStatusValue(item) {
    if (!el.editStatus) return;

    const rawCandidate =
      item?.status ??
      item?.project_status ??
      item?.trang_thai ??
      item?.['Trạng thái'] ??
      item?.['TrangThai'] ??
      '';

    const cleaned = extractStatusText(rawCandidate);
    if (!cleaned) {
      el.editStatus.selectedIndex = 0;
      return;
    }

    const normalizedTarget = cleaned.replace(/\s+/g, ' ').toLowerCase();
    const matchedOpt = Array.from(el.editStatus.options).find(
      (opt) => opt.value.replace(/\s+/g, ' ').toLowerCase() === normalizedTarget
    );

    if (matchedOpt) {
      el.editStatus.value = matchedOpt.value;
      return;
    }

    const existingCustom = Array.from(el.editStatus.options).find(
      (opt) => opt.value === cleaned
    );
    if (!existingCustom) {
      const opt = document.createElement('option');
      opt.value = cleaned;
      opt.textContent = cleaned;
      el.editStatus.appendChild(opt);
    }
    el.editStatus.value = cleaned;
  }

  function showAlert(type, message) {
    if (!el.alert) return;
    el.alert.className = `alert-box ${type}`;
    el.alert.textContent = message;
  }

  function hideAlert() {
    if (!el.alert) return;
    el.alert.className = 'alert-box';
    el.alert.textContent = '';
  }

  function getStatusClass(status) {
    const label = extractStatusText(status);
    switch (label) {
      case 'Đã bàn giao': return 'status-done';
      case 'Đã hủy': return 'status-cancel';
      case 'Đang tư vấn':
      case 'Chờ sản xuất':
      case 'Chờ lắp đặt': return 'status-pending';
      default: return 'status-active';
    }
  }

  function getSortedCustomerNames() {
    const nameSet = new Set();
    customersData.forEach((c) => {
      const name = typeof c === 'string' ? c : c?.name;
      if (name && String(name).trim()) nameSet.add(String(name).trim());
    });
    projectsData.forEach((p) => {
      if (p.customer_name && p.customer_name.trim()) nameSet.add(p.customer_name.trim());
    });
    return Array.from(nameSet).sort((a, b) => a.localeCompare(b, 'vi'));
  }

  function populateEditCustomerDropdown(selectedCustomer = '') {
    if (!el.editCustomer) return;
    const names = getSortedCustomerNames();
    const cleanSelected = String(selectedCustomer || '').trim();
    if (cleanSelected && !names.includes(cleanSelected)) {
      names.unshift(cleanSelected);
    }

    el.editCustomer.innerHTML =
      '<option value="">-- Chọn khách hàng --</option>' +
      names.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');

    el.editCustomer.value = cleanSelected;
  }

  function refreshCustomerDatalists() {
    const names = getSortedCustomerNames();
    const optionsHtml = names
      .map((c) => `<option value="${escapeHtml(c)}"></option>`)
      .join('');

    if (el.filterCustomerSuggestions) {
      el.filterCustomerSuggestions.innerHTML = optionsHtml;
    }
    populateEditCustomerDropdown(el.editCustomer?.value || '');
  }

  function openEditModal(projectId, rowNumber) {
    const item = projectsData.find(
      (p) =>
        (projectId && String(p.project_id) === String(projectId)) ||
        (rowNumber && Number(p.row_number) === Number(rowNumber))
    );
    if (!item || !el.modal) return;

    el.editId.value = item.project_id || '';
    el.editRowNumber.value = item.row_number || '';
    el.editName.value = item.project_name || '';

    setEditProjectStatusValue(item);

    populateEditCustomerDropdown(item.customer_name || '');
    el.editAddress.value = item.address || '';
    el.editMaps.value = item.maps_link || '';
    el.editQuote.value = item.quote_link || '';
    if (el.editTotal) {
      el.editTotal.value = item.total_value > 0 ? item.total_value.toLocaleString('vi-VN') : '';
    }

    const existingHandover = String(item.handover_date || '').slice(0, 10);
    el.editHandoverDate.value =
      existingHandover || (el.editStatus.value === 'Đã bàn giao' ? getTodayISO() : '');
    el.editCancelReason.value = item.cancel_reason || '';

    syncStatusConditionalFields(existingHandover);
    el.modal.classList.remove('hidden');
  }

  function closeEditModal() {
    el.modal?.classList.add('hidden');
  }

  el.editStatus?.addEventListener('change', () => {
    syncStatusConditionalFields();
  });

  el.closeModalBtn?.addEventListener('click', closeEditModal);
  el.cancelEditBtn?.addEventListener('click', closeEditModal);
  el.modal?.addEventListener('click', (e) => {
    if (e.target === el.modal && !isSubmitting) closeEditModal();
  });
  el.orderCandidates?.addEventListener('change', syncOrderSelectionState);
  el.orderCandidates?.addEventListener('input', syncOrderSelectionState);
  el.selectAllOrders?.addEventListener('change', () => {
    el.orderCandidates?.querySelectorAll('[data-order-candidate]').forEach((checkbox) => {
      checkbox.checked = el.selectAllOrders.checked;
    });
    syncOrderSelectionState();
  });
  el.createSelectedOrdersBtn?.addEventListener('click', createSelectedProjectOrders);
  el.closeOrderSelectionBtn?.addEventListener('click', closeProjectOrderSelection);
  el.cancelOrderSelectionBtn?.addEventListener('click', closeProjectOrderSelection);
  el.orderSelectionModal?.addEventListener('click', (e) => {
    if (e.target === el.orderSelectionModal) closeProjectOrderSelection();
  });

  el.form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const projectName = el.editName.value.trim();
    const statusVal = el.editStatus.value;
    const handoverDate = statusVal === 'Đã bàn giao' ? (el.editHandoverDate.value || getTodayISO()) : '';
    const cancelReason = statusVal === 'Đã hủy' ? el.editCancelReason.value.trim() : '';

    if (!projectName) {
      showAlert('error', 'Vui lòng nhập tên công trình.');
      return;
    }
    if (statusVal === 'Đã hủy' && !cancelReason) {
      showAlert('error', 'Vui lòng nhập lý do hủy công trình.');
      el.editCancelReason?.focus();
      return;
    }
    if (!el.editCustomer.value.trim()) {
      showAlert('error', 'Vui lòng chọn khách hàng.');
      el.editCustomer.focus();
      return;
    }
    if (el.editMaps.value.trim() && !el.editMaps.validity.valid) {
      showAlert('error', 'Link Maps không hợp lệ. Hãy nhập URL đầy đủ, ví dụ https://maps.google.com/...');
      el.editMaps.focus();
      return;
    }
    if (el.editQuote.value.trim() && !el.editQuote.validity.valid) {
      showAlert('error', 'Link báo giá không hợp lệ. Hãy nhập URL đầy đủ, ví dụ https://...');
      el.editQuote.focus();
      return;
    }

    isSubmitting = true;
    renderProjects();
    if (el.saveEditBtn) {
      el.saveEditBtn.disabled = true;
      el.saveEditBtn.textContent = 'Đang lưu...';
    }
    hideAlert();

    const payload = {
      action: 'updateProject',
      project_id: el.editId.value.trim(),
      row_number: Number(el.editRowNumber.value) || 0,
      project_name: projectName,
      status: statusVal,
      handover_date: handoverDate,
      cancel_reason: cancelReason,
      customer_name: el.editCustomer.value.trim(),
      address: el.editAddress.value.trim(),
      maps_link: el.editMaps.value.trim(),
      quote_link: el.editQuote.value.trim(),
      created_by: getCurrentUserName()
    };
    if (el.editTotal) payload.total_value = parseVND(el.editTotal.value);

    try {
      const result = await postJson(payload);
      if (result.status !== 'success') {
        throw new Error(result.message || 'Cập nhật công trình thất bại.');
      }

      try { sessionStorage.removeItem(FINANCE_INIT_CACHE_KEY); } catch {}
      closeEditModal();
      await loadProjectsFromApi();
      showAlert('success', result.message || 'Đã cập nhật công trình thành công!');
      onChanged?.();
      if (result.data?.is_starting) {
        if (payload.quote_link) {
          await createProjectInfo(payload.project_id, payload.row_number);
        } else {
          showAlert('error', 'Đã chuyển trạng thái, nhưng công trình chưa có link báo giá nên chưa tạo được file Thông tin công trình. Hãy thêm link báo giá rồi bấm "Tạo file và chọn đơn" ở tab Đang triển khai.');
        }
      }
    } catch (err) {
      console.error('updateProject error:', err);
      closeEditModal();
      showAlert('error', `Lỗi cập nhật: ${err.message || err}`);
    } finally {
      isSubmitting = false;
      if (el.saveEditBtn) {
        el.saveEditBtn.disabled = false;
        el.saveEditBtn.textContent = 'Lưu thay đổi';
      }
      renderProjects();
    }
  });

  function populateStatusFilter() {
    if (!el.filterStatus) return;
    const previous = el.filterStatus.value;
    const statuses = [...new Set(
      projectsData
        .filter((item) => getProjectGroup(item.status) === activeGroup)
        .map((item) => extractStatusText(item.status))
    )].sort((a, b) => a.localeCompare(b, 'vi'));
    el.filterStatus.innerHTML = '<option value="">Tất cả trạng thái</option>' +
      statuses.map((st) => `<option value="${escapeHtml(st)}">${escapeHtml(st)}</option>`).join('');
    el.filterStatus.value = statuses.includes(previous) ? previous : '';
  }

  function setGroup(groupName, updateUrl = true) {
    activeGroup = ['consulting', 'cancelled'].includes(groupName) ? groupName : 'active';
    const isConsulting = activeGroup === 'consulting';
    el.groupTabs.forEach((tab) => {
      const isActive = tab.dataset.projectGroup === activeGroup;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', String(isActive));
    });
    // Tab Đang tư vấn chỉ có một trạng thái nên không cần bộ lọc trạng thái.
    el.filterStatus?.classList.toggle('hidden', isConsulting);
    el.quickTabs.forEach((tab) => {
      if (tab.dataset.mode === 'status') tab.classList.toggle('hidden', isConsulting);
    });
    populateStatusFilter();
    if (el.thead) {
      const columns = isConsulting
        ? ['Tên công trình', 'Địa chỉ', 'Tổng đơn', 'Thao tác']
        : ['Tên công trình', 'Trạng thái', 'Tổng giá trị', 'Link báo giá', 'Thông tin CT', 'Thao tác'];
      el.thead.innerHTML = columns.map((name) => `<th>${name}</th>`).join('');
    }
    if (projectsData.length > 0) renderProjects();
    if (updateUrl) {
      const url = new URL(window.location.href);
      url.hash = activeGroup === 'active' ? '' : activeGroup;
      window.history.replaceState(null, '', url);
    }
  }

  el.groupTabs.forEach((tab) => {
    tab.addEventListener('click', () => setGroup(tab.dataset.projectGroup));
  });
  setGroup(activeGroup, false);

  function syncOrderSelectionState() {
    const checkboxes = [...(el.orderCandidates?.querySelectorAll('[data-order-candidate]') || [])];
    const selected = checkboxes.filter((checkbox) => checkbox.checked);
    const selectedCount = selected.length;
    const hasMissingSupplier = selected.some((checkbox) =>
      !checkbox.closest('.order-selection-item')?.querySelector('[data-order-supplier]')?.value.trim()
    );
    if (el.orderSelectionSummary) {
      const messages = [];
      if (hasMissingSupplier) messages.push('Nhập nhà cung cấp cho các đơn được chọn.');
      messages.push(...orderSelectionNotes);
      el.orderSelectionSummary.textContent =
        `${selectedCount}/${checkboxes.length} đơn được chọn.${messages.length ? ` ${messages.join(' ')}` : ''}`;
    }
    if (el.selectAllOrders) {
      el.selectAllOrders.checked = checkboxes.length > 0 && selectedCount === checkboxes.length;
      el.selectAllOrders.indeterminate = selectedCount > 0 && selectedCount < checkboxes.length;
    }
    if (el.createSelectedOrdersBtn) {
      el.createSelectedOrdersBtn.disabled = isSubmitting || selectedCount === 0 || hasMissingSupplier;
      el.createSelectedOrdersBtn.textContent = isSubmitting
        ? 'Đang tạo...'
        : `Tạo đơn hàng (${selectedCount})`;
    }
  }

  function openProjectOrderSelection(project, candidates, notes, supplierSuggestions) {
    projectForOrderSelection = project;
    orderSelectionNotes = Array.isArray(notes) ? notes : [];
    if (el.orderSelectionTitle) {
      el.orderSelectionTitle.textContent = `Chọn đơn hàng dự kiến — ${project.project_name || 'Công trình'}`;
    }
    if (el.orderCandidates) {
      const supplierOptions = new Set(
        (Array.isArray(supplierSuggestions) ? supplierSuggestions : [])
          .map((supplier) => String(supplier || '').trim())
          .filter(Boolean)
      );
      candidates.forEach((order) => {
        const supplier = String(order.supplier || '').trim();
        if (supplier) supplierOptions.add(supplier);
      });
      if (el.orderSupplierSuggestions) {
        el.orderSupplierSuggestions.innerHTML = Array.from(supplierOptions)
          .sort((a, b) => a.localeCompare(b, 'vi'))
          .map((supplier) => `<option value="${escapeHtml(supplier)}"></option>`)
          .join('');
      }
      el.orderCandidates.innerHTML = candidates.length
        ? candidates.map((order) => `
            <div class="order-selection-item">
              <input type="checkbox" data-order-candidate
                aria-label="Chọn đơn hàng ${escapeHtml(order.supplier || '')}"
                value="${escapeHtml(order.supplier_key)}" checked />
              <span>
                <input type="text" class="order-selection-supplier-input" data-order-supplier
                  list="projectOrderSupplierSuggestions" autocomplete="off"
                  value="${escapeHtml(order.supplier || '')}" placeholder="Nhập để tìm nhà cung cấp..." />
                <span class="order-selection-content">${escapeHtml(order.content || '--')}</span>
              </span>
            </div>
          `).join('')
        : '<div class="order-selection-item">Không có đơn dự kiến mới cần tạo.</div>';
    }
    el.selectAllOrdersLabel?.classList.toggle('hidden', candidates.length === 0);
    el.orderSelectionModal?.classList.remove('hidden');
    syncOrderSelectionState();
  }

  function closeProjectOrderSelection() {
    if (isSubmitting) return;
    el.orderSelectionModal?.classList.add('hidden');
    projectForOrderSelection = null;
    orderSelectionNotes = [];
  }

  async function createSelectedProjectOrders() {
    if (isSubmitting || !projectForOrderSelection) return;
    const selectedSuppliers = [...(el.orderCandidates?.querySelectorAll('[data-order-candidate]:checked') || [])]
      .map((checkbox) => ({
        supplier_key: checkbox.value,
        supplier: checkbox.closest('.order-selection-item')?.querySelector('[data-order-supplier]')?.value.trim() || ''
      }));
    if (!selectedSuppliers.length) {
      syncOrderSelectionState();
      return;
    }
    if (selectedSuppliers.some((selection) => !selection.supplier)) {
      syncOrderSelectionState();
      return;
    }

    isSubmitting = true;
    syncOrderSelectionState();
    try {
      const result = await postJson({
        action: 'createWaitingOrders',
        project_id: projectForOrderSelection.project_id,
        row_number: projectForOrderSelection.row_number,
        selected_suppliers: selectedSuppliers,
        created_by: getCurrentUserName()
      });
      if (result.status !== 'success') {
        throw new Error(result.message || 'Không tạo được các đơn đã chọn.');
      }

      const orders = result.data?.orders || [];
      const notes = result.data?.notes || [];
      el.orderSelectionModal?.classList.add('hidden');
      projectForOrderSelection = null;
      orderSelectionNotes = [];
      await loadProjectsFromApi();
      showAlert('success', [
        result.message,
        ...orders.map((order) => `• ${order.supplier || 'Chưa có nhà cung cấp'}: ${order.content}`),
        ...(notes.length ? ['', 'Cần kiểm tra:', ...notes.map((note) => `• ${note}`)] : [])
      ].join('\n'));
    } catch (error) {
      console.error('createSelectedProjectOrders error:', error);
      showAlert('error', `Không tạo được đơn đã chọn: ${error.message || error}`);
    } finally {
      isSubmitting = false;
      renderProjects();
      syncOrderSelectionState();
    }
  }

  // Tạo file Thông tin công trình từ báo giá, sau đó cho phép chọn đơn cần tạo.
  async function createProjectInfo(projectId, rowNumber) {
    isSubmitting = true;
    renderProjects();
    showAlert('success', 'Đang tạo file Thông tin công trình và danh sách đơn dự kiến, vui lòng đợi...');
    try {
      const result = await postJson({
        action: 'createProjectInfo',
        project_id: projectId,
        row_number: rowNumber,
        created_by: getCurrentUserName()
      });
      if (result.status !== 'success') throw new Error(result.message || 'Không tạo được file.');
      await loadProjectsFromApi();
      const project = projectsData.find((item) =>
        (projectId && String(item.project_id) === String(projectId)) ||
        (rowNumber && Number(item.row_number) === Number(rowNumber))
      ) || { project_id: projectId, row_number: rowNumber, project_name: '' };
      const orders = result.data?.orders || [];
      const notes = result.data?.notes || [];
      let supplierSuggestions = [];
      try {
        const supplierResponse = await fetch(`${API_URL}?action=getSuppliers&_t=${Date.now()}`, {
          cache: 'no-store'
        });
        const supplierJson = await supplierResponse.json();
        if (!supplierResponse.ok || supplierJson.status !== 'success') {
          throw new Error(supplierJson.message || 'Không thể tải danh sách nhà cung cấp.');
        }
        supplierSuggestions = (supplierJson.data?.suppliers || [])
          .map((supplier) => String(supplier.name || '').trim())
          .filter(Boolean);
      } catch (error) {
        console.error('load project order supplier suggestions error:', error);
        notes.push(`Không tải được danh sách nhà cung cấp gợi ý: ${error.message || error}`);
      }
      showAlert('success', result.message);
      openProjectOrderSelection(project, orders, notes, supplierSuggestions);
    } catch (err) {
      console.error('createProjectInfo error:', err);
      showAlert('error', `Chưa tạo được file Thông tin công trình: ${String(err.message || err).replace(/^Error: /, '')}\nSửa xong, bấm "Tạo file và chọn đơn" ở tab Đang triển khai để làm lại.`);
    } finally {
      isSubmitting = false;
      renderProjects();
      syncOrderSelectionState();
    }
  }

  function renderProjects() {
    const isConsulting = activeGroup === 'consulting';
    const statusKeyword = isConsulting ? '' : (el.filterStatus?.value || '').trim();
    const customerKeyword = (el.filterCustomer?.value || '').trim().toLowerCase();

    const filtered = projectsData.filter((item) => {
      const matchStatus = getProjectGroup(item.status) === activeGroup &&
        (!statusKeyword || extractStatusText(item.status) === statusKeyword);
      const matchCustomer =
        !customerKeyword || String(item.customer_name || '').toLowerCase().includes(customerKeyword);
      return matchStatus && matchCustomer;
    });

    if (el.countText) {
      el.countText.textContent = `Hiển thị ${filtered.length} công trình`;
    }

    if (filtered.length === 0) {
      if (el.tbody) el.tbody.innerHTML = '';
      el.tableWrap?.classList.add('hidden');
      el.empty?.classList.remove('hidden');
      return;
    }

    el.empty?.classList.add('hidden');
    el.tableWrap?.classList.remove('hidden');
    if (!el.tbody) return;

    el.tbody.innerHTML = filtered
      .map((item) => {
        const statusLabel = extractStatusText(item.status) || 'Đang tư vấn';
        const quoteCell = item.quote_link
          ? `<a href="${escapeHtml(item.quote_link)}" target="_blank" rel="noopener noreferrer" class="quote-link">Xem báo giá ↗</a>`
          : `<span class="no-link">Chưa có</span>`;
        const infoCell = item.info_link
          ? `<a href="${escapeHtml(item.info_link)}" target="_blank" rel="noopener noreferrer" class="quote-link">Mở file ↗</a>
             <button type="button" class="btn-info" data-id="${escapeHtml(item.project_id)}" data-row="${item.row_number || ''}"
               title="Tạo danh sách đơn dự kiến" ${isSubmitting ? 'disabled' : ''}>Chọn đơn</button>`
          : /^https?:/.test(item.quote_link)
            ? `<button type="button" class="btn-info" data-id="${escapeHtml(item.project_id)}" data-row="${item.row_number || ''}"
                title="Tạo file Thông tin công trình và danh sách đơn dự kiến" ${isSubmitting ? 'disabled' : ''}>Tạo file và chọn đơn</button>`
            : `<span class="no-link">Chưa có</span>`;

        return `
          <tr>
            <td class="col-name">${escapeHtml(item.project_name)}</td>
            ${isConsulting
              ? `<td>${escapeHtml(item.address || '--')}</td>`
              : `<td class="col-status"><span class="status-badge ${getStatusClass(statusLabel)}">${escapeHtml(statusLabel)}</span></td>`}
            <td class="col-value">${formatVND(item.total_value)}</td>
            ${isConsulting ? '' : `<td class="col-quote">${quoteCell}</td><td class="col-quote">${infoCell}</td>`}
            <td class="col-actions">
              <div class="row-actions">
                <button
                  type="button"
                  class="icon-btn edit"
                  data-id="${escapeHtml(item.project_id)}"
                  data-row="${item.row_number || ''}"
                  title="Sửa công trình"
                  aria-label="Sửa công trình"
                  ${isSubmitting ? 'disabled' : ''}
                >✎</button>
                <button
                  type="button"
                  class="icon-btn delete"
                  data-id="${escapeHtml(item.project_id)}"
                  data-row="${item.row_number || ''}"
                  title="Xóa công trình"
                  aria-label="Xóa công trình"
                  ${isSubmitting ? 'disabled' : ''}
                >🗑</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    el.tbody.querySelectorAll('.icon-btn.edit').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openEditModal(btn.dataset.id, Number(btn.dataset.row) || 0);
      });
    });

    el.tbody.querySelectorAll('.btn-info').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = projectsData.find((p) => Number(p.row_number) === Number(btn.dataset.row));
        if (!item || !window.confirm(`Tạo/cập nhật file Thông tin công trình và chọn đơn dự kiến cho "${item.project_name}"?`)) return;
        createProjectInfo(item.project_id, item.row_number);
      });
    });

    el.tbody.querySelectorAll('.icon-btn.delete').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        deleteProject(btn.dataset.id, Number(btn.dataset.row) || 0);
      });
    });
  }

  function normalizeProjectItems(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .map((item, idx) => {
        if (typeof item === 'string') {
          const name = item.trim();
          if (!name) return null;
          return {
            project_id: `PRJ_${idx + 1}`,
            row_number: idx + 2,
            project_name: name,
            status: 'Đang lắp đặt',
            handover_date: '',
            cancel_reason: '',
            customer_name: '',
            address: '',
            maps_link: '',
            quote_link: '',
            total_value: 0
          };
        }
        if (!item || typeof item !== 'object') return null;
        const projectName = String(item.project_name || item.name || '').trim();
        if (!projectName) return null;

        const rawStatus =
          item.status ?? item.project_status ?? item.trang_thai ?? item['TrangThai'] ?? '';
        const cleanStatus = extractStatusText(rawStatus) || 'Đang tư vấn';

        return {
          project_id: String(item.project_id || item.id || '').trim(),
          row_number: Number(item.row_number) || idx + 2,
          project_name: projectName,
          status: cleanStatus,
          handover_date: String(
            item.handover_date || item.ngaybangiao || item['NgayBanGiao'] || ''
          ).trim(),
          cancel_reason: String(
            item.cancel_reason || item.lydohuy || item['LyDoHuy'] || ''
          ).trim(),
          customer_name: String(
            item.customer_name || item.khachhang || item['KhachHang'] || ''
          ).trim(),
          address: String(item.address || item.diachi || item['DiaChi'] || '').trim(),
          maps_link: String(item.maps_link || item.maplink || item['MapLink'] || '').trim(),
          info_link: String(item.info_link || '').trim(),
          quote_link: String(item.quote_link || item.quotelink || item['QuoteLink'] || '').trim(),
          total_value: Number(item.total_value ?? item.tonggiatri ?? item['TongGiaTri'] ?? 0) || 0
        };
      })
      .filter(Boolean);
  }

  async function loadProjectsFromApi() {
    hideAlert();
    if (el.countText) el.countText.textContent = 'Đang tải danh sách công trình...';

    try {
      const url = `${API_URL}?action=getProjectsInitData&_t=${Date.now()}`;
      const res = await fetch(url, { cache: 'no-store' });
      const text = await res.text();
      const json = JSON.parse(text);

      if (json.status !== 'success') {
        throw new Error(json.message || 'Không thể tải danh sách công trình.');
      }

      const rawProjects = Array.isArray(json.data)
        ? json.data
        : Array.isArray(json.data?.projects)
          ? json.data.projects
          : [];

      projectsData = normalizeProjectItems(rawProjects);

      if (Array.isArray(json.data?.customers) && json.data.customers.length > 0) {
        customersData = json.data.customers;
      } else {
        try {
          const finJson = await fetchFinanceInitData({ forceRefresh: true });
          if (Array.isArray(finJson?.data?.customers)) {
            customersData = finJson.data.customers;
          }
        } catch {}
      }

      populateStatusFilter();
      refreshCustomerDatalists();
      renderProjects();
    } catch (err) {
      console.error('loadProjectsFromApi error:', err);
      if (el.countText) el.countText.textContent = 'Hiển thị 0 công trình';
      if (el.tbody) el.tbody.innerHTML = '';
      el.tableWrap?.classList.add('hidden');
      el.empty?.classList.add('hidden');
      showAlert('error', `Không kết nối được tới API: ${err.message || err}`);
    }
  }

  async function deleteProject(projectId, rowNumber) {
    if (isSubmitting) return;
    const item = projectsData.find(
      (p) =>
        (projectId && String(p.project_id) === String(projectId)) ||
        (rowNumber && Number(p.row_number) === Number(rowNumber))
    );
    if (!item) return;

    const ok = window.confirm(
      `Bạn có chắc muốn xóa công trình "${item.project_name}" không?`
    );
    if (!ok) return;

    isSubmitting = true;
    renderProjects();
    hideAlert();

    try {
      const result = await postJson({
        action: 'deleteProject',
        project_id: item.project_id || '',
        row_number: item.row_number || 0
      });

      if (result.status !== 'success') {
        throw new Error(result.message || 'Xóa công trình thất bại.');
      }

      try { sessionStorage.removeItem(FINANCE_INIT_CACHE_KEY); } catch {}
      await loadProjectsFromApi();
      showAlert('success', result.message || 'Đã xóa công trình thành công.');
      onChanged?.();
    } catch (err) {
      console.error('deleteProject error:', err);
      showAlert('error', `Lỗi xóa công trình: ${err.message || err}`);
    } finally {
      isSubmitting = false;
      renderProjects();
    }
  }

  el.filterStatus?.addEventListener('change', renderProjects);
  el.filterCustomer?.addEventListener('input', () => {
    syncClearCustomerButton();
    renderProjects();
  });
  el.clearCustomerBtn?.addEventListener('click', () => {
    if (!el.filterCustomer) return;
    el.filterCustomer.value = '';
    syncClearCustomerButton();
    renderProjects();
    el.filterCustomer.focus();
  });
  el.refreshBtn?.addEventListener('click', loadProjectsFromApi);

  el.quickTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      el.quickTabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const mode = tab.dataset.mode;
      if (mode === 'all') {
        if (el.filterStatus) el.filterStatus.value = '';
        if (el.filterCustomer) el.filterCustomer.value = '';
        syncClearCustomerButton();
        renderProjects();
      } else if (mode === 'status') {
        el.filterStatus?.focus();
      } else if (mode === 'customer') {
        el.filterCustomer?.focus();
      }
    });
  });

  loadProjectsFromApi();
  return { edit: openEditModal, remove: deleteProject, setGroup };
}

  function normalizeProjectItems(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .map((item, idx) => {
        if (typeof item === 'string') {
          const name = item.trim();
          if (!name) return null;
          return {
            project_id: `PRJ_${idx + 1}`,
            row_number: idx + 2,
            project_name: name,
            status: 'Đang thi công',
            customer_name: '',
            address: '',
            maps_link: '',
            quote_link: '',
            total_value: 0
          };
        }
        if (!item || typeof item !== 'object') return null;
        const projectName = String(item.project_name || item.name || '').trim();
        if (!projectName) return null;
        return {
          project_id: String(item.project_id || item.id || '').trim(),
          row_number: Number(item.row_number) || idx + 2,
          project_name: projectName,
          status: String(item.status || 'Đang báo giá').trim(),
          customer_name: String(
            item.customer_name || item.khachhang || item['KhachHang'] || ''
          ).trim(),
          address: String(item.address || item.diachi || item['DiaChi'] || '').trim(),
          maps_link: String(item.maps_link || item.maplink || item['MapLink'] || '').trim(),
          quote_link: String(item.quote_link || item.quotelink || item['QuoteLink'] || '').trim(),
          total_value: Number(item.total_value ?? item.tonggiatri ?? item['TongGiaTri'] ?? 0) || 0
        };
      })
      .filter(Boolean);
  }

  async function loadProjectsFromApi() {
    hideAlert();
    if (el.countText) el.countText.textContent = 'Đang tải danh sách công trình...';

    try {
      const url = `${API_URL}?action=getProjectsInitData&_t=${Date.now()}`;
      const res = await fetch(url, { cache: 'no-store' });
      const text = await res.text();
      const json = JSON.parse(text);

      if (json.status !== 'success') {
        throw new Error(json.message || 'Không thể tải danh sách công trình.');
      }

      const rawProjects = Array.isArray(json.data)
        ? json.data
        : Array.isArray(json.data?.projects)
          ? json.data.projects
          : [];

      projectsData = normalizeProjectItems(rawProjects);

      if (Array.isArray(json.data?.customers) && json.data.customers.length > 0) {
        customersData = json.data.customers;
      } else {
        try {
          const finJson = await fetchFinanceInitData({ forceRefresh: true });
          if (Array.isArray(finJson?.data?.customers)) {
            customersData = finJson.data.customers;
          }
        } catch {
          // Bỏ qua nếu không có customers
        }
      }

      refreshCustomerDatalists();
      renderProjects();
    } catch (err) {
      console.error('loadProjectsFromApi error:', err);
      if (el.countText) el.countText.textContent = 'Hiển thị 0 công trình';
      if (el.list) el.list.innerHTML = '';
      if (el.empty) el.empty.style.display = 'none';
      showAlert('error', `Không kết nối được tới API: ${err.message || err}`);
    }
  }

// ─── 8. Trang Thêm công trình (project-add.html) ────────────────────────────

function initProjectAddPage() {
  const form = getEl('addProjectForm');
  const statusMsg = getEl('formStatusMsg');
  const customerInput = getEl('customerName');
  const customerSuggestList = getEl('customerSuggestList');
  const projectNameInput = getEl('projectName');
  const projectStatusSelect = getEl('projectStatus');
  const handoverDateGroup = getEl('addHandoverDateGroup');
  const handoverDateInput = getEl('handoverDate');
  const cancelReasonGroup = getEl('addCancelReasonGroup');
  const cancelReasonInput = getEl('cancelReason');
  const mapsInput = getEl('mapsLink');
  const addressInput = getEl('projectAddress');
  const quoteInput = getEl('quoteLink');
  const totalInput = getEl('projectTotal');
  const openMapsBtn = getEl('openMapsBtn');
  const submitBtn = getEl('submitBtn');

  let knownCustomers = [];

  attachCurrencyInput(totalInput);

  function showStatus(type, text) {
    if (!statusMsg) return;
    statusMsg.className = `status-msg ${type}`;
    statusMsg.textContent = text;
  }

  function syncStatusFields() {
    const statusVal = (projectStatusSelect?.value || 'Đang tư vấn').trim();
    const isHandover = statusVal === 'Đã bàn giao';
    const isCancelled = statusVal === 'Đã hủy';

    handoverDateGroup?.classList.toggle('hidden', !isHandover);
    if (handoverDateInput) {
      handoverDateInput.required = isHandover;
      if (isHandover && !handoverDateInput.value) {
        handoverDateInput.value = getTodayISO();
      }
    }

    cancelReasonGroup?.classList.toggle('hidden', !isCancelled);
    if (cancelReasonInput) {
      cancelReasonInput.required = isCancelled;
    }
  }

  function renderCustomerSuggestions(customers) {
    if (!customerSuggestList) return;
    customerSuggestList.innerHTML = '';
    (Array.isArray(customers) ? customers : []).forEach((c) => {
      const name = typeof c === 'string' ? c : c.name;
      if (!name || !name.trim()) return;
      const opt = document.createElement('option');
      opt.value = name.trim();
      const meta = typeof c === 'object' ? [c.category, c.address].filter(Boolean).join(' · ') : '';
      if (meta) opt.label = `${name.trim()} (${meta})`;
      customerSuggestList.appendChild(opt);
    });
  }

  async function loadCustomerSuggestions() {
    try {
      const url = `${API_URL}?action=getProjectsInitData&_t=${Date.now()}`;
      const res = await fetch(url, { cache: 'no-store' });
      const text = await res.text();
      const json = JSON.parse(text);

      if (json.status === 'success' && Array.isArray(json.data?.customers)) {
        knownCustomers = json.data.customers;
        renderCustomerSuggestions(knownCustomers);
        return;
      }

      const finJson = await fetchFinanceInitData({ forceRefresh: true });
      if (finJson?.status === 'success' && Array.isArray(finJson.data?.customers)) {
        knownCustomers = finJson.data.customers;
        renderCustomerSuggestions(knownCustomers);
      }
    } catch (err) {
      console.warn('Không tải được danh sách khách hàng gợi ý:', err);
    } finally {
      if (customerInput) customerInput.placeholder = 'Nhập hoặc chọn khách hàng...';
    }
  }

  customerInput?.addEventListener('change', () => {
    if (!addressInput || addressInput.value.trim()) return;
    const val = customerInput.value.trim().toLowerCase();
    const matched = knownCustomers.find(
      (c) => typeof c === 'object' && String(c.name || '').trim().toLowerCase() === val
    );
    if (matched && matched.address) {
      addressInput.value = matched.address;
    }
  });

  projectStatusSelect?.addEventListener('change', syncStatusFields);

  openMapsBtn?.addEventListener('click', () => {
    const link = mapsInput?.value.trim() || '';
    if (link) {
      window.open(link, '_blank', 'noopener,noreferrer');
      return;
    }
    const addr = addressInput?.value.trim() || '';
    const searchUrl = addr
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`
      : 'https://www.google.com/maps';
    window.open(searchUrl, '_blank', 'noopener,noreferrer');
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const customerName = customerInput?.value.trim() || '';
    const projectName = projectNameInput?.value.trim() || '';
    const statusVal = (projectStatusSelect?.value || 'Đang tư vấn').trim();
    const handoverDate = statusVal === 'Đã bàn giao' ? (handoverDateInput?.value || getTodayISO()) : '';
    const cancelReason = statusVal === 'Đã hủy' ? (cancelReasonInput?.value.trim() || '') : '';

    if (!customerName || !projectName) {
      showStatus('error', 'Vui lòng nhập đầy đủ Tên khách hàng và Tên công trình.');
      return;
    }
    if (statusVal === 'Đã hủy' && !cancelReason) {
      showStatus('error', 'Vui lòng nhập Lý do hủy công trình.');
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang lưu...';
    }
    if (statusMsg) statusMsg.className = 'status-msg';

    const payload = {
      action: 'insertProject',
      customer_name: customerName,
      project_name: projectName,
      status: statusVal,
      handover_date: handoverDate,
      cancel_reason: cancelReason,
      address: addressInput?.value.trim() || '',
      maps_link: mapsInput?.value.trim() || '',
      quote_link: quoteInput?.value.trim() || '',
      total_value: parseVND(totalInput?.value),
      created_by: getCurrentUserName()
    };

    try {
      const json = await postJson(payload);
      if (json.status !== 'success') {
        throw new Error(json.message || 'Lưu công trình thất bại.');
      }

      try { sessionStorage.removeItem(FINANCE_INIT_CACHE_KEY); } catch {}
      showStatus('success', json.message || 'Đã lưu công trình thành công! Đang chuyển về danh sách...');
      setTimeout(() => {
        window.location.href = getProjectGroup(statusVal) === 'consulting'
          ? 'projects.html#consulting'
          : 'projects.html';
      }, 700);
    } catch (err) {
      console.error('insertProject error:', err);
      showStatus('error', `Lỗi lưu dữ liệu: ${err.message || err}`);
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Lưu công trình';
      }
    }
  });

  if (handoverDateInput) handoverDateInput.value = getTodayISO();
  syncStatusFields();
  loadCustomerSuggestions();
}

// ─── 9. Trang Danh sách & Chỉnh sửa đơn hàng (orders.html) ────────────────

function initOrdersPage() {
  let ordersData = [];
  let projectsList = [];
  let suppliersList = [];
  let activeFilterMode = 'all'; // 'all' | 'supplier' | 'project' | 'date'
  let activeOrderTab = 'delivered';
  let isSubmitting = false;
  let editingOrder = null;
  const selectedWaitingOrderIds = new Set();

  const el = {
    alert: getEl('pageAlert'),
    tabs: document.querySelectorAll('#orderFilterTabs .filter-chip'),
    orderTabs: document.querySelectorAll('[data-order-tab]'),
    deliveredPanel: getEl('deliveredOrdersPanel'),
    pendingPanel: getEl('pendingOrdersPanel'),
    pendingGroupBy: getEl('pendingOrderGroupBy'),
    pendingBulkActions: getEl('pendingBulkActions'),
    deleteSelectedWaitingOrdersBtn: getEl('deleteSelectedWaitingOrdersBtn'),
    deliveredFilters: getEl('deliveredOrderFilters'),
    filterSupplier: getEl('filterSupplier'),
    filterProject: getEl('filterProject'),
    filterDateRange: getEl('filterDateRange'),
    filterMonth: getEl('filterMonth'),
    countText: getEl('orderCountText'),
    refreshBtn: getEl('refreshOrdersBtn'),
    tableWrap: getEl('orderTableWrap'),
    tbody: getEl('orderTableBody'),
    deliveredEmpty: getEl('deliveredOrderEmpty'),
    pendingTableWrap: getEl('pendingOrderTableWrap'),
    pendingThead: getEl('pendingOrderTableHead'),
    pendingTbody: getEl('pendingOrderTableBody'),
    pendingEmpty: getEl('pendingOrderEmpty'),
    modal: getEl('editOrderModal'),
    closeModalBtn: getEl('closeEditOrderModalBtn'),
    cancelModalBtn: getEl('cancelEditOrderBtn'),
    editForm: getEl('editOrderForm'),
    editOrderId: getEl('editOrderId'),
    editOrderSupplier: getEl('editOrderSupplier'),
    editOrderSupplierSuggestions: getEl('editOrderSupplierSuggestions'),
    editOrderContent: getEl('editOrderContent'),
    editOrderValue: getEl('editOrderValue'),
    editOrderProject: getEl('editOrderProject'),
    editOrderDate: getEl('editOrderDate'),
    editDeliveryDate: getEl('editDeliveryDate'),
    editInvoiceLink: getEl('editInvoiceLink'),
    previewInvoiceLinkBtn: getEl('previewInvoiceLinkBtn'),
    saveEditBtn: getEl('saveEditOrderBtn')
  };

  attachCurrencyInput(el.editOrderValue, { allowZero: true });

  function showAlert(type, message) {
    if (!el.alert) return;
    el.alert.className = `alert-box ${type}`;
    el.alert.textContent = message;
  }

  function hideAlert() {
    if (!el.alert) return;
    el.alert.className = 'alert-box';
    el.alert.textContent = '';
  }

  function normalizeDateISO(raw) {
    if (!raw) return '';
    const str = String(raw).trim();
    const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];
    const vnMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (vnMatch) {
      return `${vnMatch[3]}-${vnMatch[2].padStart(2, '0')}-${vnMatch[1].padStart(2, '0')}`;
    }
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    return '';
  }

  function extractOrderMonthYear(item) {
    if (item.month_year) {
      const my = formatMonthYearDisplay(item.month_year);
      if (/^\d{2}\/\d{4}$/.test(my)) return my;
    }
    const iso = normalizeDateISO(item.order_date);
    if (iso) {
      const [y, m] = iso.split('-');
      return `${m}/${y}`;
    }
    return '';
  }

  function populateMonthFilterOptions() {
    if (!el.filterMonth) return;
    const prev = el.filterMonth.value;
    const monthSet = new Set();

    const now = new Date();
    for (let i = 0; i < 6; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthSet.add(`${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`);
    }
    ordersData.forEach((o) => {
      const my = extractOrderMonthYear(o);
      if (my) monthSet.add(my);
    });

    const sortedMonths = Array.from(monthSet).sort((a, b) => {
      const [ma, ya] = a.split('/').map(Number);
      const [mb, yb] = b.split('/').map(Number);
      return yb !== ya ? yb - ya : mb - ma;
    });

    el.filterMonth.innerHTML =
      '<option value="">-- Chọn tháng --</option>' +
      sortedMonths.map((m) => `<option value="${escapeHtml(m)}">Tháng ${escapeHtml(m)}</option>`).join('');

    if (prev && sortedMonths.includes(prev)) {
      el.filterMonth.value = prev;
    }
  }

  function populateFilterDropdowns() {
    const supplierSet = new Set(suppliersList.filter(Boolean));
    const projectSet = new Set(projectsList.filter(Boolean));

    ordersData.forEach((o) => {
      if (o.supplier) supplierSet.add(o.supplier);
      if (o.project_name) projectSet.add(o.project_name);
    });

    const prevSupplier = el.filterSupplier?.value || '';
    const prevProject = el.filterProject?.value || '';

    if (el.filterSupplier) {
      const sortedSuppliers = Array.from(supplierSet).sort((a, b) => a.localeCompare(b, 'vi'));
      el.filterSupplier.innerHTML =
        '<option value="">-- Tất cả nhà cung cấp --</option>' +
        sortedSuppliers.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
      el.filterSupplier.value = sortedSuppliers.includes(prevSupplier) ? prevSupplier : '';
    }

    if (el.filterProject) {
      const sortedProjects = Array.from(projectSet).sort((a, b) => a.localeCompare(b, 'vi'));
      el.filterProject.innerHTML =
        '<option value="">-- Tất cả công trình --</option>' +
        sortedProjects.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('');
      el.filterProject.value = sortedProjects.includes(prevProject) ? prevProject : '';
    }

    if (el.editOrderSupplierSuggestions) {
      const currentSupplier = el.editOrderSupplier?.value.trim();
      if (currentSupplier) supplierSet.add(currentSupplier);
      const sortedSuppliers = Array.from(supplierSet).sort((a, b) => a.localeCompare(b, 'vi'));
      el.editOrderSupplierSuggestions.innerHTML = sortedSuppliers.map((supplier) =>
        `<option value="${escapeHtml(supplier)}"></option>`
      ).join('');
    }

    if (el.editOrderProject) {
      const sortedProjects = Array.from(projectSet).sort((a, b) => a.localeCompare(b, 'vi'));
      el.editOrderProject.innerHTML =
        '<option value="">-- Chọn công trình --</option>' +
        sortedProjects.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('');
    }
  }

  function syncDateRangeUI() {
    const rangeVal = el.filterDateRange?.value || 'all';
    el.filterMonth?.classList.toggle('hidden', rangeVal !== 'month');
  }

  function matchOrderDateFilter(item) {
    const rangeVal = el.filterDateRange?.value || 'all';
    if (rangeVal === 'all') return true;

    if (rangeVal === 'month') {
      const selectedMonth = (el.filterMonth?.value || '').trim();
      if (!selectedMonth) return true;
      return extractOrderMonthYear(item) === selectedMonth;
    }

    const iso = normalizeDateISO(item.order_date);
    if (!iso) return false;
    const [y, m, d] = iso.split('-').map(Number);
    const orderDateObj = new Date(y, m - 1, d);

    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const daysDiff = Math.floor((todayMidnight - orderDateObj) / (1000 * 60 * 60 * 24));

    if (rangeVal === '7d') return daysDiff >= 0 && daysDiff <= 7;
    if (rangeVal === '30d') return daysDiff >= 0 && daysDiff <= 30;
    return true;
  }

  function renderOrders() {
    const selectedSupplier = (el.filterSupplier?.value || '').trim();
    const selectedProject = (el.filterProject?.value || '').trim();

    // Đã giao: có ngày nhận. Chờ giao: mới có ngày đặt. Chờ đặt hàng: chưa có cả hai ngày.
    const showingWaiting = activeOrderTab === 'waiting';
    const deliveredOrders = ordersData.filter((item) => Boolean(normalizeDateISO(item.delivery_date)));
    const pendingOrders = ordersData.filter((item) =>
      !normalizeDateISO(item.delivery_date) &&
      Boolean(normalizeDateISO(item.order_date)) !== showingWaiting
    );
    const filteredDelivered = deliveredOrders.filter((item) => {
      if (activeFilterMode === 'supplier' && selectedSupplier) {
        if (item.supplier !== selectedSupplier) return false;
      } else if (selectedSupplier && item.supplier !== selectedSupplier) {
        return false;
      }

      if (activeFilterMode === 'project' && selectedProject) {
        if (item.project_name !== selectedProject) return false;
      } else if (selectedProject && item.project_name !== selectedProject) {
        return false;
      }

      return matchOrderDateFilter(item);
    });

    const showingPending = activeOrderTab !== 'delivered';
    const visibleOrders = showingPending ? pendingOrders : filteredDelivered;
    if (el.countText) {
      el.countText.textContent = showingPending
        ? `Hiển thị ${visibleOrders.length} đơn hàng ${showingWaiting ? 'chờ đặt hàng' : 'chờ giao'}`
        : `Hiển thị ${visibleOrders.length} đơn hàng đã giao`;
    }

    el.deliveredFilters?.classList.toggle('hidden', showingPending);
    el.deliveredPanel?.toggleAttribute('hidden', showingPending);
    el.pendingPanel?.toggleAttribute('hidden', !showingPending);

    const deliveredHasOrders = filteredDelivered.length > 0;
    el.tableWrap?.classList.toggle('hidden', showingPending || !deliveredHasOrders);
    el.deliveredEmpty?.classList.toggle('hidden', showingPending || deliveredHasOrders);
    if (el.tbody) {
      el.tbody.innerHTML = filteredDelivered
      .map((item) => {
        const deliveryDisplay = item.delivery_date
          ? formatShortDateVN(normalizeDateISO(item.delivery_date) || item.delivery_date)
          : '--';

        return `
          <tr>
            <td class="col-supplier">${escapeHtml(item.supplier || '--')}</td>
            <td class="col-content">${escapeHtml(item.order_content || '')}</td>
            <td class="col-value">${formatVND(item.total_amount)}</td>
            <td class="col-date">${escapeHtml(deliveryDisplay)}</td>
            <td class="col-actions">
              <div class="row-actions">
                <button
                  type="button"
                  class="icon-btn edit"
                  data-id="${escapeHtml(item.id)}"
                  title="Chỉnh sửa đơn hàng"
                  aria-label="Chỉnh sửa đơn hàng"
                  ${isSubmitting ? 'disabled' : ''}
                >✎</button>
                <button
                  type="button"
                  class="icon-btn delete"
                  data-id="${escapeHtml(item.id)}"
                  title="Xóa đơn hàng"
                  aria-label="Xóa đơn hàng"
                  ${isSubmitting ? 'disabled' : ''}
                >🗑</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
      bindOrderRowActions(el.tbody);
    }

    const pendingHasOrders = pendingOrders.length > 0;
    const waitingOrderIds = new Set(pendingOrders.map((item) => String(item.id)));
    selectedWaitingOrderIds.forEach((id) => {
      if (!waitingOrderIds.has(id)) selectedWaitingOrderIds.delete(id);
    });
    el.pendingTableWrap?.classList.toggle('hidden', !showingPending || !pendingHasOrders);
    el.pendingEmpty?.classList.toggle('hidden', !showingPending || pendingHasOrders);
    el.pendingBulkActions?.classList.toggle('hidden', !showingWaiting || selectedWaitingOrderIds.size === 0);
    if (el.deleteSelectedWaitingOrdersBtn) {
      el.deleteSelectedWaitingOrdersBtn.disabled = isSubmitting || selectedWaitingOrderIds.size === 0;
      el.deleteSelectedWaitingOrdersBtn.textContent = `Xóa ${selectedWaitingOrderIds.size} đơn đã chọn`;
    }
    if (!el.pendingTbody) return;

    const pendingColumns = showingWaiting
      ? ['', 'Nhà cung cấp', 'Nội dung đơn hàng', 'Công trình', 'Thao tác']
      : ['Nhà cung cấp', 'Nội dung đơn hàng', 'Công trình', 'Link hóa đơn', 'Ngày đặt hàng', 'Thao tác'];
    if (el.pendingThead) {
      el.pendingThead.innerHTML = pendingColumns.map((name, index) =>
        showingWaiting && index === 0
          ? `<th><input type="checkbox" data-select-all-waiting aria-label="Chọn tất cả đơn chờ đặt hàng"
              ${pendingOrders.length > 0 && pendingOrders.every((item) => selectedWaitingOrderIds.has(String(item.id))) ? 'checked' : ''}
              ${isSubmitting ? 'disabled' : ''} /></th>`
          : `<th>${name}</th>`
      ).join('');
    }

    const groupField = el.pendingGroupBy?.value === 'project_name' ? 'project_name' : 'supplier';
    const groupTitle = groupField === 'supplier' ? 'Nhà cung cấp' : 'Công trình';
    const groupedOrders = new Map();
    pendingOrders.forEach((item) => {
      const label = String(item[groupField] || '').trim() || 'Chưa xác định';
      const key = label.toLocaleLowerCase('vi');
      if (!groupedOrders.has(key)) groupedOrders.set(key, { label, items: [] });
      groupedOrders.get(key).items.push(item);
    });

    el.pendingTbody.innerHTML = [...groupedOrders.values()]
      .sort((a, b) => a.label.localeCompare(b.label, 'vi', { sensitivity: 'base' }))
      .map(({ label, items }) => `
        <tr class="order-group-row">
          <td colspan="${pendingColumns.length}">${groupTitle}: ${escapeHtml(label)} <span>(${items.length} đơn)</span></td>
        </tr>
        ${items.map((item) => {
          const invoiceUrl = getSafeInvoiceUrl(item.invoice_link);
          const invoiceLink = invoiceUrl
            ? `<a href="${escapeHtml(invoiceUrl)}" target="_blank" rel="noopener noreferrer">Mở hóa đơn ↗</a>`
            : '--';
          const orderDate = item.order_date
            ? formatShortDateVN(normalizeDateISO(item.order_date) || item.order_date)
            : '--';

          return `
            <tr>
              ${showingWaiting ? `<td><input type="checkbox" data-select-waiting="${escapeHtml(item.id)}"
                aria-label="Chọn đơn ${escapeHtml(item.order_content || item.id)}"
                ${selectedWaitingOrderIds.has(String(item.id)) ? 'checked' : ''} ${isSubmitting ? 'disabled' : ''} /></td>` : ''}
              <td class="col-supplier">${escapeHtml(item.supplier || '--')}</td>
              <td class="col-content">${escapeHtml(item.order_content || '--')}</td>
              <td>${escapeHtml(item.project_name || '--')}</td>
              ${showingWaiting ? '' : `<td>${invoiceLink}</td>
              <td class="col-date">${escapeHtml(orderDate)}</td>`}
              <td class="col-actions">
                <div class="row-actions">
                  <button type="button" class="icon-btn edit" data-id="${escapeHtml(item.id)}"
                    title="Chỉnh sửa đơn hàng" aria-label="Chỉnh sửa đơn hàng" ${isSubmitting ? 'disabled' : ''}>✎</button>
                  <button type="button" class="icon-btn delete" data-id="${escapeHtml(item.id)}"
                    title="Xóa đơn hàng" aria-label="Xóa đơn hàng" ${isSubmitting ? 'disabled' : ''}>🗑</button>
                </div>
              </td>
            </tr>
          `;
        }).join('')}
      `)
      .join('');
    bindOrderRowActions(el.pendingTbody);
  }

  async function deleteSelectedWaitingOrders() {
    if (isSubmitting || activeOrderTab !== 'waiting') return;
    const ids = [...selectedWaitingOrderIds];
    if (!ids.length) return;
    const names = ids.map((id) => {
      const item = ordersData.find((order) => String(order.id) === id);
      return item ? `${item.order_content || item.id} (${item.supplier || 'NCC'})` : id;
    });
    if (!window.confirm(`Bạn có chắc muốn xóa ${ids.length} đơn chờ đặt hàng?\n\n${names.join('\n')}`)) return;

    isSubmitting = true;
    renderOrders();
    hideAlert();
    try {
      const result = await postJson({ action: 'deleteWaitingOrders', ids });
      const deleted = result.data?.deleted || [];
      const failed = result.data?.failed || [];
      if (deleted.length) {
        selectedWaitingOrderIds.clear();
      }
      await loadOrdersAndInit();
      if (result.status !== 'success') {
        const details = failed.map((item) => `${item.id}: ${item.message}`).join(' ');
        showAlert('error', `${result.message || 'Không thể xóa các đơn đã chọn.'}${details ? ` ${details}` : ''}`);
      } else {
        showAlert('success', result.message || `Đã xóa ${deleted.length} đơn hàng.`);
      }
    } catch (error) {
      showAlert('error', `Lỗi xóa đơn hàng đã chọn: ${error.message || error}`);
    } finally {
      isSubmitting = false;
      renderOrders();
    }
  }

  function getSafeInvoiceUrl(rawUrl) {
    try {
      const url = new URL(String(rawUrl || '').trim());
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
    } catch {
      return '';
    }
  }

  function bindOrderRowActions(tbody) {
    tbody.querySelectorAll('.icon-btn.edit').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openEditOrderModal(btn.dataset.id);
      });
    });

    tbody.querySelectorAll('.icon-btn.delete').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        handleDeleteOrder(btn.dataset.id);
      });
    });
  }

  function syncPreviewInvoiceBtn() {
    if (!el.previewInvoiceLinkBtn || !el.editInvoiceLink) return;
    const url = el.editInvoiceLink.value.trim();
    if (url) {
      el.previewInvoiceLinkBtn.href = url;
      el.previewInvoiceLinkBtn.style.opacity = '1';
      el.previewInvoiceLinkBtn.style.pointerEvents = 'auto';
    } else {
      el.previewInvoiceLinkBtn.href = '#';
      el.previewInvoiceLinkBtn.style.opacity = '0.45';
      el.previewInvoiceLinkBtn.style.pointerEvents = 'none';
    }
  }

  function openEditOrderModal(orderId) {
    const item = ordersData.find((o) => String(o.id) === String(orderId));
    if (!item || !el.modal) return;
    editingOrder = item;

    populateFilterDropdowns();
    if (el.editOrderProject && item.project_name) {
      const exists = Array.from(el.editOrderProject.options).some(
        (opt) => opt.value === item.project_name
      );
      if (!exists) {
        const opt = document.createElement('option');
        opt.value = item.project_name;
        opt.textContent = item.project_name;
        el.editOrderProject.appendChild(opt);
      }
      el.editOrderProject.value = item.project_name;
    } else if (el.editOrderProject) {
      el.editOrderProject.value = '';
    }

    el.editOrderSupplier.value = item.supplier || '';
    el.editOrderContent.value = item.order_content || '';
    el.editOrderId.value = item.id || '';
    const amt = Number(item.total_amount) || 0;
    el.editOrderValue.value = amt > 0 ? amt.toLocaleString('vi-VN') : '0';
    // Đơn chờ đặt hàng để trống ngày đặt, chỉ điền khi đã đặt thật.
    el.editOrderDate.value = normalizeDateISO(item.order_date) || '';
    el.editDeliveryDate.value = normalizeDateISO(item.delivery_date) || '';
    el.editInvoiceLink.value = item.invoice_link || '';
    syncPreviewInvoiceBtn();

    el.modal.classList.remove('hidden');
  }

  function closeEditOrderModal() {
    editingOrder = null;
    el.modal?.classList.add('hidden');
  }

  function normalizeOrderRows(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .map((row, idx) => {
        if (!row || typeof row !== 'object') return null;
        return {
          id: String(row.id || row.order_id || `ORD_${idx + 1}`).trim(),
          order_date: normalizeDateISO(row.NgayDat ?? row.order_date ?? ''),
          delivery_date: normalizeDateISO(row.NgayNhan ?? row.delivery_date ?? ''),
          month_year: String(row.ThangDat ?? row.month_year ?? '').trim(),
          supplier: String(row.NhaCungCap ?? row.supplier ?? '').trim(),
          order_content: String(row.NoiDung ?? row.order_content ?? '').trim(),
          total_amount: Number(row.GiaTri ?? row.total_amount ?? 0) || 0,
          project_name: String(row.CongTrinh ?? row.project_name ?? '').trim(),
          category: String(row.PhanLoai ?? row.category ?? '').trim(),
          invoice_link: String(row.LinkHoaDoan ?? row.LinkHoaDon ?? row.invoice_link ?? '').trim(),
          created_by: String(row.NguoiNhap ?? row.created_by ?? '').trim(),
          created_at: String(row.NgayNhap ?? row.created_at ?? '').trim()
        };
      })
      .filter((o) => o && (o.supplier || o.order_content || o.total_amount > 0));
  }

  async function loadOrdersAndInit() {
    hideAlert();
    if (el.countText) el.countText.textContent = 'Đang tải danh sách đơn hàng...';

    try {
      const [ordersRes, initJson] = await Promise.all([
        fetch(`${API_URL}?action=getOrdersData&_ts=${Date.now()}`, { cache: 'no-store' }),
        fetchFinanceInitData().catch(() => null)
      ]);

      const ordersJson = await ordersRes.json();
      if (ordersJson.status !== 'success') {
        throw new Error(ordersJson.message || 'Không thể tải danh sách đơn hàng.');
      }

      const rawOrders = Array.isArray(ordersJson.data)
        ? ordersJson.data
        : Array.isArray(ordersJson.data?.orders)
          ? ordersJson.data.orders
          : [];
      ordersData = normalizeOrderRows(rawOrders);

      const rawProjects = initJson?.data?.projects || ordersJson.data?.projects || [];
      projectsList = rawProjects
        .map((p) => (typeof p === 'string' ? p.trim() : String(p.project_name || p.name || '').trim()))
        .filter(Boolean);

      const rawSuppliers = ordersJson.data?.suppliers || initJson?.data?.recipients || [];
      suppliersList = rawSuppliers
        .map((s) => (typeof s === 'string' ? s.trim() : String(s.name || s.supplier || '').trim()))
        .filter(Boolean);

      populateFilterDropdowns();
      populateMonthFilterOptions();
      syncDateRangeUI();
      renderOrders();
    } catch (err) {
      console.error('loadOrdersAndInit error:', err);
      if (el.countText) el.countText.textContent = 'Hiển thị 0 đơn hàng';
      if (el.tbody) el.tbody.innerHTML = '';
      if (el.pendingTbody) el.pendingTbody.innerHTML = '';
      el.tableWrap?.classList.add('hidden');
      el.pendingTableWrap?.classList.add('hidden');
      el.deliveredEmpty?.classList.add('hidden');
      el.pendingEmpty?.classList.add('hidden');
      showAlert('error', `Lỗi tải đơn hàng: ${err.message || err}`);
    }
  }

  async function handleDeleteOrder(orderId) {
    if (isSubmitting) return;
    const item = ordersData.find((o) => String(o.id) === String(orderId));
    if (!item) return;

    const ok = window.confirm(
      `Bạn có chắc muốn xóa đơn hàng "${item.order_content || item.id}" của "${item.supplier || 'NCC'}" không?`
    );
    if (!ok) return;

    isSubmitting = true;
    renderOrders();
    hideAlert();

    try {
      const result = await postJson({
        action: 'deleteOrder',
        id: item.id
      });
      if (result.status !== 'success') {
        throw new Error(result.message || 'Xóa đơn hàng thất bại.');
      }
      showAlert('success', result.message || 'Đã xóa đơn hàng thành công!');
      await loadOrdersAndInit();
    } catch (err) {
      showAlert('error', `Lỗi xóa đơn hàng: ${err.message || err}`);
    } finally {
      isSubmitting = false;
      renderOrders();
    }
  }

  el.editInvoiceLink?.addEventListener('input', syncPreviewInvoiceBtn);
  el.closeModalBtn?.addEventListener('click', closeEditOrderModal);
  el.cancelModalBtn?.addEventListener('click', closeEditOrderModal);
  el.modal?.addEventListener('click', (e) => {
    if (e.target === el.modal && !isSubmitting) closeEditOrderModal();
  });

  el.editForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting || !editingOrder) return;

    const supplier = el.editOrderSupplier.value.trim();
    const orderContent = el.editOrderContent.value.trim();
    const amount = parseVND(el.editOrderValue.value);
    const orderDate = el.editOrderDate.value;
    const deliveryDate = el.editDeliveryDate.value;
    const projectName = el.editOrderProject.value.trim();
    const invoiceLink = el.editInvoiceLink.value.trim();

    if (!supplier || !orderContent) {
      window.alert('Vui lòng nhập nhà cung cấp và nội dung đơn hàng.');
      return;
    }
    if (deliveryDate && !orderDate) {
      window.alert('Đơn đã có ngày nhận thì cần điền cả ngày đặt.');
      return;
    }

    isSubmitting = true;
    renderOrders();
    if (el.saveEditBtn) {
      el.saveEditBtn.disabled = true;
      el.saveEditBtn.textContent = 'Đang lưu...';
    }
    hideAlert();

    const [y, m] = orderDate.split('-');
    const monthYear = y && m ? `${m}/${y}` : '';

    try {
      const result = await postJson({
        action: 'updateOrder',
        id: el.editOrderId.value.trim(),
        NhaCungCap: supplier,
        supplier,
        NoiDung: orderContent,
        order_content: orderContent,
        GiaTri: amount,
        total_amount: amount,
        CongTrinh: projectName,
        project_name: projectName,
        NgayDat: orderDate,
        order_date: orderDate,
        ThangDat: monthYear,
        month_year: monthYear,
        NgayNhan: deliveryDate,
        delivery_date: deliveryDate,
        LinkHoaDoan: invoiceLink,
        invoice_link: invoiceLink
      });

      if (result.status !== 'success') {
        throw new Error(result.message || 'Cập nhật đơn hàng thất bại.');
      }

      closeEditOrderModal();
      await loadOrdersAndInit();
      showAlert('success', result.message || 'Đã cập nhật đơn hàng thành công!');
    } catch (err) {
      closeEditOrderModal();
      showAlert('error', `Lỗi cập nhật đơn hàng: ${err.message || err}`);
    } finally {
      isSubmitting = false;
      if (el.saveEditBtn) {
        el.saveEditBtn.disabled = false;
        el.saveEditBtn.textContent = 'Lưu thay đổi';
      }
      renderOrders();
    }
  });

  el.tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      el.tabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      activeFilterMode = tab.dataset.mode || 'all';

      if (activeFilterMode === 'all') {
        if (el.filterSupplier) el.filterSupplier.value = '';
        if (el.filterProject) el.filterProject.value = '';
        if (el.filterDateRange) el.filterDateRange.value = 'all';
        if (el.filterMonth) el.filterMonth.value = '';
        syncDateRangeUI();
        renderOrders();
      } else if (activeFilterMode === 'supplier') {
        el.filterSupplier?.focus();
      } else if (activeFilterMode === 'project') {
        el.filterProject?.focus();
      } else if (activeFilterMode === 'date') {
        el.filterDateRange?.focus();
      }
    });
  });

  el.orderTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      activeOrderTab = tab.dataset.orderTab || 'delivered';
      if (activeOrderTab !== 'waiting') selectedWaitingOrderIds.clear();
      el.orderTabs.forEach((orderTab) => {
        const isActive = orderTab === tab;
        orderTab.classList.toggle('active', isActive);
        orderTab.setAttribute('aria-selected', String(isActive));
      });
      renderOrders();
    });
  });
  el.pendingThead?.addEventListener('change', (event) => {
    if (!event.target.matches('[data-select-all-waiting]')) return;
    const pending = ordersData.filter((item) =>
      !normalizeDateISO(item.delivery_date) && !normalizeDateISO(item.order_date)
    );
    pending.forEach((item) => {
      const id = String(item.id);
      if (event.target.checked) selectedWaitingOrderIds.add(id);
      else selectedWaitingOrderIds.delete(id);
    });
    renderOrders();
  });
  el.pendingTbody?.addEventListener('change', (event) => {
    const id = event.target.dataset.selectWaiting;
    if (id === undefined) return;
    if (event.target.checked) selectedWaitingOrderIds.add(String(id));
    else selectedWaitingOrderIds.delete(String(id));
    renderOrders();
  });
  el.deleteSelectedWaitingOrdersBtn?.addEventListener('click', deleteSelectedWaitingOrders);
  el.pendingGroupBy?.addEventListener('change', renderOrders);

  el.filterSupplier?.addEventListener('change', renderOrders);
  el.filterProject?.addEventListener('change', renderOrders);
  el.filterDateRange?.addEventListener('change', () => {
    syncDateRangeUI();
    renderOrders();
  });
  el.filterMonth?.addEventListener('change', renderOrders);
  el.refreshBtn?.addEventListener('click', loadOrdersAndInit);

  loadOrdersAndInit();
}

// ─── 10. Trang Tạo đơn hàng (order-add.html) ────────────────────────────────

function initOrderAddPage() {
  const form = getEl('createOrderForm');
  const statusBox = getEl('orderAddStatus');
  const supplierInput = getEl('orderSupplier');
  const supplierSuggestList = getEl('supplierSuggestList');
  const contentInput = getEl('orderContent');
  const totalValueInput = getEl('orderTotalValue');
  const projectSelect = getEl('orderProject');
  const categorySelect = getEl('orderCategory');
  const orderDateInput = getEl('orderDate');
  const deliveryDateInput = getEl('deliveryDate');
  const invoiceInput = getEl('invoiceImageInput');
  const previewWrap = getEl('invoicePreviewWrap');
  const previewImg = getEl('invoicePreviewImg');
  const removeImgBtn = getEl('removeInvoiceImgBtn');
  const submitBtn = getEl('submitOrderBtn');

  let invoiceImagePayload = null;

  attachCurrencyInput(totalValueInput);

  function showStatus(type, message) {
    if (!statusBox) return;
    statusBox.className = `status-msg ${type}`;
    statusBox.textContent = message;
  }

  function hideStatus() {
    if (!statusBox) return;
    statusBox.className = 'status-msg';
    statusBox.textContent = '';
  }

  function compressInvoiceImage(file, maxWidth = 1400, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxWidth / img.width);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve({
            dataUrl,
            base64: dataUrl.split(',')[1],
            mimeType: 'image/jpeg',
            fileName: file.name.replace(/\.[^.]+$/, '') + '.jpg'
          });
        };
        img.onerror = reject;
        img.src = event.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function renderSupplierDatalist(recipients) {
    if (!supplierSuggestList) return;
    const names = new Set();
    (Array.isArray(recipients) ? recipients : []).forEach((r) => {
      const name = typeof r === 'string' ? r : r?.name;
      if (name && String(name).trim()) names.add(String(name).trim());
    });
    supplierSuggestList.innerHTML = Array.from(names)
      .map((n) => `<option value="${escapeHtml(n)}"></option>`)
      .join('');
  }

  function normalizeOrderCategories(rawCategories) {
    if (!Array.isArray(rawCategories)) return [];
    const seen = new Set();
    const result = [];

    rawCategories.forEach((item) => {
      if (typeof item === 'string') {
        const name = item.trim();
        if (!name) return;
        const key = name.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        result.push({ category_id: '', category_name: name, status: 'active' });
        return;
      }

      if (!item || typeof item !== 'object') return;
      const categoryId = String(item.category_id || item.id || '').trim();
      const categoryName = String(
        item.category_name || item.name || item['Tên phân loại'] || ''
      ).trim();
      const status = String(item.status || '').trim().toLowerCase();

      if (!categoryName) return;
      if (status && status !== 'active' && status !== 'hoạt động' && status !== 'enabled') {
        return;
      }

      const key = categoryName.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      result.push({
        category_id: categoryId,
        category_name: categoryName,
        status: item.status || 'active'
      });
    });

    return result;
  }

  async function loadInitOptions() {
    try {
      const json = await fetchFinanceInitData();
      const projects = json?.data?.projects || [];
      let categories = normalizeOrderCategories(json?.data?.order_categories);

      if (categories.length === 0) {
        try {
          const catRes = await fetch(`${API_URL}?action=getOrderCategories&_ts=${Date.now()}`, {
            cache: 'no-store'
          });
          const catJson = await catRes.json();
          if (catJson?.status === 'success') {
            categories = normalizeOrderCategories(catJson.data);
          }
        } catch {
          // Bỏ qua nếu endpoint riêng chưa được deploy
        }
      }

      const recipients = json?.data?.recipients || [];

      populateSelect(projectSelect, projects, {
        placeholder: '-- Chọn công trình --',
        getValue: (p) => (typeof p === 'string' ? p : p.project_name || p.name),
        getLabel: (p) => (typeof p === 'string' ? p : p.project_name || p.name)
      });

      populateSelect(categorySelect, categories, {
        placeholder: '-- Chọn phân loại --',
        getValue: (c) => c.category_name,
        getLabel: (c) => c.category_name
      });

      renderSupplierDatalist(recipients);
    } catch (err) {
      console.warn('Không tải được dữ liệu khởi tạo tạo đơn hàng:', err);
    }
  }

  invoiceInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressInvoiceImage(file);
      invoiceImagePayload = {
        base64: compressed.base64,
        mimeType: compressed.mimeType,
        fileName: compressed.fileName
      };
      if (previewImg) previewImg.src = compressed.dataUrl;
      previewWrap?.classList.add('show');
    } catch {
      showStatus('error', 'Không đọc được ảnh hóa đơn.');
    }
  });

  removeImgBtn?.addEventListener('click', () => {
    invoiceImagePayload = null;
    if (invoiceInput) invoiceInput.value = '';
    if (previewImg) previewImg.src = '';
    previewWrap?.classList.remove('show');
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideStatus();

    const supplier = supplierInput?.value.trim() || '';
    const orderContent = contentInput?.value.trim() || '';
    const totalAmount = parseVND(totalValueInput?.value);
    const projectName = projectSelect?.value.trim() || '';
    const category = categorySelect?.value.trim() || '';
    const orderDate = orderDateInput?.value || '';
    const deliveryDate = deliveryDateInput?.value || '';

    if (!supplier) {
      showStatus('error', 'Vui lòng nhập nhà cung cấp.');
      return;
    }
    if (!orderContent) {
      showStatus('error', 'Vui lòng nhập nội dung đơn hàng.');
      return;
    }
    if (totalAmount < 0) {
      showStatus('error', 'Tổng giá trị không được âm.');
      return;
    }
    if (!category) {
      showStatus('error', 'Vui lòng chọn phân loại đơn hàng.');
      return;
    }

    const [y, m] = orderDate.split('-');
    const monthYear = y && m ? `${m}/${y}` : '';

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = invoiceImagePayload
        ? 'Đang tải hóa đơn & lưu...'
        : 'Đang lưu đơn hàng...';
    }

    const payload = {
      action: 'insertOrder',
      NgayDat: orderDate,
      order_date: orderDate,
      NgayNhan: deliveryDate,
      delivery_date: deliveryDate,
      ThangDat: monthYear,
      month_year: monthYear,
      NhaCungCap: supplier,
      supplier,
      NoiDung: orderContent,
      order_content: orderContent,
      GiaTri: totalAmount > 0 ? totalAmount : '',
      total_amount: totalAmount > 0 ? totalAmount : '',
      CongTrinh: projectName,
      project_name: projectName,
      PhanLoai: category,
      category,
      NguoiNhap: getCurrentUserName(),
      created_by: getCurrentUserName(),
      invoice_image: invoiceImagePayload
    };

    try {
      const json = await postJson(payload);
      if (json.status !== 'success') {
        throw new Error(json.message || 'Lưu đơn hàng thất bại.');
      }

      try { sessionStorage.removeItem(FINANCE_INIT_CACHE_KEY); } catch {}
      showStatus('success', json.message || 'Đã tạo đơn hàng thành công! Đang chuyển về danh sách...');
      setTimeout(() => {
        window.location.href = 'orders.html';
      }, 700);
    } catch (err) {
      console.error('insertOrder error:', err);
      showStatus('error', `Lỗi lưu đơn hàng: ${err.message || err}`);
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Lưu đơn hàng';
      }
    }
  });

  const today = getTodayISO();
  if (orderDateInput) orderDateInput.value = today;
  loadInitOptions();
}

// ─── Trang Đơn hàng đang chờ nhận (pending-orders.html) ─────────────────────

function initPendingOrdersPage() {
  const el = {
    alert: getEl('pendingOrdersAlert'),
    loading: getEl('pendingOrdersLoading'),
    count: getEl('pendingOrdersCount'),
    tableWrap: getEl('pendingOrdersTableWrap'),
    tbody: getEl('pendingOrdersTableBody'),
    empty: getEl('pendingOrdersEmpty'),
    refreshBtn: getEl('refreshPendingOrdersBtn'),
    modal: getEl('pendingOrderEditModal'),
    editForm: getEl('pendingOrderEditForm'),
    closeEditBtn: getEl('closePendingOrderEditBtn'),
    cancelEditBtn: getEl('cancelPendingOrderEditBtn'),
    supplier: getEl('pendingEditSupplier'),
    category: getEl('pendingEditCategory'),
    content: getEl('pendingEditContent'),
    project: getEl('pendingEditProject'),
    amount: getEl('pendingEditAmount'),
    orderDate: getEl('pendingEditOrderDate'),
    deliveryDate: getEl('pendingEditDeliveryDate'),
    invoiceLink: getEl('pendingEditInvoiceLink'),
    saveBtn: getEl('savePendingOrderEditBtn')
  };
  let pendingOrders = [];
  let editingOrder = null;
  let isSubmitting = false;

  attachCurrencyInput(el.amount);

  function showAlert(type, message) {
    el.alert.className = `alert ${type}`;
    el.alert.textContent = message;
    el.alert.classList.remove('hidden');
  }

  function hideAlert() {
    el.alert.className = 'alert hidden';
    el.alert.textContent = '';
  }

  function normalizeDate(raw) {
    const value = String(raw || '').trim();
    const iso = value.match(/^(\d{4}-\d{2}-\d{2})/);
    if (iso) return iso[1];
    const vn = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (vn) return `${vn[3]}-${vn[2].padStart(2, '0')}-${vn[1].padStart(2, '0')}`;
    return '';
  }

  function normalizeOrders(rawOrders) {
    if (!Array.isArray(rawOrders)) return [];
    return rawOrders.map((row, index) => ({
      id: String(row.id || row.order_id || `ORD_${index + 1}`).trim(),
      supplier: String(row.NhaCungCap ?? row.supplier ?? '').trim(),
      content: String(row.NoiDung ?? row.order_content ?? '').trim(),
      project: String(row.CongTrinh ?? row.project_name ?? '').trim(),
      category: String(row.PhanLoai ?? row.category ?? '').trim(),
      amount: Number(row.GiaTri ?? row.total_amount ?? 0) || 0,
      orderDate: normalizeDate(row.NgayDat ?? row.order_date),
      deliveryDate: normalizeDate(row.NgayNhan ?? row.delivery_date),
      invoiceLink: String(row.LinkHoaDoan ?? row.LinkHoaDon ?? row.invoice_link ?? '').trim()
    })).filter((order) => order.orderDate && !order.deliveryDate);
  }

  function renderOrders() {
    el.count.textContent = `${pendingOrders.length} đơn hàng đang chờ nhận`;
    el.tbody.innerHTML = pendingOrders.map((order) => `
      <tr>
        <td class="supplier-cell">${escapeHtml(order.supplier || '--')}</td>
        <td class="content-cell">${escapeHtml(order.content || '--')}</td>
        <td class="project-cell">${escapeHtml(order.project || '--')}</td>
        <td class="actions-cell">
          <div class="row-actions">
            <button type="button" class="icon-btn edit" data-id="${escapeHtml(order.id)}"
              title="Chỉnh sửa đơn hàng" aria-label="Chỉnh sửa đơn hàng" ${isSubmitting ? 'disabled' : ''}>✎</button>
            <button type="button" class="icon-btn delete" data-id="${escapeHtml(order.id)}"
              title="Xóa đơn hàng" aria-label="Xóa đơn hàng" ${isSubmitting ? 'disabled' : ''}>🗑</button>
          </div>
        </td>
      </tr>
    `).join('');

    el.tableWrap.classList.toggle('hidden', pendingOrders.length === 0);
    el.empty.classList.toggle('hidden', pendingOrders.length !== 0);
    el.tbody.querySelectorAll('.icon-btn.edit').forEach((button) => {
      button.addEventListener('click', () => openEditModal(button.dataset.id));
    });
    el.tbody.querySelectorAll('.icon-btn.delete').forEach((button) => {
      button.addEventListener('click', () => deleteOrder(button.dataset.id));
    });
  }

  async function loadPendingOrders() {
    hideAlert();
    el.loading.classList.remove('hidden');
    el.tableWrap.classList.add('hidden');
    el.empty.classList.add('hidden');
    el.refreshBtn.disabled = true;
    let loaded = false;
    try {
      const response = await fetch(`${API_URL}?action=getOrdersData&_ts=${Date.now()}`, {
        cache: 'no-store'
      });
      const json = await response.json();
      if (json.status !== 'success') {
        throw new Error(json.message || 'Không thể tải danh sách đơn hàng.');
      }
      pendingOrders = normalizeOrders(Array.isArray(json.data) ? json.data : json.data?.orders || []);
      renderOrders();
      loaded = true;
    } catch (error) {
      pendingOrders = [];
      renderOrders();
      showAlert('error', `Lỗi tải đơn hàng: ${error.message || error}`);
    } finally {
      el.loading.classList.add('hidden');
      el.refreshBtn.disabled = false;
    }
    return loaded;
  }

  function openEditModal(orderId) {
    const order = pendingOrders.find((item) => item.id === orderId);
    if (!order) return;
    editingOrder = order;
    el.supplier.value = order.supplier;
    el.category.value = order.category;
    el.content.value = order.content;
    el.project.value = order.project;
    el.amount.value = order.amount > 0 ? order.amount.toLocaleString('vi-VN') : '';
    el.orderDate.value = order.orderDate || getTodayISO();
    el.deliveryDate.value = order.deliveryDate;
    el.invoiceLink.value = order.invoiceLink;
    el.modal.classList.remove('hidden');
  }

  function closeEditModal() {
    editingOrder = null;
    el.modal.classList.add('hidden');
    el.editForm.reset();
  }

  async function deleteOrder(orderId) {
    if (isSubmitting) return;
    const order = pendingOrders.find((item) => item.id === orderId);
    if (!order) return;
    const confirmed = window.confirm(
      `Bạn có chắc muốn xóa đơn "${order.content || order.id}" của "${order.supplier || 'NCC'}" không?`
    );
    if (!confirmed) return;

    isSubmitting = true;
    renderOrders();
    try {
      const result = await postJson({ action: 'deleteOrder', id: order.id });
      if (result.status !== 'success') {
        throw new Error(result.message || 'Xóa đơn hàng thất bại.');
      }
      if (await loadPendingOrders()) {
        showAlert('success', result.message || 'Đã xóa đơn hàng thành công.');
      }
    } catch (error) {
      showAlert('error', `Lỗi xóa đơn hàng: ${error.message || error}`);
    } finally {
      isSubmitting = false;
      renderOrders();
    }
  }

  el.editForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!editingOrder || isSubmitting) return;

    const amount = parseVND(el.amount.value);
    const orderDate = el.orderDate.value;
    if (!el.supplier.value.trim() || !el.content.value.trim() || amount <= 0 || !orderDate) {
      showAlert('error', 'Vui lòng nhập nhà cung cấp, nội dung, ngày đặt và giá trị lớn hơn 0.');
      return;
    }

    isSubmitting = true;
    el.saveBtn.disabled = true;
    el.saveBtn.textContent = 'Đang lưu...';
    try {
      const monthYear = `${orderDate.slice(5, 7)}/${orderDate.slice(0, 4)}`;
      const result = await postJson({
        action: 'updateOrder',
        id: editingOrder.id,
        supplier: el.supplier.value.trim(),
        order_content: el.content.value.trim(),
        category: el.category.value.trim(),
        project_name: el.project.value.trim(),
        total_amount: amount,
        order_date: orderDate,
        delivery_date: el.deliveryDate.value,
        month_year: monthYear,
        invoice_link: el.invoiceLink.value.trim()
      });
      if (result.status !== 'success') {
        throw new Error(result.message || 'Cập nhật đơn hàng thất bại.');
      }
      closeEditModal();
      if (await loadPendingOrders()) {
        showAlert('success', result.message || 'Đã cập nhật đơn hàng thành công.');
      }
    } catch (error) {
      showAlert('error', `Lỗi cập nhật đơn hàng: ${error.message || error}`);
    } finally {
      isSubmitting = false;
      el.saveBtn.disabled = false;
      el.saveBtn.textContent = 'Lưu thay đổi';
      renderOrders();
    }
  });

  el.closeEditBtn.addEventListener('click', closeEditModal);
  el.cancelEditBtn.addEventListener('click', closeEditModal);
  el.modal.addEventListener('click', (event) => {
    if (event.target === el.modal) closeEditModal();
  });
  el.refreshBtn.addEventListener('click', loadPendingOrders);

  loadPendingOrders();
}

// ─── Trang Tạo nhiều đơn hàng (order-batch-add.html) ─────────────────────────

function initOrderBatchAddPage() {
  const maxOrdersPerBatch = 50;
  const maxPayloadBytes = 8 * 1024 * 1024;
  const el = {
    form: getEl('createOrderBatchForm'),
    status: getEl('orderBatchStatus'),
    rows: getEl('batchOrderRows'),
    rowTemplate: getEl('batchOrderRowTemplate'),
    supplierSuggestions: getEl('batchSupplierSuggestList'),
    addRowBtn: getEl('addBatchOrderRowBtn'),
    refreshOptionsBtn: getEl('refreshBatchOptionsBtn'),
    count: getEl('batchOrderCount'),
    total: getEl('batchOrderTotal'),
    empty: getEl('batchOrderEmpty'),
    submitBtn: getEl('submitOrderBatchBtn')
  };
  const invoicePayloadByRow = new WeakMap();
  const pendingInvoiceReads = new Set();
  let projectOptions = [];
  let categoryOptions = [];
  let optionsLoaded = false;

  function showStatus(type, message) {
    if (!el.status) return;
    el.status.className = `status-msg ${type}`;
    el.status.textContent = message;
  }

  function hideStatus() {
    if (!el.status) return;
    el.status.className = 'status-msg';
    el.status.textContent = '';
  }

  function normalizeCategories(rawCategories) {
    if (!Array.isArray(rawCategories)) return [];
    const seen = new Set();
    return rawCategories.reduce((result, item) => {
      const name = typeof item === 'string'
        ? item.trim()
        : String(item?.category_name || item?.name || '').trim();
      const status = String(item?.status || '').trim().toLowerCase();
      if (!name || (status && !['active', 'hoạt động', 'enabled'].includes(status))) return result;
      const key = name.toLocaleLowerCase('vi');
      if (seen.has(key)) return result;
      seen.add(key);
      result.push({ category_name: name });
      return result;
    }, []);
  }

  function populateRowSelects(row) {
    const projectSelect = row.querySelector('.batch-project');
    const categorySelect = row.querySelector('.batch-category');
    const previousProject = projectSelect.value;
    const previousCategory = categorySelect.value;

    populateSelect(projectSelect, projectOptions, {
      placeholder: '-- Chọn công trình --',
      getValue: (project) => typeof project === 'string' ? project : project.project_name || project.name,
      getLabel: (project) => typeof project === 'string' ? project : project.project_name || project.name,
      selectedValue: previousProject
    });
    populateSelect(categorySelect, categoryOptions, {
      placeholder: '-- Chọn phân loại --',
      getValue: (category) => category.category_name,
      getLabel: (category) => category.category_name,
      selectedValue: previousCategory
    });
  }

  function updateBatchSummary() {
    const rows = Array.from(el.rows.querySelectorAll('tr'));
    const total = rows.reduce(
      (sum, row) => sum + parseVND(row.querySelector('.batch-amount')?.value),
      0
    );
    el.count.textContent = `${rows.length} đơn hàng`;
    el.total.textContent = formatVND(total);
    el.empty.classList.toggle('hidden', rows.length > 0);
    el.addRowBtn.disabled = !optionsLoaded || rows.length >= maxOrdersPerBatch;
  }

  function compressInvoiceImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được ảnh hóa đơn.'));
      reader.onload = (event) => {
        const image = new Image();
        image.onerror = () => reject(new Error('Ảnh hóa đơn không hợp lệ.'));
        image.onload = () => {
          const scale = Math.min(1, 1200 / image.width);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          const context = canvas.getContext('2d');
          if (!context) {
            reject(new Error('Trình duyệt không thể xử lý ảnh hóa đơn.'));
            return;
          }
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          resolve({
            base64: dataUrl.split(',')[1],
            mimeType: 'image/jpeg',
            fileName: file.name.replace(/\.[^.]+$/, '') + '.jpg'
          });
        };
        image.src = event.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function addOrderRow() {
    if (!optionsLoaded) {
      showStatus('error', 'Hãy tải danh sách công trình và phân loại trước khi nhập đơn.');
      return;
    }
    if (el.rows.querySelectorAll('tr').length >= maxOrdersPerBatch) {
      showStatus('error', `Mỗi lần chỉ có thể tạo tối đa ${maxOrdersPerBatch} đơn hàng.`);
      return;
    }

    const fragment = el.rowTemplate.content.cloneNode(true);
    const row = fragment.querySelector('tr');
    const orderDate = row.querySelector('.batch-order-date');
    const deliveryDate = row.querySelector('.batch-delivery-date');
    const invoiceInput = row.querySelector('.batch-invoice');
    const invoicePreview = row.querySelector('.invoice-preview');
    const invoiceName = row.querySelector('.invoice-name');
    const removeInvoiceBtn = row.querySelector('.remove-invoice-btn');
    const today = getTodayISO();
    let invoiceSelectionVersion = 0;

    populateRowSelects(row);
    orderDate.value = today;
    attachCurrencyInput(row.querySelector('.batch-amount'));

    row.querySelector('.batch-amount').addEventListener('input', updateBatchSummary);
    row.querySelector('.remove-row-btn').addEventListener('click', () => {
      invoiceSelectionVersion += 1;
      if (row.dataset.invoicePreviewUrl) URL.revokeObjectURL(row.dataset.invoicePreviewUrl);
      row.remove();
      updateBatchSummary();
    });
    invoiceInput.addEventListener('change', () => {
      const selectionVersion = ++invoiceSelectionVersion;
      const file = invoiceInput.files?.[0];
      if (row.dataset.invoicePreviewUrl) {
        URL.revokeObjectURL(row.dataset.invoicePreviewUrl);
        delete row.dataset.invoicePreviewUrl;
      }
      row.dataset.invoiceError = '';
      invoicePayloadByRow.delete(row);
      invoicePreview.classList.add('hidden');
      removeInvoiceBtn.classList.add('hidden');
      invoiceName.textContent = '';
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        row.dataset.invoiceError = 'true';
        showStatus('error', `Ảnh hóa đơn trong dòng ${Array.from(el.rows.children).indexOf(row) + 1} không đúng định dạng ảnh.`);
        invoiceInput.value = '';
        return;
      }

      const task = compressInvoiceImage(file)
        .then((payload) => {
          if (selectionVersion !== invoiceSelectionVersion) return;
          invoicePayloadByRow.set(row, payload);
          row.dataset.invoicePreviewUrl = URL.createObjectURL(file);
          invoicePreview.src = row.dataset.invoicePreviewUrl;
          invoicePreview.classList.remove('hidden');
          invoiceName.textContent = file.name;
          invoiceName.title = file.name;
          removeInvoiceBtn.classList.remove('hidden');
        })
        .catch((error) => {
          if (selectionVersion !== invoiceSelectionVersion) return;
          row.dataset.invoiceError = 'true';
          invoiceInput.value = '';
          showStatus('error', error.message || 'Không đọc được ảnh hóa đơn.');
        })
        .finally(() => pendingInvoiceReads.delete(task));
      pendingInvoiceReads.add(task);
    });
    removeInvoiceBtn.addEventListener('click', () => {
      invoiceSelectionVersion += 1;
      invoicePayloadByRow.delete(row);
      row.dataset.invoiceError = '';
      if (row.dataset.invoicePreviewUrl) {
        URL.revokeObjectURL(row.dataset.invoicePreviewUrl);
        delete row.dataset.invoicePreviewUrl;
      }
      invoiceInput.value = '';
      invoicePreview.removeAttribute('src');
      invoicePreview.classList.add('hidden');
      invoiceName.textContent = '';
      removeInvoiceBtn.classList.add('hidden');
    });

    el.rows.appendChild(fragment);
    updateBatchSummary();
    row.querySelector('.batch-supplier').focus();
  }

  async function loadBatchOptions({ forceRefresh = false } = {}) {
    el.refreshOptionsBtn.disabled = true;
    el.addRowBtn.disabled = true;
    showStatus('info', 'Đang tải danh sách nhà cung cấp, công trình và phân loại...');
    try {
      const json = await fetchFinanceInitData({ forceRefresh });
      if (json?.status !== 'success' || !json.data) {
        throw new Error(json?.message || 'Không tải được dữ liệu khởi tạo đơn hàng.');
      }

      projectOptions = Array.isArray(json.data.projects) ? json.data.projects : [];
      categoryOptions = normalizeCategories(json.data.order_categories);
      if (categoryOptions.length === 0) {
        const response = await fetch(`${API_URL}?action=getOrderCategories&_ts=${Date.now()}`, {
          cache: 'no-store'
        });
        const categoryJson = await response.json();
        if (categoryJson?.status === 'success') {
          categoryOptions = normalizeCategories(categoryJson.data);
        }
      }
      if (categoryOptions.length === 0) {
        throw new Error('Không tìm thấy phân loại đơn hàng để chọn.');
      }

      if (el.supplierSuggestions) {
        const recipients = Array.isArray(json.data.recipients) ? json.data.recipients : [];
        const names = new Set(recipients.map((item) =>
          String(typeof item === 'string' ? item : item?.name || '').trim()
        ).filter(Boolean));
        el.supplierSuggestions.innerHTML = Array.from(names)
          .map((name) => `<option value="${escapeHtml(name)}"></option>`)
          .join('');
      }
      el.rows.querySelectorAll('tr').forEach(populateRowSelects);
      optionsLoaded = true;
      hideStatus();
      if (el.rows.children.length === 0) addOrderRow();
      updateBatchSummary();
    } catch (error) {
      optionsLoaded = false;
      showStatus('error', `Không tải được danh sách đơn hàng: ${error.message || error}`);
    } finally {
      el.refreshOptionsBtn.disabled = false;
      updateBatchSummary();
    }
  }

  el.addRowBtn.addEventListener('click', addOrderRow);
  el.refreshOptionsBtn.addEventListener('click', () => {
    loadBatchOptions({ forceRefresh: true });
  });

  let isSubmitting = false;
  el.form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    isSubmitting = true;
    hideStatus();

    const controls = Array.from(el.form.querySelectorAll('input, select, button'));
    controls.forEach((control) => { control.disabled = true; });
    el.submitBtn.textContent = 'Đang chuẩn bị...';
    let saved = false;
    try {
      const rows = Array.from(el.rows.querySelectorAll('tr'));
      if (rows.length === 0) {
        throw new Error('Hãy thêm ít nhất một đơn hàng.');
      }
      if (rows.length > maxOrdersPerBatch) {
        throw new Error(`Mỗi lần chỉ có thể tạo tối đa ${maxOrdersPerBatch} đơn hàng.`);
      }

      await Promise.all(Array.from(pendingInvoiceReads));
      const invoiceErrorRow = rows.find((row) => row.dataset.invoiceError === 'true');
      if (invoiceErrorRow) {
        throw new Error('Vui lòng chọn lại hoặc xóa ảnh hóa đơn không đọc được.');
      }

      const orders = [];
      for (const [index, row] of rows.entries()) {
        const supplier = row.querySelector('.batch-supplier').value.trim();
        const content = row.querySelector('.batch-content').value.trim();
        const amount = parseVND(row.querySelector('.batch-amount').value);
        const category = row.querySelector('.batch-category').value.trim();
        const orderDate = row.querySelector('.batch-order-date').value;
        if (!supplier || !content || !category) {
          throw new Error(`Vui lòng nhập nhà cung cấp, nội dung và phân loại ở dòng ${index + 1}.`);
        }
        if (amount < 0) {
          throw new Error(`Giá trị ở dòng ${index + 1} không được âm.`);
        }
        orders.push({
          supplier,
          order_content: content,
          total_amount: amount > 0 ? amount : '',
          project_name: row.querySelector('.batch-project').value,
          category,
          order_date: orderDate,
          delivery_date: row.querySelector('.batch-delivery-date').value,
          invoice_image: invoicePayloadByRow.get(row) || null
        });
      }

      const payload = {
        action: 'insertOrdersBatch',
        orders,
        created_by: getCurrentUserName()
      };
      if (new Blob([JSON.stringify(payload)]).size > maxPayloadBytes) {
        throw new Error('Dữ liệu ảnh đính kèm vượt quá 8 MB. Hãy chia đơn hàng thành nhiều lần lưu.');
      }

      el.submitBtn.textContent = 'Đang lưu các đơn hàng...';
      const json = await postJson(payload);
      if (json.status !== 'success') {
        throw new Error(json.message || 'Không thể lưu các đơn hàng.');
      }
      saved = true;
      try { sessionStorage.removeItem(FINANCE_INIT_CACHE_KEY); } catch {}
      showStatus('success', json.message || `Đã tạo ${orders.length} đơn hàng thành công.`);
      setTimeout(() => {
        window.location.href = 'orders.html';
      }, 900);
    } catch (error) {
      console.error('insertOrdersBatch error:', error);
      showStatus('error', `Không thể lưu đơn hàng: ${error.message || error}`);
    } finally {
      isSubmitting = false;
      if (!saved) {
        controls.forEach((control) => { control.disabled = false; });
        el.submitBtn.textContent = 'Lưu tất cả đơn hàng';
        updateBatchSummary();
      }
    }
  });

  loadBatchOptions();
}

// ─── 11. Màn hình Công nợ (debts.html) ──────────────────────────────────────

function initDebtsOverviewPage() {
  let activeTab = 'accounts';
  let summaryData = {
    total_account_balance: 0,
    total_supplier_debt: 0,
    total_customer_debt: 0,
    total_planned_expense: 0,
    total_assets: 0,
    accounts: [],
    suppliers: [],
    customers: [],
    planned_expenses: []
  };

  const el = {
    alert: getEl('debtsAlert'),
    refreshBtn: getEl('refreshDebtsBtn'),
    totalAccountBalance: getEl('totalAccountBalance'),
    totalSupplier: getEl('totalSupplierDebt'),
    totalCustomer: getEl('totalCustomerDebt'),
    totalPlannedExpense: getEl('totalPlannedExpense'),
    totalAssets: getEl('totalAssets'),
    tabAccounts: getEl('tabAccountsBtn'),
    tabSuppliers: getEl('tabSuppliersBtn'),
    tabCustomers: getEl('tabCustomersBtn'),
    tabPlannedExpenses: getEl('tabPlannedExpensesBtn'),
    loading: getEl('debtsLoading'),
    empty: getEl('debtsEmpty'),
    tableWrap: getEl('debtsTableWrap'),
    thead: getEl('debtsTableHead'),
    tbody: getEl('debtsTableBody')
  };

  function showAlert(type, msg) {
    if (!el.alert) return;
    el.alert.className = `alert-box ${type}`;
    el.alert.textContent = msg;
  }

  function hideAlert() {
    if (!el.alert) return;
    el.alert.className = 'alert-box hidden';
    el.alert.textContent = '';
  }

  function renderSummaryTable() {
    if (el.totalAccountBalance) {
      el.totalAccountBalance.textContent = formatVND(summaryData.total_account_balance);
    }
    if (el.totalSupplier) {
      el.totalSupplier.textContent = formatVND(summaryData.total_supplier_debt);
    }
    if (el.totalCustomer) {
      el.totalCustomer.textContent = formatVND(summaryData.total_customer_debt);
    }
    if (el.totalPlannedExpense) {
      el.totalPlannedExpense.textContent = formatVND(summaryData.total_planned_expense);
    }
    if (el.totalAssets) {
      el.totalAssets.textContent = formatVND(summaryData.total_assets);
    }
  }

  function renderTableHeader() {
    if (!el.thead) return;
    if (activeTab === 'accounts') {
      el.thead.innerHTML = `
        <tr>
          <th>Tài khoản</th>
          <th class="num">Số dư hiện tại</th>
          <th class="col-arrow"></th>
        </tr>
      `;
    } else if (activeTab === 'suppliers') {
      el.thead.innerHTML = `
        <tr>
          <th>Tên nhà cung cấp</th>
          <th class="num">Tổng công nợ còn lại</th>
          <th class="col-arrow"></th>
        </tr>
      `;
    } else if (activeTab === 'planned-expenses') {
      el.thead.innerHTML = `
        <tr>
          <th>Tên công trình</th>
          <th class="num">Chi phí còn lại</th>
        </tr>
      `;
    } else {
      el.thead.innerHTML = `
        <tr>
          <th>Tên khách hàng</th>
          <th>Địa chỉ</th>
          <th class="num">Tổng công nợ</th>
          <th class="col-arrow"></th>
        </tr>
      `;
    }
  }

  function getSortedSuppliers(list) {
    return [...list].sort((a, b) => {
      const catA = String(a.category || '').trim();
      const catB = String(b.category || '').trim();
      // Đưa mục có thể loại lên trước, mục trống thể loại xuống cuối
      if (!catA && catB) return 1;
      if (catA && !catB) return -1;
      const byCat = catA.localeCompare(catB, 'vi', { sensitivity: 'base' });
      if (byCat !== 0) return byCat;
      return String(a.name || '').localeCompare(String(b.name || ''), 'vi', { sensitivity: 'base' });
    });
  }

  function renderActiveTable() {
    if (!el.tbody || !el.tableWrap || !el.empty) return;

    renderTableHeader();

    let items;
    if (activeTab === 'accounts') {
      items = summaryData.accounts || [];
    } else if (activeTab === 'suppliers') {
      items = getSortedSuppliers(
        (summaryData.suppliers || []).filter((item) => (Number(item.remaining) || 0) !== 0)
      );
    } else if (activeTab === 'customers') {
      items = (summaryData.customers || []).filter((item) => (Number(item.remaining) || 0) !== 0);
    } else {
      items = summaryData.planned_expenses || [];
    }

    if (items.length === 0) {
      el.tbody.innerHTML = '';
      el.tableWrap.classList.add('hidden');
      const emptyMessages = {
        accounts: 'Không có tài khoản nào.',
        suppliers: 'Không có nhà cung cấp nào còn công nợ khác 0.',
        customers: 'Không có khách hàng nào còn công nợ khác 0.',
        'planned-expenses': 'Không có công trình nào còn chi phí.'
      };
      el.empty.textContent = emptyMessages[activeTab];
      el.empty.classList.remove('hidden');
      return;
    }

    el.empty.classList.add('hidden');
    el.tableWrap.classList.remove('hidden');

    if (activeTab === 'accounts') {
      el.tbody.innerHTML = items
        .map((item) => {
          const accountName = String(item.account_name || '').trim();
          const balance = Number(item.balance) || 0;
          const targetUrl = `account-detail.html?account_name=${encodeURIComponent(accountName)}`;
          return `
            <tr class="debt-row" data-href="${escapeHtml(targetUrl)}">
              <td><div class="debt-name">${escapeHtml(accountName)}</div></td>
              <td class="num"><span class="debt-amount ${balance < 0 ? 'owe' : 'receivable'}">${formatVND(balance)}</span></td>
              <td class="col-arrow">→</td>
            </tr>
          `;
        })
        .join('');
    } else if (activeTab === 'suppliers') {
      el.tbody.innerHTML = items
        .map((item) => {
          const remaining = Number(item.remaining) || 0;
          const amountClass = remaining > 0 ? 'owe' : (remaining < 0 ? 'owe' : 'settled');
          const targetUrl = `debt-supplier.html?name=${encodeURIComponent(item.name)}&id=${encodeURIComponent(item.id || '')}`;

          return `
            <tr class="debt-row" data-href="${escapeHtml(targetUrl)}">
              <td>
                <div class="debt-name">${escapeHtml(item.name)}</div>
              </td>
              <td class="num">
                <span class="debt-amount ${amountClass}">${formatVND(remaining)}</span>
              </td>
              <td class="col-arrow">→</td>
            </tr>
          `;
        })
        .join('');
    } else if (activeTab === 'customers') {
      el.tbody.innerHTML = items
        .map((item) => {
          const remaining = Number(item.remaining) || 0;
          const amountClass = remaining > 0 ? 'receivable' : (remaining < 0 ? 'owe' : 'settled');
          const addressText = String(item.address || '').trim() || '--';
          const targetUrl = `debt-customer.html?name=${encodeURIComponent(item.name)}&id=${encodeURIComponent(item.id || '')}`;

          return `
            <tr class="debt-row" data-href="${escapeHtml(targetUrl)}">
              <td>
                <div class="debt-name">${escapeHtml(item.name)}</div>
              </td>
              <td>${escapeHtml(addressText)}</td>
              <td class="num">
                <span class="debt-amount ${amountClass}">${formatVND(remaining)}</span>
              </td>
              <td class="col-arrow">→</td>
            </tr>
          `;
        })
        .join('');
    } else {
      el.tbody.innerHTML = items
        .map((item) => {
          const remaining = Number(item.remaining) || 0;
          const projectName = String(item.project_name || '').trim();
          const status = String(item.status || '').trim();
          return `
            <tr>
              <td>
                <div class="debt-name">${escapeHtml(projectName)}</div>
                ${status ? `<div class="debt-sub">${escapeHtml(status)}</div>` : ''}
              </td>
              <td class="num"><span class="debt-amount owe">${formatVND(remaining)}</span></td>
            </tr>
          `;
        })
        .join('');
    }

    el.tbody.querySelectorAll('tr.debt-row[data-href]').forEach((row) => {
      row.addEventListener('click', () => {
        const href = row.getAttribute('data-href');
        if (href) window.location.href = href;
      });
    });
  }

  function setTab(tabName) {
    activeTab = ['accounts', 'customers', 'suppliers', 'planned-expenses'].includes(tabName)
      ? tabName
      : 'accounts';
    el.tabAccounts?.classList.toggle('active', activeTab === 'accounts');
    el.tabSuppliers?.classList.toggle('active', activeTab === 'suppliers');
    el.tabCustomers?.classList.toggle('active', activeTab === 'customers');
    el.tabPlannedExpenses?.classList.toggle('active', activeTab === 'planned-expenses');
    renderActiveTable();
  }

  async function loadDebtsSummary() {
    hideAlert();
    el.loading?.classList.remove('hidden');
    el.tableWrap?.classList.add('hidden');
    el.empty?.classList.add('hidden');

    try {
      const res = await fetch(`${API_URL}?action=getDebtsSummary&_ts=${Date.now()}`, {
        cache: 'no-store'
      });
      const json = await res.json();
      if (json.status !== 'success') {
        throw new Error(json.message || 'Không thể tải dữ liệu công nợ.');
      }

      summaryData = {
        total_account_balance: Number(json.data?.total_account_balance) || 0,
        total_supplier_debt: Number(json.data?.total_supplier_debt) || 0,
        total_customer_debt: Number(json.data?.total_customer_debt) || 0,
        total_planned_expense: Number(json.data?.total_planned_expense) || 0,
        total_assets: Number(json.data?.total_assets) || 0,
        accounts: Array.isArray(json.data?.accounts) ? json.data.accounts : [],
        suppliers: Array.isArray(json.data?.suppliers) ? json.data.suppliers : [],
        customers: Array.isArray(json.data?.customers) ? json.data.customers : [],
        planned_expenses: Array.isArray(json.data?.planned_expenses) ? json.data.planned_expenses : []
      };

      renderSummaryTable();
      renderActiveTable();
    } catch (err) {
      console.error('loadDebtsSummary error:', err);
      showAlert('error', `Lỗi tải công nợ: ${err.message || err}`);
    } finally {
      el.loading?.classList.add('hidden');
    }
  }

  el.tabAccounts?.addEventListener('click', () => setTab('accounts'));
  el.tabCustomers?.addEventListener('click', () => setTab('customers'));
  el.tabSuppliers?.addEventListener('click', () => setTab('suppliers'));
  el.tabPlannedExpenses?.addEventListener('click', () => setTab('planned-expenses'));
  el.refreshBtn?.addEventListener('click', loadDebtsSummary);

  loadDebtsSummary();
}

// ─── 12. Màn hình Chi tiết nợ Nhà cung cấp (debt-supplier.html) ─────────────

function initSupplierDebtDetailPage() {
  const params = new URLSearchParams(window.location.search);
  const supplierNameParam = (params.get('name') || params.get('supplier') || '').trim();
  const supplierIdParam = (params.get('id') || '').trim();

  let activeTab = 'orders'; // 'orders' | 'payments'
  let detailData = {
    supplier: null,
    orders: [],
    payments: []
  };

  const el = {
    title: getEl('supplierDetailTitle'),
    subInfo: getEl('supplierSubInfo'),
    alert: getEl('supplierDetailAlert'),
    totalOrders: getEl('supplierTotalOrders'),
    totalPaid: getEl('supplierTotalPaid'),
    remaining: getEl('supplierRemaining'),
    tabOrders: getEl('supTabOrdersBtn'),
    tabPayments: getEl('supTabPaymentsBtn'),
    loading: getEl('supplierDetailLoading'),
    empty: getEl('supplierDetailEmpty'),
    ordersWrap: getEl('supplierOrdersWrap'),
    ordersBody: getEl('supplierOrdersBody'),
    paymentsWrap: getEl('supplierPaymentsWrap'),
    paymentsBody: getEl('supplierPaymentsBody')
  };

  function showAlert(msg) {
    if (!el.alert) return;
    el.alert.className = 'alert-box error';
    el.alert.textContent = msg;
  }

  function renderMeta() {
    const sup = detailData.supplier || {};
    const displayName = sup.name || supplierNameParam || 'Nhà cung cấp';
    if (el.title) el.title.textContent = displayName;
    document.title = `Chi tiết nợ - ${displayName}`;

    const metaParts = [sup.category, sup.address].filter(Boolean);
    if (el.subInfo) {
      el.subInfo.textContent = metaParts.length > 0
        ? metaParts.join(' · ')
        : 'Chi tiết đơn hàng và lịch sử thanh toán';
    }

    if (el.totalOrders) el.totalOrders.textContent = formatVND(sup.total_orders || 0);
    if (el.totalPaid) el.totalPaid.textContent = formatVND(sup.total_paid || 0);
    if (el.remaining) el.remaining.textContent = formatVND(sup.remaining || 0);
  }

  function renderActiveTab() {
    el.ordersWrap?.classList.add('hidden');
    el.paymentsWrap?.classList.add('hidden');
    el.empty?.classList.add('hidden');

    if (activeTab === 'orders') {
      const list = detailData.orders || [];
      if (list.length === 0) {
        el.empty.textContent = 'Chưa có đơn hàng nào cho nhà cung cấp này.';
        el.empty?.classList.remove('hidden');
        return;
      }
      if (el.ordersBody) {
        el.ordersBody.innerHTML = list
          .map((o) => {
            const dateStr = o.order_date ? formatShortDateVN(o.order_date) : '--';
            const linkHtml = o.invoice_link
              ? `<a class="invoice-link" href="${escapeHtml(o.invoice_link)}" target="_blank" rel="noopener noreferrer">Xem hóa đơn</a>`
              : '<span style="color: var(--muted);">--</span>';
            return `
              <tr>
                <td>${escapeHtml(dateStr)}</td>
                <td>${escapeHtml(o.content || '--')}</td>
                <td class="num">${formatVND(o.total_amount || 0)}</td>
                <td>${linkHtml}</td>
              </tr>
            `;
          })
          .join('');
      }
      el.ordersWrap?.classList.remove('hidden');
    } else {
      const list = detailData.payments || [];
      if (list.length === 0) {
        el.empty.textContent = 'Chưa có lịch sử thanh toán cho nhà cung cấp này.';
        el.empty?.classList.remove('hidden');
        return;
      }
      if (el.paymentsBody) {
        el.paymentsBody.innerHTML = list
          .map((p) => {
            const dateStr = p.payment_date ? formatShortDateVN(p.payment_date) : '--';
            return `
              <tr>
                <td>${escapeHtml(dateStr)}</td>
                <td class="num">${formatVND(p.amount || 0)}</td>
                <td>${escapeHtml(p.account_name || '--')}</td>
              </tr>
            `;
          })
          .join('');
      }
      el.paymentsWrap?.classList.remove('hidden');
    }
  }

  function setTab(tabName) {
    activeTab = tabName === 'payments' ? 'payments' : 'orders';
    el.tabOrders?.classList.toggle('active', activeTab === 'orders');
    el.tabPayments?.classList.toggle('active', activeTab === 'payments');
    renderActiveTab();
  }

  async function loadDetail() {
    if (!supplierNameParam && !supplierIdParam) {
      el.loading?.classList.add('hidden');
      showAlert('Thiếu thông tin nhà cung cấp trên đường dẫn.');
      return;
    }

    try {
      const query = new URLSearchParams({
        action: 'getSupplierDebtDetail',
        name: supplierNameParam,
        id: supplierIdParam,
        _ts: String(Date.now())
      });
      const res = await fetch(`${API_URL}?${query.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.status !== 'success') {
        throw new Error(json.message || 'Không thể tải chi tiết nhà cung cấp.');
      }

      detailData = {
        supplier: json.data?.supplier || null,
        orders: Array.isArray(json.data?.orders) ? json.data.orders : [],
        payments: Array.isArray(json.data?.payments) ? json.data.payments : []
      };

      renderMeta();
      renderActiveTab();
    } catch (err) {
      console.error('loadSupplierDebtDetail error:', err);
      showAlert(`Lỗi tải chi tiết: ${err.message || err}`);
    } finally {
      el.loading?.classList.add('hidden');
    }
  }

  el.tabOrders?.addEventListener('click', () => setTab('orders'));
  el.tabPayments?.addEventListener('click', () => setTab('payments'));

  loadDetail();
}

// ─── 13. Màn hình Chi tiết công nợ Khách hàng (debt-customer.html) ───────────

function initCustomerDebtDetailPage() {
  const params = new URLSearchParams(window.location.search);
  const customerNameParam = (params.get('name') || params.get('customer') || '').trim();
  const customerIdParam = (params.get('id') || '').trim();

  const $ = typeof getEl === 'function' ? getEl : (id) => document.getElementById(id);
  const fmtMoney = typeof formatVND === 'function'
    ? formatVND
    : (n) => `${(Number(n) || 0).toLocaleString('vi-VN')} ₫`;
  const fmtDate = typeof formatShortDateVN === 'function'
    ? formatShortDateVN
    : (d) => d || '--';
  const esc = typeof escapeHtml === 'function'
    ? escapeHtml
    : (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[m]));
  const endpointUrl = typeof API_URL === 'string' && API_URL ? API_URL : '';

  let activeTab = 'projects'; // 'projects' | 'payments'
  let detailData = {
    customer: null,
    projects: [],
    payments: []
  };

  const el = {
    title: $('customerDetailTitle'),
    subInfo: $('customerSubInfo'),
    alert: $('customerDetailAlert'),
    totalProjects: $('customerTotalProjects'),
    totalPaid: $('customerTotalPaid'),
    remaining: $('customerRemaining'),
    tabProjects: $('cusTabProjectsBtn'),
    tabPayments: $('cusTabPaymentsBtn'),
    loading: $('customerDetailLoading'),
    empty: $('customerDetailEmpty'),
    projectsWrap: $('customerProjectsWrap'),
    projectsBody: $('customerProjectsBody'),
    paymentsWrap: $('customerPaymentsWrap'),
    paymentsBody: $('customerPaymentsBody')
  };

  function showAlert(msg) {
    if (!el.alert) return;
    el.alert.className = 'alert-box error';
    el.alert.textContent = msg;
  }

  function renderMeta() {
    const cus = detailData.customer || {};
    const displayName = cus.name || customerNameParam || 'Khách hàng';
    if (el.title) el.title.textContent = displayName;
    document.title = `Công nợ KH - ${displayName}`;

    const metaParts = [cus.phone, cus.address].filter(Boolean);
    if (el.subInfo) {
      el.subInfo.textContent = metaParts.length > 0
        ? metaParts.join(' · ')
        : 'Danh sách công trình và lịch sử thanh toán (Khoản thu)';
    }

    if (el.totalProjects) el.totalProjects.textContent = fmtMoney(cus.total_projects_value || 0);
    if (el.totalPaid) el.totalPaid.textContent = fmtMoney(cus.total_paid || 0);
    if (el.remaining) el.remaining.textContent = fmtMoney(cus.remaining || 0);
  }

  function renderActiveTab() {
    el.projectsWrap?.classList.add('hidden');
    el.paymentsWrap?.classList.add('hidden');
    el.empty?.classList.add('hidden');

    if (activeTab === 'projects') {
      const list = detailData.projects || [];
      if (list.length === 0) {
        if (el.empty) {
          el.empty.textContent = 'Khách hàng này chưa có công trình nào.';
          el.empty.classList.remove('hidden');
        }
        return;
      }
      if (el.projectsBody) {
        el.projectsBody.innerHTML = list
          .map((p) => `
            <tr>
              <td>${esc(p.project_name || '--')}</td>
              <td><span class="status-pill">${esc(p.status || '--')}</span></td>
              <td class="num">${fmtMoney(p.total_value || 0)}</td>
            </tr>
          `)
          .join('');
      }
      el.projectsWrap?.classList.remove('hidden');
    } else {
      const list = detailData.payments || [];
      if (list.length === 0) {
        if (el.empty) {
          el.empty.textContent = 'Chưa có lịch sử thanh toán (Khoản thu) cho khách hàng này.';
          el.empty.classList.remove('hidden');
        }
        return;
      }
      if (el.paymentsBody) {
        el.paymentsBody.innerHTML = list
          .map((inc) => {
            const dateStr = inc.payment_date ? fmtDate(inc.payment_date) : '--';
            const desc = [inc.project_name, inc.note].filter(Boolean).join(' · ') || '--';
            return `
              <tr>
                <td>${esc(dateStr)}</td>
                <td class="num">${fmtMoney(inc.amount || 0)}</td>
                <td>${esc(desc)}</td>
                <td>${esc(inc.account_name || '--')}</td>
              </tr>
            `;
          })
          .join('');
      }
      el.paymentsWrap?.classList.remove('hidden');
    }
  }

  function setTab(tabName) {
    activeTab = tabName === 'payments' ? 'payments' : 'projects';
    el.tabProjects?.classList.toggle('active', activeTab === 'projects');
    el.tabPayments?.classList.toggle('active', activeTab === 'payments');
    renderActiveTab();
  }

  async function loadDetail() {
    if (!customerNameParam && !customerIdParam) {
      el.loading?.classList.add('hidden');
      showAlert('Thiếu thông tin khách hàng trên đường dẫn.');
      return;
    }

    if (!endpointUrl) {
      el.loading?.classList.add('hidden');
      showAlert('Chưa cấu hình API_URL trong attendance.js.');
      return;
    }

    try {
      const query = new URLSearchParams({
        action: 'getCustomerDebtDetail',
        name: customerNameParam,
        id: customerIdParam,
        _ts: String(Date.now())
      });
      const res = await fetch(`${endpointUrl}?${query.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.status !== 'success') {
        throw new Error(json.message || 'Không thể tải chi tiết khách hàng.');
      }

      detailData = {
        customer: json.data?.customer || null,
        projects: Array.isArray(json.data?.projects) ? json.data.projects : [],
        payments: Array.isArray(json.data?.payments) ? json.data.payments : []
      };

      renderMeta();
      renderActiveTab();
    } catch (err) {
      console.error('loadCustomerDebtDetail error:', err);
      showAlert(`Lỗi tải chi tiết: ${err.message || err}`);
    } finally {
      el.loading?.classList.add('hidden');
    }
  }

  el.tabProjects?.addEventListener('click', () => setTab('projects'));
  el.tabPayments?.addEventListener('click', () => setTab('payments'));

  loadDetail();
}

// ─── Router: tự nhận biết đang ở trang nào và khởi tạo đúng ─────────────────

(function router() {
  if (getEl('attendanceForm'))   return initAttendancePage();
  if (getEl('summaryTable'))     return initSummaryPage();
  if (getEl('dayList'))          return initDetailPage();
  if (getEl('managementMenu'))   return initManagementPage();
  if (getEl('expenseForm'))      return initExpensePage();
  if (getEl('incomeForm'))       return initIncomePage();
  if (getEl('orderForm'))        return initOrderPage();
  if (getEl('accountTable'))     return initFinancePage();
  if (getEl('detailTable'))      return initAccountDetailPage();
  if (getEl('transferForm'))     return initTransferPage();
  if (getEl('projectsOverviewPanel') && getEl('projectsProfitPanel')) {
    let profit = null;
    const projects = initProjectsPage({ onChanged: () => profit?.reload() });
    profit = initProjectProfitPage({ onEdit: projects.edit, onDelete: projects.remove });
    initProjectManagementTabs();
    return;
  }
  if (getEl('projectProfitTableBody')) return initProjectProfitPage();
  if (getEl('projectProfitDetailPage')) return initProjectProfitDetailPage();
  if (getEl('projectTableBody'))      return initProjectsPage();
  if (getEl('addProjectForm'))   return initProjectAddPage();
  if (getEl('pendingOrdersTableBody')) return initPendingOrdersPage();
  if (getEl('orderTableBody'))     return initOrdersPage();
  if (getEl('createOrderBatchForm')) return initOrderBatchAddPage();
  if (getEl('createOrderForm'))  return initOrderAddPage();
  if (getEl('debtsOverviewPage'))      return initDebtsOverviewPage();
  if (getEl('supplierDebtDetailPage')) return initSupplierDebtDetailPage();
  if (getEl('customerDebtDetailPage')) return initCustomerDebtDetailPage();
})();
