// suppliers.js - Màn hình Nhà cung cấp (dùng chung các hàm trong attendance.js)
(function () {
  const $ = getEl;
  const dialog = $('dialog');
  let data = { suppliers: [], duplicates: [], categories: [] };
  const selected = new Set();

  const byName = (name) => data.suppliers.find((s) => s.name === name);
  const txCount = (s) => s.order_count + s.expense_count;

  function showAlert(message, type) {
    const box = $('alert');
    box.textContent = message;
    box.className = 'alert ' + type;
    box.hidden = !message;
  }

  async function getJson(action) {
    const json = await (await fetch(`${API_URL}?action=${action}`)).json();
    if (json.status !== 'success') throw new Error(json.message || 'Không tải được dữ liệu.');
    return json.data;
  }

  async function send(payload) {
    const json = await postJson({ ...payload, created_by: getCurrentUserName() });
    if (json.status !== 'success') {
      const error = new Error(json.message || 'Không lưu được.');
      error.partial = Number(json.data?.completed_groups) > 0 || json.data?.refresh_required === true;
      throw error;
    }
    return json;
  }

  async function load() {
    try {
      data = await getJson('getSuppliers');
      selected.clear();
      render();
    } catch (err) {
      $('state').hidden = false;
      $('state').textContent = 'Không tải được danh sách.';
      showAlert(err.message, 'error');
    }
  }

  function render() {
    const words = $('search').value.trim().toLowerCase();
    const list = data.suppliers.filter((s) => `${s.name} ${s.category}`.toLowerCase().includes(words));
    $('state').hidden = list.length > 0;
    $('state').textContent = 'Không có nhà cung cấp phù hợp.';
    $('tableWrap').hidden = !list.length;
    $('rows').innerHTML = list.map((s) => {
      const i = data.suppliers.indexOf(s);
      return `<tr>
        <td><input type="checkbox" data-pick="${i}" ${selected.has(s.name) ? 'checked' : ''} aria-label="Chọn ${escapeHtml(s.name)}" /></td>
        <td class="name">${escapeHtml(s.name)}${s.in_list ? '' : '<div class="note">Chưa có trong danh sách</div>'}</td>
        <td>${escapeHtml(s.category || '')}</td>
        <td class="num">${s.order_count}</td>
        <td class="num">${formatVND(s.total_orders)}</td>
        <td class="num">${formatVND(s.total_paid)}</td>
        <td class="num">${formatVND(s.remaining)}</td>
        <td><div class="group" style="flex-wrap:nowrap">
          <button class="btn" type="button" data-edit="${i}">Sửa</button>
          <button class="btn danger" type="button" data-delete="${i}">Xóa</button>
        </div></td></tr>`;
    }).join('');
    $('duplicatesBtn').disabled = !data.duplicates.length;
    $('duplicatesBtn').textContent = `Gộp trùng lặp (${data.duplicates.length})`;
    $('deleteSelectedBtn').hidden = selected.size === 0;
    $('deleteSelectedBtn').textContent = `Xóa ${selected.size} mục đã chọn`;
    $('mergeSelectedBtn').hidden = selected.size < 2;
    $('mergeSelectedBtn').textContent = `Gộp ${selected.size} tên đã chọn`;
    const selectVisible = $('selectVisible');
    const selectedVisible = list.filter((s) => selected.has(s.name)).length;
    selectVisible.checked = list.length > 0 && selectedVisible === list.length;
    selectVisible.indeterminate = selectedVisible > 0 && selectedVisible < list.length;
  }

  function openDialog(html, onSubmit) {
    dialog.innerHTML = `<form><div class="alert error" data-error hidden></div>${html}</form>`;
    const form = dialog.querySelector('form');
    form.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dialog.close()));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!onSubmit) return;
      const buttons = form.querySelectorAll('button');
      const error = form.querySelector('[data-error]');
      error.hidden = true;
      buttons.forEach((b) => { b.disabled = true; });
      try {
        const json = await onSubmit(form);
        dialog.close();
        try { sessionStorage.removeItem(FINANCE_INIT_CACHE_KEY); } catch { /* bỏ qua */ }
        await load();
        showAlert(json.message, 'success');
      } catch (err) {
        if (err.partial) {
          dialog.close();
          await load();
          showAlert(err.message, 'error');
          return;
        }
        error.textContent = err.message;
        error.hidden = false;
        buttons.forEach((b) => { b.disabled = false; });
      }
    });
    if (!dialog.open) dialog.showModal();
    return form;
  }

  function openEdit(s) {
    const options = [...new Set([s.category, ...data.categories.map((c) => c.category_name)].filter(Boolean))];
    openDialog(`<h2>Sửa nhà cung cấp</h2>
      <label class="field">Tên nhà cung cấp<input type="text" name="name" required value="${escapeHtml(s.name)}" /></label>
      <label class="field">Loại hàng hóa<select name="category"><option value="">-- Chưa chọn --</option>
        ${options.map((o) => `<option ${o === s.category ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}</select></label>
      <label class="field">Địa chỉ<input type="text" name="address" value="${escapeHtml(s.address || '')}" /></label>
      <p class="note">Đổi tên sẽ cập nhật ${txCount(s)} giao dịch của nhà cung cấp này.</p>
      <div class="foot"><button class="btn" type="button" data-close>Hủy</button><button class="btn primary">Lưu</button></div>`,
    (form) => send({
      action: 'updateSupplier', old_name: s.name, name: form.elements.name.value,
      category: form.elements.category.value, address: form.elements.address.value
    }));
  }

  function openDelete(s) {
    if (txCount(s)) {
      openDialog(`<h2>Chưa xóa được "${escapeHtml(s.name)}"</h2>
        <p>Nhà cung cấp này đang có ${txCount(s)} giao dịch, xóa đi sẽ làm sai công nợ.</p>
        <p>Nếu đây là tên trùng, hãy đánh dấu tên này cùng tên đúng trong danh sách rồi bấm Gộp.</p>
        <div class="foot"><button class="btn" type="button" data-close>Đóng</button></div>`);
      return;
    }
    openDialog(`<h2>Xóa "${escapeHtml(s.name)}"?</h2><p>Nhà cung cấp này chưa có giao dịch nào.</p>
      <div class="foot"><button class="btn" type="button" data-close>Hủy</button><button class="btn primary">Xóa</button></div>`,
    () => send({ action: 'deleteSupplier', name: s.name }));
  }

  function openMerge(names, suggested) {
    const items = names.map(byName);
    const form = openDialog(`<h2>Gộp nhà cung cấp</h2><p>Chọn tên giữ lại:</p>
      ${items.map((s, i) => `<label class="choice"><input type="radio" name="target" value="${i}" ${s.name === suggested ? 'checked' : ''} />
        <span><strong>${escapeHtml(s.name)}</strong><br /><span class="note">${txCount(s)} giao dịch, còn nợ ${formatVND(s.remaining)}</span></span></label>`).join('')}
      <p data-preview></p>
      <div class="foot"><button class="btn" type="button" data-close>Hủy</button><button class="btn primary">Gộp</button></div>`,
    (f) => send({ action: 'mergeSuppliers', names, target: items[Number(f.elements.target.value)].name }));
    const preview = () => {
      const keep = items[Number(form.elements.target.value)];
      const moved = items.filter((s) => s !== keep).reduce((n, s) => n + txCount(s), 0);
      const debt = items.reduce((n, s) => n + s.remaining, 0);
      form.querySelector('[data-preview]').textContent =
        `Sẽ chuyển ${moved} giao dịch sang "${keep.name}". Sau khi gộp còn nợ ${formatVND(debt)}.`;
    };
    form.addEventListener('change', preview);
    preview();
  }

  function openDuplicates() {
    const form = openDialog(`<h2>Tên trùng lặp</h2>
      ${data.duplicates.map((d, i) => `<div class="item">
        <p>${d.names.map((n) => `<strong>${escapeHtml(n)}</strong>`).join(' và ')}</p>
        <p class="note">${d.level === 'same' ? 'Chỉ khác dấu cách, chữ hoa hoặc dấu câu.' : 'Khác dấu tiếng Việt. Kiểm tra kỹ vì có thể là hai người khác nhau.'}</p>
        <p class="note">Tên sẽ giữ lại khi gộp toàn bộ: <strong>${escapeHtml(d.suggested)}</strong></p>
        <button class="btn" type="button" data-group="${i}">Gộp</button></div>`).join('')}
      <p class="note">Gộp toàn bộ sẽ dùng tên được gợi ý cho từng nhóm. Hãy kiểm tra kỹ các nhóm khác dấu tiếng Việt.</p>
      <div class="foot"><button class="btn" type="button" data-close>Đóng</button>
      <button class="btn primary">Gộp toàn bộ (${data.duplicates.length} nhóm)</button></div>`,
    () => send({ action: 'mergeAllSupplierDuplicates' }));
    form.addEventListener('click', (e) => {
      const index = e.target.dataset.group;
      if (index !== undefined) {
        const group = data.duplicates[Number(index)];
        if (group) openMerge(group.names, group.suggested);
      }
    });
  }

  async function openHistory() {
    try {
      const history = await getJson('getSupplierHistory');
      const labels = { gop: 'Gộp', sua: 'Sửa', xoa: 'Xóa' };
      const latest = history.find((h) => h.status === 'done');
      openDialog(`<h2>Lịch sử thay đổi</h2>
        ${history.length ? history.map((h) => `<div class="item"><p><strong>${labels[h.type] || ''}</strong>
          ${escapeHtml(h.sources)}${h.target && h.target !== h.sources ? ' → ' + escapeHtml(h.target) : ''}${h.status === 'undone' ? ' (đã hoàn tác)' : ''}</p>
          <p class="note">${escapeHtml(h.time)}, ${escapeHtml(h.user)}, ${h.rows} giao dịch</p>
          ${h === latest ? '<button class="btn">Hoàn tác</button>' : ''}</div>`).join('') : '<p>Chưa có thay đổi nào.</p>'}
        <div class="foot"><button class="btn" type="button" data-close>Đóng</button></div>`,
      () => send({ action: 'undoSupplierChange', op_id: latest.op_id }));
    } catch (err) {
      showAlert(err.message, 'error');
    }
  }

  $('search').addEventListener('input', render);
  $('duplicatesBtn').addEventListener('click', openDuplicates);
  $('historyBtn').addEventListener('click', openHistory);
  $('mergeSelectedBtn').addEventListener('click', () => {
    const names = [...selected];
    const suggested = names.slice().sort((a, b) => txCount(byName(b)) - txCount(byName(a)))[0];
    openMerge(names, suggested);
  });
  $('deleteSelectedBtn').addEventListener('click', () => {
    const names = [...selected];
    if (!names.length) return;
    openDialog(`<h2>Xóa ${names.length} nhà cung cấp?</h2>
      <p>Chỉ có thể xóa nếu tất cả mục đã chọn đều chưa có giao dịch. Nếu một mục đang có giao dịch, sẽ không xóa mục nào.</p>
      <ul>${names.map((name) => `<li>${escapeHtml(name)}</li>`).join('')}</ul>
      <div class="foot"><button class="btn" type="button" data-close>Hủy</button><button class="btn danger">Xóa tất cả</button></div>`,
    () => send({ action: 'deleteSuppliers', names }));
  });
  $('selectVisible').addEventListener('change', (e) => {
    const words = $('search').value.trim().toLowerCase();
    const visible = data.suppliers.filter((s) => `${s.name} ${s.category}`.toLowerCase().includes(words));
    visible.forEach((s) => e.target.checked ? selected.add(s.name) : selected.delete(s.name));
    render();
  });
  $('rows').addEventListener('click', (e) => {
    const { edit, delete: del, pick } = e.target.dataset;
    if (edit !== undefined) openEdit(data.suppliers[edit]);
    if (del !== undefined) openDelete(data.suppliers[del]);
    if (pick !== undefined) {
      const { name } = data.suppliers[pick];
      if (e.target.checked) selected.add(name); else selected.delete(name);
      render();
    }
  });

  load();
})();
