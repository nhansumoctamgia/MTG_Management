// attendance.js - Toàn bộ logic cho các trang chấm công, thu chi, đơn hàng & tài chính

// Production: 1.0.0
// const API_URL = 'https://script.google.com/macros/s/AKfycby30C_4X1DFeHjMzAeZcidqOBoHCScbZwxSOM707PE8JRl6r_deVv2ZweTbyK7Nzsn4/exec';

// Development: 1.0.0
const API_URL = 'https://script.google.com/macros/s/AKfycbwwEwnP5sBGY9qUiWZMIwpRyNfkv98Zxc9MLLCtMHjezNCXQfXkbxfLg2c1MVpcctia/exec';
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
    if (totalAmount <= 0) {
      showMsg('Vui lòng nhập tổng giá trị lớn hơn 0.', 'error');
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
      total_amount: totalAmount,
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
    editTxAmount: getEl('editTxAmount'),
    editTxContent: getEl('editTxContent'),
    saveEditBtn: getEl('saveEditBtn')
  };

  let activeTxType = initialType; // 'expense' | 'income'
  let balanceByAccount = {};
  let editingRow = null;
  const memoryCache = {}; // { [accountName]: { [filterKey]: { expense: [...], income: [...] } } }

  el.accountSelect.disabled = isChienGroup;
  el.backBtn?.addEventListener('click', () => navigateBack('finance.html'));
  attachCurrencyInput(el.editTxAmount);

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

    setEditProjectStatusValue(item.status);

    populateEditCustomerDropdown(item.customer_name || '');
    el.editAddress.value = item.address || '';
    el.editMaps.value = item.maps_link || '';
    el.editQuote.value = item.quote_link || '';

    const existingHandover = String(item.handover_date || '').slice(0, 10);
    el.editHandoverDate.value =
      existingHandover || (el.editStatus.value === 'Đã bàn giao' ? getTodayISO() : '');
    el.editCancelReason.value = item.cancel_reason || '';

    syncStatusConditionalFields(existingHandover);
    el.modal.classList.remove('hidden');
  }

  function closeEditModal() {
    editingRow = null;
    el.editModal?.classList.add('hidden');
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

// ─── 7. Trang Danh sách công trình (projects.html) ──────────────────────────

function initProjectsPage() {
  let projectsData = [];
  let customersData = [];
  let isSubmitting = false;

  const el = {
    alert: getEl('pageAlert'),
    tableWrap: getEl('projectTableWrap'),
    tbody: getEl('projectTableBody'),
    empty: getEl('emptyProjectState'),
    countText: getEl('projectCountText'),
    refreshBtn: getEl('refreshBtn'),
    filterStatus: getEl('filterStatus'),
    filterCustomer: getEl('filterCustomer'),
    clearCustomerBtn: getEl('clearCustomerFilterBtn'),
    filterCustomerSuggestions: getEl('filterCustomerSuggestions'),
    quickTabs: document.querySelectorAll('#quickFilterTabs .filter-chip'),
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
    saveEditBtn: getEl('saveEditBtn'),
    closeModalBtn: getEl('closeEditModalBtn'),
    cancelEditBtn: getEl('cancelEditBtn')
  };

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
      quote_link: el.editQuote.value.trim()
    };

    try {
      const result = await postJson(payload);
      if (result.status !== 'success') {
        throw new Error(result.message || 'Cập nhật công trình thất bại.');
      }

      try { sessionStorage.removeItem(FINANCE_INIT_CACHE_KEY); } catch {}
      closeEditModal();
      showAlert('success', result.message || 'Đã cập nhật công trình thành công!');
      await loadProjectsFromApi();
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

  function renderProjects() {
    const statusKeyword = (el.filterStatus?.value || '').trim();
    const customerKeyword = (el.filterCustomer?.value || '').trim().toLowerCase();

    const filtered = projectsData.filter((item) => {
      const matchStatus = matchProjectStatus(item.status, statusKeyword);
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

        return `
          <tr>
            <td class="col-name">${escapeHtml(item.project_name)}</td>
            <td class="col-status"><span class="status-badge ${getStatusClass(statusLabel)}">${escapeHtml(statusLabel)}</span></td>
            <td class="col-value">${formatVND(item.total_value)}</td>
            <td class="col-quote">${quoteCell}</td>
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
      showAlert('success', result.message || 'Đã xóa công trình thành công.');
      await loadProjectsFromApi();
    } catch (err) {
      console.error('deleteProject error:', err);
      showAlert('error', `Lỗi xóa công trình: ${err.message || err}`);
    } finally {
      isSubmitting = false;
      renderProjects();
    }
  }

  function normalizeStatusText(val) {
    return extractStatusText(val).toLowerCase();
  }

  function matchProjectStatus(itemStatus, selectedStatus) {
    const st = normalizeStatusText(itemStatus);
    if (!selectedStatus) return true;

    if (selectedStatus === 'Đang triển khai') {
      return st !== 'đã bàn giao' && st !== 'đã hủy';
    }
    if (selectedStatus === 'Đã bàn giao') {
      return st === 'đã bàn giao';
    }
    if (selectedStatus === 'Đã hủy') {
      return st === 'đã hủy';
    }
    return st === normalizeStatusText(selectedStatus);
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
        if (el.filterStatus) el.filterStatus.value = 'Đang triển khai';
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
  const openMapsBtn = getEl('openMapsBtn');
  const submitBtn = getEl('submitBtn');

  let knownCustomers = [];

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
        window.location.href = 'projects.html';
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
  if (getEl('projectTableBody'))      return initProjectsPage();
  if (getEl('addProjectForm'))   return initProjectAddPage();
})();
