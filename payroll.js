// payroll.js - Màn hình Bảng lương (dùng chung các hàm trong attendance.js)
// payroll.html?month=2026-12 là danh sách, payroll.html?id=2026-12_NV003 là chi tiết.
(function () {
  const $ = getEl;
  const APPROVED = 'Đã duyệt';
  const params = new URLSearchParams(window.location.search);
  const id = (params.get('id') || '').trim();
  const isFixed = (row) => row.pay_type === 'Cố định';
  const selectedRows = new Set();
  let list = null;
  let detail = null;

  const num = (v) => (Number(v) || 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  const day = (iso) => iso.split('-').reverse().slice(0, 2).join('/');
  const toApiMonth = (value) => value.split('-').reverse().join('/'); // 2026-12 -> 12/2026
  const formatMonthVi = (value) => {
    const match = String(value || '').match(/^(\d{1,2})\/(\d{4})$/);
    return match ? `Tháng ${Number(match[1])} năm ${match[2]}` : String(value || '');
  };
  const pill = (row) => `<span class="pill ${row.status === APPROVED ? 'done' : ''}">${escapeHtml(row.status)}</span>`;

  function showAlert(message, type) {
    $('alert').textContent = message;
    $('alert').className = 'alert ' + type;
    $('alert').hidden = !message;
  }

  async function getJson(query) {
    const json = await (await fetch(`${API_URL}?${new URLSearchParams(query)}`)).json();
    if (json.status !== 'success') throw new Error(json.message || 'Không tải được dữ liệu.');
    return json.data;
  }

  async function send(payload) {
    const json = await postJson({ ...payload, created_by: getCurrentUserName() });
    if (json.status !== 'success') throw new Error(json.message || 'Không lưu được.');
    return json;
  }

  /** Khóa các nút khi đang gửi, để bấm hai lần không gửi hai lệnh. */
  async function run(task, reload) {
    document.querySelectorAll('button, input[type="checkbox"]').forEach((el) => { el.disabled = true; });
    let message = '';
    let error = '';
    try { message = (await task()).message; } catch (err) { error = err.message; }
    // Lỗi khi duyệt cũng tải lại, vì số liệu có thể vừa được tính lại.
    await reload();
    if (error) showAlert(error, 'error');
    else if ($('alert').hidden) showAlert(message, 'success');
  }

  function approve(row, reload) {
    const lines = [`Duyệt lương ${formatMonthVi(row.month)} của ${row.employee_name}: ${formatVND(row.total)}?`];
    if (row.missing_days) lines.push(`Chưa chấm công các ngày: ${row.missing_days}.`);
    lines.push(`Hệ thống sẽ tạo một đơn hàng cho "${row.order_name}".`);
    if (!window.confirm(lines.join('\n\n'))) return;
    run(() => send({ action: 'approvePayroll', id: row.id, expected_total: row.total }), reload);
  }

  // ─── Danh sách ───

  async function loadList() {
    showAlert('', '');
    try {
      list = await getJson({ action: 'getPayroll', month: toApiMonth($('month').value) });
      selectedRows.clear();
      renderList();
    } catch (err) {
      $('state').hidden = false;
      $('state').textContent = 'Không tải được bảng lương.';
      showAlert(err.message, 'error');
    }
  }

  function renderList() {
    const { rows } = list;
    $('state').hidden = true;
    $('listView').hidden = false;
    const notes = [];
    if (!list.month_ended) notes.push('Tháng này chưa kết thúc, số liệu là tạm tính và chưa duyệt được.');
    if (list.unknown_names.length) notes.push(`Có chấm công nhưng không có trong danh sách nhân viên: ${list.unknown_names.join(', ')}.`);
    const ineligible = rows.filter((r) => r.status !== APPROVED && !canApprove(r, list.month_ended)).length;
    if (ineligible) notes.push(`${ineligible} dòng chưa đủ điều kiện duyệt và không thể chọn.`);
    $('listNote').textContent = notes.join(' ');
    $('listNote').hidden = !notes.length;
    $('empty').hidden = rows.length > 0;
    $('empty').textContent = `${formatMonthVi(list.month)} chưa có bảng lương. Bấm "Tính lương từ chấm công" để tạo.`;
    $('listWrap').hidden = !rows.length;
    $('calculateBtn').disabled = rows.length > 0 && rows.every((r) => r.status === APPROVED);
    $('calculateBtn').textContent = rows.length ? 'Tính lại theo chấm công' : 'Tính lương từ chấm công';
    const eligible = rows.filter((r) => canApprove(r, list.month_ended));
    const selectedCount = eligible.filter((r) => selectedRows.has(r.id)).length;
    $('approveAllBtn').disabled = eligible.length === 0;
    $('approveAllBtn').textContent = `Duyệt toàn bộ (${eligible.length})`;
    $('approveSelectedBtn').hidden = selectedCount === 0;
    $('approveSelectedBtn').disabled = selectedCount === 0;
    $('approveSelectedBtn').textContent = `Duyệt đã chọn (${selectedCount})`;
    const selectAll = $('selectAllRows');
    selectAll.disabled = eligible.length === 0;
    selectAll.checked = eligible.length > 0 && selectedCount === eligible.length;
    selectAll.indeterminate = selectedCount > 0 && selectedCount < eligible.length;
    $('rows').innerHTML = rows.map((r, i) => `<tr>
        <td><input type="checkbox" data-select="${i}" aria-label="Chọn lương ${escapeHtml(r.employee_name)}"
          ${selectedRows.has(r.id) ? 'checked' : ''} ${canApprove(r, list.month_ended) ? '' : 'disabled'} /></td>
        <td class="name"><a href="payroll.html?id=${encodeURIComponent(r.id)}">${escapeHtml(r.employee_name)}</a>
          ${r.warning ? `<div class="warn-text">${escapeHtml(r.warning)}</div>` : ''}
          ${r.missing_days && r.work_days ? `<div class="warn-text">Chưa chấm ngày ${escapeHtml(r.missing_days)}</div>` : ''}</td>
        ${isFixed(r) ? '<td class="num" colspan="2">Lương cố định</td>' : `<td class="num">${num(r.work_days)}</td>
        <td class="num">${num(r.ot_hours)} giờ</td>`}
        <td class="num"><strong>${formatVND(r.total)}</strong></td>
        <td>${pill(r)}</td>
        <td>${r.status === APPROVED ? '' : `<button class="btn" type="button" data-approve="${i}" ${canApprove(r, list.month_ended) ? '' : 'disabled'}>Duyệt</button>`}</td>
      </tr>`).join('') + `<tr class="total"><td></td><td>Tổng cộng</td><td></td><td></td>
        <td class="num">${formatVND(rows.reduce((n, r) => n + r.total, 0))}</td><td></td><td></td></tr>`;
  }

  const canApprove = (row, monthEnded) => row.status !== APPROVED && monthEnded && row.total > 0
    && Boolean(row.order_name) && (!isFixed(row) || row.pay_work > 0);

  function approveRows(rows) {
    if (!rows.length) return;
    const lines = [`Duyệt ${rows.length} bảng lương (${formatVND(rows.reduce((sum, row) => sum + row.total, 0))})?`];
    rows.forEach((row) => {
      lines.push(`${row.employee_name}: ${formatVND(row.total)}${row.missing_days ? `; chưa chấm công ngày ${row.missing_days}` : ''}`);
    });
    lines.push('Mỗi bảng lương sẽ tạo một đơn hàng riêng.');
    if (!window.confirm(lines.join('\n'))) return;
    run(async () => {
      const json = await postJson({
        action: 'approvePayrollBatch',
        items: rows.map((row) => ({ id: row.id, expected_total: row.total })),
        created_by: getCurrentUserName()
      });
      const approved = json.data?.approved || [];
      const failed = json.data?.failed || [];
      if (failed.length) {
        const messages = failed.map((item) => {
          const row = rows.find((candidate) => candidate.id === item.id);
          return `${row ? row.employee_name : item.id}: ${item.message}`;
        });
        throw new Error(`Đã duyệt ${approved.length}/${rows.length} bảng lương. ${messages.join(' ')}`);
      }
      if (json.status !== 'success') throw new Error(json.message || 'Không thể duyệt bảng lương.');
      return { message: json.message };
    }, loadList);
  }

  // ─── Chi tiết ───

  async function loadDetail() {
    showAlert('', '');
    try {
      detail = await getJson({ action: 'getPayrollDetail', id });
      renderDetail();
    } catch (err) {
      $('state').hidden = false;
      $('state').textContent = 'Không tải được bảng lương này.';
      showAlert(err.message, 'error');
    }
  }

  function renderDetail() {
    const { row: r, days, payments } = detail;
    const approved = r.status === APPROVED;
    const [mm, yyyy] = r.month.split('/');
    $('title').innerHTML = `${escapeHtml(formatMonthVi(r.month))}: ${escapeHtml(r.employee_name)} ${pill(r)}`;
    $('backLink').href = `payroll.html?month=${yyyy}-${mm}`;
    $('backLink').textContent = '← Danh sách lương';

    const notes = [];
    if (r.warning) notes.push(r.warning + '.');
    if (r.missing_days) notes.push(`Chưa chấm công các ngày: ${r.missing_days}.`);
    if (!detail.month_ended) notes.push('Tháng chưa kết thúc nên chưa duyệt được.');
    if (detail.current_total !== null && detail.current_total !== r.total) {
      notes.push(`Chấm công hoặc đơn giá đã thay đổi sau lần tính này. Tính lại bây giờ là ${formatVND(detail.current_total)}.`);
    }
    if (detail.order_missing) notes.push('Đơn hàng lương đã bị xóa khỏi danh sách đơn hàng. Hãy hủy duyệt rồi duyệt lại.');

    const line = (label, how, amount) => `<tr><td>${label}<div class="note">${how}</div></td><td class="num">${amount}</td></tr>`;
    const lines = [
      ...(isFixed(r) ? [line('Lương cố định tháng', 'Theo trang Cài đặt lương, không tính công và tăng ca', formatVND(r.pay_work))] : [
        line('Tiền công', `${num(r.work_days)} công x ${formatVND(r.daily_rate)}`, formatVND(r.pay_work)),
        line('Tăng ca', `${num(r.ot_hours)} giờ x ${formatVND(r.ot_hour_rate)}`, formatVND(r.pay_ot))]),
      line('Xe máy', `${num(r.km)} km x ${formatVND(r.km_rate)}`, formatVND(r.pay_km)),
      line('Đi ô tô', `${num(r.car_rides)} lượt x ${formatVND(r.car_rate)}`, formatVND(r.pay_car)),
      line('Chi hộ công ty', 'Cộng từ bảng chấm công', formatVND(r.advance_paid)),
      line('Thưởng, phụ cấp', 'Nhập tay', formatVND(r.bonus)),
      line('Khấu trừ', 'Nhập tay', formatVND(-r.deduction)),
      line('BHXH', 'Theo trang Cài đặt lương', formatVND(-r.insurance))
    ].join('');

    $('state').hidden = true;
    $('detailView').hidden = false;
    $('detailView').innerHTML = `
      ${notes.length ? `<div class="alert warn">${escapeHtml(notes.join(' '))}</div>` : ''}
      <div class="cols">
        <div class="table-wrap"><table><tbody>${lines}
          <tr class="total"><td>Tổng lương</td><td class="num">${formatVND(r.total)}</td></tr></tbody></table></div>
        <div>
          ${approved ? `
            <p>${escapeHtml(r.approved_by)} duyệt lúc ${escapeHtml(r.approved_at)}.<br />Mã đơn hàng: ${escapeHtml(r.order_id)}</p>
            ${r.note ? `<p>Ghi chú: ${escapeHtml(r.note)}</p>` : ''}
            <button class="btn danger" type="button" id="reopenBtn">Hủy duyệt</button>` : `
            <form id="adjustForm">
              <label class="field">Thưởng, phụ cấp (đ)<input type="text" inputmode="numeric" name="bonus" value="${num(r.bonus)}" /></label>
              <label class="field">Khấu trừ (đ)<input type="text" inputmode="numeric" name="deduction" value="${num(r.deduction)}" /></label>
              <label class="field">Ghi chú<input type="text" name="note" value="${escapeHtml(r.note)}" /></label>
              <div class="group">
                <button class="btn">Lưu và tính lại</button>
                <button class="btn primary" type="button" id="approveBtn" ${canApprove(r, detail.month_ended) ? '' : 'disabled'}>Duyệt</button>
              </div>
            </form>`}
        </div>
      </div>
      <h2>Đã chi cho "${escapeHtml(r.order_name)}" trong tháng</h2>
      <p class="note">Gồm tiền ứng và cả lương tháng trước trả trong tháng này. Không trừ vào tổng lương ở trên.
        ${detail.remaining_debt === null ? '' : `Công nợ hiện tại: ${detail.remaining_debt < 0 ? `đã trả trước ${formatVND(-detail.remaining_debt)}` : `còn phải trả ${formatVND(detail.remaining_debt)}`}${approved ? '' : ', chưa gồm lương tháng này'}.`}</p>
      ${payments.length ? `<div class="table-wrap"><table><tbody>${payments.map((p) => `<tr>
        <td>${day(p.date)}</td><td>${escapeHtml(p.content)}</td><td class="num">${formatVND(p.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<p>Chưa có khoản chi nào.</p>'}
      <h2 style="margin-top:20px">Chấm công từng ngày</h2>
      ${days.length ? `<div class="table-wrap"><table><thead><tr><th>Ngày</th><th>Loại</th><th class="num">Công</th><th class="num">Tăng ca</th>
        <th class="num">Km</th><th class="num">Ô tô</th><th class="num">Chi hộ</th><th>Công trình, ghi chú</th></tr></thead><tbody>
        ${days.map((d) => `<tr><td>${day(d.date)}</td><td>${escapeHtml(d.work_type)}</td><td class="num">${num(d.work_days)}</td>
          <td class="num">${d.ot_hours ? num(d.ot_hours) + ' giờ' : ''}</td><td class="num">${d.km ? num(d.km) : ''}</td>
          <td class="num">${d.car ? 'Có' : ''}</td><td class="num">${d.advance_paid ? formatVND(d.advance_paid) : ''}</td>
          <td>${escapeHtml([d.project, d.note].filter(Boolean).join('. '))}</td></tr>`).join('')}</tbody></table></div>` : '<p>Chưa có chấm công.</p>'}`;

    $('approveBtn')?.addEventListener('click', () => {
      const form = $('adjustForm').elements;
      const changed = parseVND(form.bonus.value) !== r.bonus || parseVND(form.deduction.value) !== r.deduction || form.note.value.trim() !== r.note;
      if (changed) { showAlert('Bạn vừa sửa thưởng, khấu trừ hoặc ghi chú. Hãy bấm "Lưu và tính lại" trước khi duyệt.', 'error'); return; }
      approve(r, loadDetail);
    });
    $('adjustForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.target.elements;
      const payload = { action: 'updatePayroll', id: r.id, bonus: parseVND(form.bonus.value), deduction: parseVND(form.deduction.value), note: form.note.value };
      run(() => send(payload), loadDetail);
    });
    $('reopenBtn')?.addEventListener('click', () => {
      if (!window.confirm(`Hủy duyệt sẽ xóa đơn hàng ${r.order_id} (${formatVND(r.total)}). Các khoản đã chi vẫn giữ nguyên. Tiếp tục?`)) return;
      run(() => send({ action: 'reopenPayroll', id: r.id }), loadDetail);
    });
  }

  if (id) { loadDetail(); return; }

  // Mặc định mở tháng trước, vì lương được duyệt vào đầu tháng sau.
  const now = new Date();
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  $('month').value = /^\d{4}-\d{2}$/.test(params.get('month') || '')
    ? params.get('month')
    : `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`;
  $('month').addEventListener('change', () => {
    if (!$('month').value) return;
    history.replaceState(null, '', `payroll.html?month=${$('month').value}`);
    loadList();
  });
  $('calculateBtn').addEventListener('click', () =>
    run(() => send({ action: 'calculatePayroll', month: list.month }), loadList));
  $('approveAllBtn').addEventListener('click', () =>
    approveRows(list.rows.filter((row) => canApprove(row, list.month_ended))));
  $('approveSelectedBtn').addEventListener('click', () =>
    approveRows(list.rows.filter((row) => selectedRows.has(row.id) && canApprove(row, list.month_ended))));
  $('selectAllRows').addEventListener('change', (e) => {
    list.rows.filter((row) => canApprove(row, list.month_ended)).forEach((row) =>
      e.target.checked ? selectedRows.add(row.id) : selectedRows.delete(row.id));
    renderList();
  });
  $('rows').addEventListener('change', (e) => {
    const index = e.target.dataset.select;
    if (index === undefined) return;
    const row = list.rows[Number(index)];
    if (e.target.checked) selectedRows.add(row.id);
    else selectedRows.delete(row.id);
    renderList();
  });
  $('rows').addEventListener('click', (e) => {
    const row = list.rows[e.target.dataset.approve];
    if (row) approve(row, loadList);
  });
  loadList();
})();
