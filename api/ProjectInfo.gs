/**
 * FILE THÔNG TIN CÔNG TRÌNH: đọc sheet "Nhập liệu" của file báo giá, bóc vật tư,
 * ghi ra 3 sheet "Chuẩn bị máy móc", "Theo nhà cung cấp", "Danh sách hạng mục".
 * Chỉ ĐỌC file báo giá. Tạo lại nhiều lần vẫn giữ số lượng, trạng thái, ghi chú, mã màu đã sửa tay.
 */
const VT_CONFIG = {
  SHEET_NHAP_LIEU: 'Nhập liệu',
  SHEET_MAY_MOC: 'Chuẩn bị máy móc',
  SHEET_NCC: 'Theo nhà cung cấp',
  SHEET_HANG_MUC: 'Danh sách hạng mục',
  SHEET_CU: 'Đối chiếu báo giá', // sheet của bản trước, script tự bỏ
  // Thư mục chứa file. Để trống thì tìm thư mục theo tên bên dưới, chưa có thì tạo mới cạnh file quản lý.
  THU_MUC_ID: '',
  THU_MUC_TEN: ['[MTG] Thông tin công trình', 'Thông tin công trình'],
  SHEET_DANH_MUC: 'DanhMucVatTu',
  TRANG_THAI: ['Chưa đặt', 'Đã đặt', 'Đã về', 'Có sẵn ở xưởng', 'Không cần']
};
const VT_COT = ['STT', 'Tên vật tư', 'Số lượng đặt', 'ĐVT', 'Trạng thái', 'Kiểm tra', 'Ghi chú', 'Mã dòng', 'SL báo giá', 'Loại dòng', 'NCC'];
const VT_SO_COT_HIEN = 7;                  // từ cột 8 trở đi là cột ẩn, script dùng
const VT_MUC_MAY = 'I. Chuẩn bị máy móc', VT_MUC_VT = 'II. Vật tư theo nhà cung cấp';
const VT_CHUA_NCC = 'Chưa có nhà cung cấp', VT_XEM = 'Cần xem lại (chưa nhận ra là vật tư gì)';
const VT_COT_HM = ['STT', 'Hạng mục', 'Chất liệu', 'Mã màu', 'Dài', 'Sâu / Rộng', 'Cao', 'ĐVT', 'Số lượng', 'Ghi chú', 'Mã dòng', 'Chất liệu gốc'];
const VT_NHOM = { 'Ván': 'VAN', 'Phụ kiện': 'PK', 'Hàng đặt ngoài': 'NGOAI', 'Bỏ qua': 'BO' };

/* Danh mục mặc định. Dùng khi chưa có, hoặc không mở được, sheet DanhMucVatTu.
 * Dòng khớp đầu tiên được dùng; các dòng có cùng từ khoá đi chung với nhau.
 * Nhà cung cấp gợi ý lấy từ lịch sử DonHang_2026; để trống nếu chưa có căn cứ. */
const VT_DANH_MUC_COT = ['Từ khoá trong Hạng Mục (cách nhau dấu phẩy)', 'Nhóm', 'Tên vật tư (trống = lấy Hạng Mục)', 'ĐVT', 'Nhà cung cấp mặc định', 'Gộp cả công trình?', 'Số lượng', 'Chia loại (cách nhau dấu ;)'];
const VT_DANH_MUC = [
  ['Phụ kiện Led', 'Phụ kiện', 'Nguồn Led', 'Cái', 'Khoa Nguyệt', 'Gộp', 'Theo báo giá', ''],
  ['Phụ kiện Led', 'Phụ kiện', 'Công tắc / cảm biến Led', 'Cái', 'Khoa Nguyệt', 'Gộp', 'Theo báo giá', ''],
  ['Bộ Led', 'Phụ kiện', 'Led dây + thanh nhôm định hình', 'MD', 'Khoa Nguyệt', 'Gộp', 'Theo báo giá', ''],
  ['Bộ Led', 'Phụ kiện', 'Nguồn Led', 'Cái', 'Khoa Nguyệt', 'Gộp', 'Tự điền', ''],
  ['Bộ Led', 'Phụ kiện', 'Công tắc / cảm biến Led', 'Cái', 'Khoa Nguyệt', 'Gộp', 'Tự điền', ''],
  ['Nguồn Led', 'Phụ kiện', 'Nguồn Led', 'Cái', 'Khoa Nguyệt', 'Gộp', 'Theo báo giá', ''],
  ['Công tắc Led', 'Phụ kiện', 'Công tắc / cảm biến Led', 'Cái', 'Khoa Nguyệt', 'Gộp', 'Theo báo giá', ''],
  ['Gương bàn trang điểm', 'Hàng đặt ngoài', '', '', 'Hương Quỳnh - Sofa', 'Từng dòng', 'Theo báo giá', ''],
  ['Led', 'Phụ kiện', 'Led dây + thanh nhôm định hình', 'MD', 'Khoa Nguyệt', 'Gộp', 'Theo báo giá', ''],
  ['Bản lề âm, Bản lề cánh gỗ Hafele', 'Phụ kiện', '', '', 'Hafele Thuỷ Tiên', 'Gộp', 'Theo báo giá', ''],
  ['Bản lề cánh kính', 'Phụ kiện', '', '', '', 'Gộp', 'Theo báo giá', ''],
  ['Bản lề', 'Phụ kiện', '', '', 'Long Hưng', 'Gộp', 'Theo báo giá', 'Loại A; Loại B; Loại C'],
  ['Ray cửa lùa', 'Phụ kiện', '', '', '', 'Gộp', 'Theo báo giá', ''],
  ['Ray ngăn kéo Hafele', 'Phụ kiện', '', '', 'Hafele Thuỷ Tiên', 'Gộp', 'Theo báo giá', ''],
  ['Ray ngăn kéo, Ray', 'Phụ kiện', '', '', 'Long Hưng', 'Gộp', 'Theo báo giá', 'Dài 30; Dài 35; Dài 40; Dài 45'],
  ['Piston', 'Phụ kiện', '', '', 'Long Hưng', 'Gộp', 'Theo báo giá', 'Lực 80; Lực 100; Lực 120'],
  ['Cánh kính', 'Hàng đặt ngoài', '', '', 'Kiên - cánh kính', 'Từng dòng', 'Theo báo giá', ''],
  ['Tay nắm, Núm', 'Phụ kiện', '', '', 'Shopee', 'Gộp', 'Theo báo giá', ''],
  ['Tay nâng', 'Phụ kiện', '', '', 'Long Hưng', 'Gộp', 'Theo báo giá', ''],
  ['Giá xoong nồi Grob, Giá bát cố định Grob, Giá bát nâng hạ Grob, Giá dao thớt gia vị Grob, Thùng gạo Grob', 'Phụ kiện', '', '', 'Tân Trường Phát - Grob', 'Gộp', 'Theo báo giá', ''],
  ['Giá xoong nồi, Giá bát, Giá dao thớt, Giá gia vị, Thùng gạo', 'Phụ kiện', '', '', '', 'Gộp', 'Theo báo giá', ''],
  ['Suốt treo, Xuốt áo, Móc treo', 'Phụ kiện', '', '', '', 'Gộp', 'Theo báo giá', ''],
  ['Cánh Acrylic', 'Hàng đặt ngoài', '', '', 'Livas', 'Từng dòng', 'Theo báo giá', ''],
  ['Kính bếp, Đá bếp, Bàn đá, Mặt đá, Đá vicostone, Vách gương', 'Hàng đặt ngoài', '', '', 'Hoa Ưu Đàm - Đá bếp', 'Từng dòng', 'Theo báo giá', ''],
  ['Gương', 'Hàng đặt ngoài', '', '', '', 'Từng dòng', 'Theo báo giá', ''],
  ['Giường bọc nỉ', 'Hàng đặt ngoài', 'Phần bọc nỉ của giường', '', 'Hương Quỳnh - Sofa', 'Từng dòng', 'Theo báo giá', ''],
  ['Đệm đầu giường, Đôn, Sofa', 'Hàng đặt ngoài', '', '', 'Hương Quỳnh - Sofa', 'Từng dòng', 'Theo báo giá', ''],
  ['Tranh Trúc Chỉ', 'Hàng đặt ngoài', '', '', 'Phan Hưng - Tranh Trúc Chỉ', 'Từng dòng', 'Theo báo giá', ''],
  ['Vách PVC', 'Hàng đặt ngoài', '', '', 'PVC Thuận Phát', 'Từng dòng', 'Theo báo giá', ''],
  ['Vách than tre, Inox, Sàn, Len chân tường, Kim loại, Bàn trà, Bàn ăn, Ghế', 'Hàng đặt ngoài', '', '', '', 'Từng dòng', 'Theo báo giá', ''],
  ['Vận chuyển', 'Bỏ qua', '', '', '', '', '', ''],
  // Ván: từ khoá so với TÊN VÁN mà script nhận ra từ cột Miêu Tả / Cốt gỗ khác
  ['MDF An Cường, Plywood An Cường', 'Ván', '', 'Tấm', 'Bình Din - An Cường', '', '', ''],
  ['Plywood', 'Ván', '', 'Tấm', 'HC Plywood', '', '', ''],
  ['Picomat', 'Ván', '', 'Tấm', 'Phạm Hoài - Nhựa Hưng Yên', '', '', ''],
  ['Alu', 'Ván', '', 'Tấm', 'Toàn Duyên', '', '', ''],
  ['Nẹp dán cạnh', 'Ván', '', 'Cuộn', 'Bích Ngữ', '', '', ''],
  ['MDF', 'Ván', '', 'Tấm', 'Melamine Thực Sự', '', '', '']
];

/* ===================== PHẦN TÍNH (không đụng tới Google Sheet) ===================== */

function VT_chuan(s) {
  return ' ' + String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
}
function VT_so(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
function VT_tron(n) { return Math.round(n * 100 + 1e-6) / 100; }
function VT_hienSo(n) { return String(VT_tron(n)).replace('.', ','); }

function VT_quyTac(bang) {
  return bang.filter(function (r) { return String(r[0]).trim() && VT_NHOM[String(r[1]).trim()]; }).map(function (r) {
    return {
      goc: VT_chuan(r[0]), tuKhoa: String(r[0]).split(',').map(VT_chuan).filter(function (k) { return k.trim(); }),
      nhom: VT_NHOM[String(r[1]).trim()], ten: String(r[2] || '').trim(), dvt: String(r[3] || '').trim(),
      ncc: String(r[4] || '').trim(), gop: VT_chuan(r[5]) !== ' tung dong ', tuDien: VT_chuan(r[6]) === ' tu dien ',
      chia: String(r[7] || '').split(';').map(function (x) { return x.trim(); }).filter(String)
    };
  });
}
function VT_tim(quyTac, chu, laVan) {
  const c = VT_chuan(chu);
  const ds = quyTac.filter(function (q) { return (q.nhom === 'VAN') === !!laVan; });
  const dau = ds.filter(function (q) { return q.tuKhoa.some(function (k) { return c.indexOf(k) >= 0; }); })[0];
  return dau ? ds.filter(function (q) { return q.goc === dau.goc; }) : [];
}

/** Đọc sheet "Nhập liệu" thành danh sách dòng, kèm tên phòng. */
function VT_docNhapLieu(bang) {
  let dau = -1;
  for (let i = 0; i < bang.length && dau < 0; i++) if (VT_chuan(bang[i][1]) === ' hang muc ') dau = i;
  if (dau < 0) throw new Error('Không thấy dòng tiêu đề "Hạng Mục" ở cột B của sheet Nhập liệu.');
  const tim = function (nhan) {
    for (let i = 0; i < dau; i++) if (VT_chuan(bang[i][0]).indexOf(nhan) === 0) return String(bang[i][2] || '').trim();
    return '';
  };
  const o = function (r, c) { return String(r[c] == null ? '' : r[c]).trim(); };
  const phong = [];
  for (let i = dau + 1; i < bang.length; i++) {
    const r = bang[i];
    if (!o(r, 0) && !o(r, 1)) continue;
    if (o(r, 0) && !o(r, 1) && !o(r, 3) && VT_so(r[8]) === null) { phong.push({ ten: o(r, 0), dong: [], hang: i + 1 }); continue; }
    if (VT_chuan(o(r, 1) || o(r, 0)) === ' hang muc ') continue;
    if (!phong.length) phong.push({ ten: '(chưa ghi phòng)', dong: [], hang: i + 1 });
    phong[phong.length - 1].dong.push({
      hang: i + 1, ten: o(r, 0) || o(r, 1), hangMuc: o(r, 1) || o(r, 0), canh: o(r, 2), mieuTa: o(r, 3),
      dai: VT_so(r[4]), sau: VT_so(r[5]), cao: VT_so(r[6]), dvt: o(r, 7), sl: VT_so(r[8]),
      cotGo: o(r, 13), beMat: o(r, 14), ghiChu: o(r, 15)
    });
  }
  return { go: o(bang[dau], 9), khach: tim(' khach hang '), diaChi: tim(' dia chi '), phong: phong };
}

/** Chất liệu của một hạng mục, lấy đúng chữ trong báo giá. */
function VT_chatLieu(d, go) {
  const mt = VT_chuan(d.mieuTa), kq = [];
  if (d.cotGo) kq.push(d.cotGo);
  else {
    if (go && mt.indexOf(VT_chuan(go)) >= 0) kq.push(go);
    else { const m = d.mieuTa.normalize('NFC').match(/(MDF|Plywood)( (Thái Lan|An Cường|nhập khẩu))?/i); if (m) kq.push(m[0]); }
    if (mt.indexOf(' picomat ') >= 0) kq.push('Nhựa Picomat');
  }
  if (!kq.length) return d.mieuTa.normalize('NFC').split('\n')[0].replace(/^\s*-\s*/, '').replace(/^Chất liệu:?\s+/, '').trim();
  const c = VT_chuan(d.canh);
  if (d.beMat) kq.push('phủ ' + d.beMat);
  if (c.indexOf(' acrylic ') >= 0) kq.push('cánh Acrylic');
  if (c.indexOf(' canh kinh ') >= 0) kq.push('cánh kính');
  if (/ boc (ni|da) /.test(mt)) kq.push('bọc nỉ / da');
  return kq.join(', ');
}
/** Các loại ván một dòng báo giá cần dùng. */
function VT_van(d) {
  const mt = VT_chuan(d.mieuTa), co = function (x) { return mt.indexOf(x) >= 0; }, kq = [];
  const day = / 17 ?mm /.test(mt) || / 34 ?mm /.test(mt) ? '17mm' : 'độ dày theo thiết kế';
  const phu = d.beMat ? ' phủ ' + d.beMat : ' phủ Melamine';
  if (d.cotGo) kq.push(/picomat|nhua/.test(VT_chuan(d.cotGo)) ? d.cotGo : 'Ván ' + d.cotGo.replace(/^ván /i, '') + phu + ', ' + day);
  else {
    if (co(' picomat ')) kq.push('Nhựa Picomat');
    if (co(' plywood ')) kq.push('Ván Plywood' + (co(' plywood an cuong ') ? ' An Cường' : '') + phu + ', ' + day);
    if (co(' mdf ')) kq.push('Ván MDF ' + (co(' mdf an cuong ') ? 'An Cường' : 'Thái Lan chống ẩm') + phu + ', ' + day);
  }
  if (kq.length && /hau (day )?6 ?mm /.test(mt)) kq.push('Ván MDF hậu 6mm phủ Melamine');
  if (kq.length && (co(' aluminium ') || co(' alu '))) kq.push('Tấm Alu làm hậu');
  return kq;
}

/** Từ dữ liệu nhập liệu -> các dòng vật tư + bảng đối chiếu + lời nhắc. */
function VT_boc(nl, quyTac) {
  const vt = {}, thuTu = [], doiChieu = [], hangMuc = [], nhac = [], daCo = {};
  const them = function (ma, nhom, ten, dvt, ncc, sl, phong, ghi, chia) {
    if (!vt[ma]) { vt[ma] = { ma: ma, nhom: nhom, ten: ten, dvt: dvt, ncc: ncc, sl: null, ghi: ghi || '', chia: chia || [] }; thuTu.push(ma); }
    const v = vt[ma];
    if (sl !== null) v.sl = (v.sl || 0) + sl;
  };
  nl.phong.forEach(function (p) {
    const dau = VT_chuan(p.ten) + JSON.stringify(p.dong.map(function (d) { return [d.ten, d.hangMuc, d.mieuTa, d.dai, d.sau, d.cao, d.sl]; }));
    if (p.dong.length && daCo[dau]) {
      nhac.push('"' + p.ten + '" ở hàng ' + p.hang + ' giống hệt mục ở hàng ' + daCo[dau] + ', script chỉ tính một lần.');
      return;
    }
    daCo[dau] = p.hang;
    if (!p.dong.length) nhac.push('"' + p.ten + '" (hàng ' + p.hang + ') không có dòng nào bên dưới.');
    const lan = {}, thay = {}, dsPhong = { ten: p.ten, dong: [] };
    p.dong.forEach(function (d) {
      const vao = [], khoa = VT_chuan(p.ten) + '|' + VT_chuan(d.ten) + '|' + VT_chuan(d.hangMuc);
      lan[khoa] = (lan[khoa] || 0) + 1;
      const maDong = khoa.replace(/ *\| */g, '|').trim() + '#' + lan[khoa];
      let qt = VT_tim(quyTac, d.hangMuc);
      // Hạng Mục không có trong danh mục: chỉ dò theo tên khi có miêu tả và không phải đồ gỗ tự làm
      if (!qt.length && d.mieuTa && !VT_van(d).length) qt = VT_tim(quyTac, d.ten);
      const boQua = qt.length && qt[0].nhom === 'BO';
      if (!boQua) {
        qt.forEach(function (q) {
          const ten = q.ten || (q.gop ? d.hangMuc.replace(/\s*\n\s*/g, ' ') : d.ten);
          const dvt = q.dvt || d.dvt, sl = q.tuDien ? null : d.sl;
          // Miêu tả có dòng "+) Loại ... mã ..." thì chia đúng theo các loại đó
          const cong = d.mieuTa.split('\n').filter(function (x) { return /^\s*\+\)/.test(x); }).map(function (x) { return x.replace(/^\s*\+\)\s*/, '').trim(); });
          if (q.gop) them(q.nhom + '|' + VT_chuan(ten).trim() + '|' + VT_chuan(dvt).trim(), q.nhom, ten, dvt, q.ncc, sl, p.ten, '', cong.length ? cong : q.chia);
          else them(q.nhom + '|' + maDong + (q.ten ? '|' + VT_chuan(q.ten).trim() : ''), q.nhom, ten, dvt, q.ncc, sl, p.ten, p.ten);
          vao.push(ten);
        });
        // Cánh ghi ở cột "Chất liệu Cánh"
        const c = VT_chuan(d.canh);
        [[' acrylic ', 'Cánh Acrylic'], [' canh kinh ', 'Cánh kính']].forEach(function (x) {
          if (c.indexOf(x[0]) < 0) return;
          const q = VT_tim(quyTac, x[1])[0], ten = x[1] + ' - ' + d.ten;
          them('NGOAI|' + maDong + '|' + VT_chuan(x[1]).trim(), 'NGOAI', ten, 'm2', q ? q.ncc : '', null, p.ten, p.ten);
          vao.push(ten);
        });
        VT_van(d).forEach(function (ten) {
          const q = VT_tim(quyTac, ten, true)[0];
          them('VAN|' + VT_chuan(ten).trim(), 'VAN', ten, q && q.dvt || 'Tấm', q ? q.ncc : '', null, p.ten);
          vao.push(ten);
        });
        if (!vao.length) them('XEM|' + maDong, 'XEM', d.ten + (d.ten === d.hangMuc ? '' : ' (' + d.hangMuc + ')'), d.dvt, '', d.sl, p.ten, p.ten);
        if (d.sl === null) nhac.push('Hàng ' + d.hang + ' (' + p.ten + ', ' + d.ten + ') chưa có số lượng.');
      }
      const h = VT_chuan(d.hangMuc), c2 = VT_chuan(d.canh), m = VT_chuan(d.mieuTa);
      if (h.indexOf(' ban le ') === 0) thay.banLe = 1;
      if (h.indexOf(' ray ') === 0) thay.ray = 1;
      if (h.indexOf(' tay nam ') === 0 || h.indexOf(' num ') === 0) thay.tayNam = 1;
      if (h === ' led ') thay.led = 1;
      if (/ (phu kien|nguon|bo) led /.test(h)) thay.nguon = 1;
      if (/ canh /.test(c2) && !/ khong canh /.test(c2)) thay.canh = 1;
      if (/ ngan keo /.test(m)) thay.nganKeo = 1;
      if (/ tu bep duoi /.test(h)) nl.bepDuoi = 1;
      if (/ tu bep tren /.test(h)) nl.bepTren = 1;
      if (/ gia xoong /.test(h)) nl.xoong = 1;
      if (/ gia bat /.test(h)) nl.bat = 1;
      doiChieu.push([d.ten, d.hangMuc]);
      if (!boQua) dsPhong.dong.push({ ma: maDong, ten: d.ten, chatLieu: VT_chatLieu(d, nl.go), dai: d.dai, sau: d.sau, cao: d.cao, dvt: d.dvt, sl: d.sl });
    });
    if (dsPhong.dong.length) hangMuc.push(dsPhong);
    if (thay.canh && !thay.banLe) nhac.push(p.ten + ': có cánh tủ nhưng không có dòng bản lề.');
    if (thay.nganKeo && !thay.ray) nhac.push(p.ten + ': có ngăn kéo nhưng không có dòng ray.');
    if (thay.banLe && !thay.tayNam) nhac.push(p.ten + ': có bản lề nhưng không có dòng tay nắm.');
    if (thay.led && !thay.nguon) nhac.push(p.ten + ': có Led nhưng không có nguồn / công tắc.');
  });
  if (nl.bepDuoi && !nl.xoong) nhac.push('Có tủ bếp dưới nhưng không có giá xoong nồi.');
  if (nl.bepTren && !nl.bat) nhac.push('Có tủ bếp trên nhưng không có giá bát.');
  if (thuTu.some(function (m) { return m.indexOf('VAN|') === 0; })) {
    const q = VT_tim(quyTac, 'Nẹp dán cạnh', true)[0];
    them('VAN|nep dan canh', 'VAN', 'Nẹp dán cạnh (theo từng mã màu ván)', q && q.dvt || 'Cuộn', q ? q.ncc : '', null, '', 'Báo giá không ghi nẹp, dòng này luôn được thêm');
  }
  return { vatTu: thuTu.map(function (m) { return vt[m]; }), doiChieu: doiChieu, hangMuc: hangMuc, nhac: nhac };
}

/** Hàng là tên nhà cung cấp (hoặc tên phòng): có chữ ở cột A, cột B trống. */
function VT_laTieuDeNhom(r) { const a = r[0]; return typeof a === 'string' && a.trim() !== '' && !/^\d+$/.test(a.trim()) && !String(r[1] == null ? '' : r[1]).trim(); }

/** Đọc lại sheet "Chuẩn bị máy móc" đã có để giữ phần sửa tay. Đọc được cả file tạo bằng bản trước. */
function VT_docCu(bang) {
  const cu = { may: [], vt: [] };
  const banTruoc = bang.some(function (r) { return r[0] === 'STT' && r[2] === 'Theo báo giá'; });
  let may = false, ncc = '';
  bang.forEach(function (r) {
    const a = String(r[0] == null ? '' : r[0]).trim();
    if (VT_laTieuDeNhom(r)) { if (/^[IVX]+\. /.test(a)) { may = /^I\. /.test(a); ncc = ''; } else ncc = a; return; }
    if (a === 'STT' || !String(r[1] == null ? '' : r[1]).trim()) return;
    const x = banTruoc
      ? { ten: r[1], sl: r[3], dvt: r[4], tt: r[6], kt: r[7] === true, ghi: r[8], ma: r[10] || '', bg: VT_so(r[2]), ncc: r[5] || '' }
      : { ten: r[1], sl: r[2], dvt: r[3], tt: r[4], kt: r[5] === true, ghi: r[6], ma: r[7] || '', bg: VT_so(r[8]), ncc: ncc === VT_CHUA_NCC || ncc === VT_XEM ? '' : ncc, tong: r[9] === 'TONG' };
    if (banTruoc) { x.moiGhi = !r[8]; x.tong = /^TỔNG /.test(String(r[1])); }
    if (may) cu.may.push(x); else cu.vt.push(x);
  });
  return cu;
}
/** Danh sách máy móc lấy từ sheet mẫu trong file báo giá (phần I). */
function VT_docMayMoc(bang) {
  const kq = []; let trong = false;
  for (let i = 0; i < bang.length; i++) {
    const a = String(bang[i][0] || '').trim();
    if (/^I\./.test(a)) { trong = true; continue; }
    if (/^II\./.test(a)) break;
    if (trong && a !== 'STT' && String(bang[i][1] || '').trim()) kq.push({ ten: bang[i][1], kt: bang[i][2] === true, ghi: bang[i][3] || '' });
  }
  return kq;
}

/** Phụ kiện có trong sheet mẫu (phần II) mà báo giá không có dòng nào. */
function VT_thieuSoVoiMau(bang, doiChieu) {
  const khoa = ['ban le noi canh', 'ray cua lua', 'tay nang', 'piston', 'gia dao thot', 'thung gao', 'dem dau giuong', 'guong', 'don', 'led', 'ban le', 'ray'];
  const co = doiChieu.map(function (d) { return VT_chuan(d[0] + ' ' + d[1]); }).join('|');
  const thieu = []; let trong = false;
  bang.forEach(function (r) {
    const a = String(r[0] || '').trim(), ten = String(r[1] || '').trim();
    if (/^[IVX]+\./.test(a)) { trong = /phu kien/.test(VT_chuan(a)); return; }
    if (!trong || a === 'STT' || !ten) return;
    const k = khoa.filter(function (x) { return VT_chuan(ten).indexOf(' ' + x + ' ') >= 0; })[0];
    if (k && co.indexOf(' ' + k + ' ') < 0) thieu.push(ten);
  });
  return thieu.length ? ['Có trong danh sách phụ kiện mẫu nhưng báo giá không ghi, xem công trình có cần không: ' + thieu.join(', ') + '.'] : [];
}

/** Ghép danh sách mới với phần đã sửa tay -> các dòng ghi ra sheet, gom theo nhà cung cấp. */
function VT_ghep(vatTu, cu, mayMoc) {
  const dong = [], loai = [], nhac = [], canhBao = [], nhom = {}, thuTuNhom = [], theoMa = {}, dung = {};
  const trong = function (v) { return v === '' || v === null || v === undefined; };
  (cu ? cu.vt : []).forEach(function (c) { if (c.ma) theoMa[c.ma] = c; });
  const xep = function (ten, x) { if (!nhom[ten]) { nhom[ten] = []; thuTuNhom.push(ten); } nhom[ten].push(x); };
  const nhomCua = function (x, laXem) { return x.ncc || (laXem ? VT_XEM : VT_CHUA_NCC); };
  const giu = function (x) {                 // chép phần sửa tay từ dòng cũ sang dòng mới
    const c = theoMa[x.ma]; dung[x.ma] = 1;
    if (!c) return x;
    const daDat = c.tt === 'Đã đặt' || c.tt === 'Đã về', suaTay = !trong(c.sl) && c.sl !== c.bg;
    if (suaTay || (daDat && !trong(c.sl))) x.sl = c.sl;
    if (daDat && x.bg !== null && VT_so(x.sl) !== null && x.sl < x.bg) {
      x.canhBao = '"' + c.tt + '" ' + VT_hienSo(x.sl) + ' nhưng báo giá cần ' + VT_hienSo(x.bg);
      nhac.push(x.ten + ': ' + x.canhBao + '.');
    } else if (suaTay && x.bg !== null && c.bg !== null && x.bg !== c.bg) {
      x.canhBao = 'Báo giá đổi từ ' + VT_hienSo(c.bg) + ' thành ' + VT_hienSo(x.bg) + ', số lượng sửa tay được giữ';
      nhac.push(x.ten + ': ' + x.canhBao + '.');
    }
    x.ncc = c.ncc; x.tt = c.tt || x.tt; x.kt = c.kt; if (!c.moiGhi) x.ghi = c.ghi;
    return x;
  };
  vatTu.forEach(function (v) {
    const bg = v.sl === null ? null : VT_tron(v.sl), xem = v.nhom === 'XEM';
    if (v.chia.length > 1) {
      const c = theoMa[v.ma]; dung[v.ma] = 1;
      const con = v.chia.map(function (t) {
        return giu({ ten: v.ten.indexOf('Hafele') >= 0 ? t : v.ten + ' - ' + t, sl: '', dvt: v.dvt, tt: 'Chưa đặt', kt: false, ghi: '', ma: v.ma + '|' + VT_chuan(t).trim(), bg: null, ncc: v.ncc });
      });
      if (c && c.bg !== null && c.bg !== bg) nhac.push(v.ten + ': tổng trong báo giá đổi từ ' + VT_hienSo(c.bg) + ' thành ' + (bg === null ? 'trống' : VT_hienSo(bg)) + ', cần chia lại các loại.');
      xep(nhomCua(con[0]), { ten: 'TỔNG ' + v.ten + ' (theo báo giá)', sl: bg === null ? '' : bg, dvt: v.dvt, kt: '', ghi: c ? c.ghi : '', ma: v.ma, bg: bg, tong: true });
      con.forEach(function (x) { xep(nhomCua(x), x); });
    } else {
      const x = giu({ ten: v.ten, sl: bg === null ? '' : bg, dvt: v.dvt, tt: 'Chưa đặt', kt: false, ghi: v.ghi, ma: v.ma, bg: bg, ncc: v.ncc });
      xep(nhomCua(x, xem), x);
    }
  });
  (cu ? cu.vt : []).forEach(function (c) {
    if (c.ma && dung[c.ma]) return;
    if (c.ma) {                              // hạng mục đã rút khỏi báo giá
      if (c.tong || !((c.tt && c.tt !== 'Chưa đặt') || c.kt || (!trong(c.sl) && c.sl !== c.bg))) return;
      if (String(c.ghi).indexOf('KHÔNG CÒN') < 0) c.ghi = 'KHÔNG CÒN TRONG BÁO GIÁ. ' + (c.ghi || '');
      nhac.push(c.ten + ': không còn trong báo giá nhưng đã đặt hoặc đã sửa tay, nên vẫn giữ lại.');
    }
    c.tt = c.tt || 'Chưa đặt';
    xep(nhomCua(c), c);
  });
  const day = function (r, l) { while (r.length < VT_COT.length) r.push(''); dong.push(r); loai.push(l); };
  day([VT_MUC_MAY], 'MUC'); day(['STT', 'Tên máy móc', '', '', '', 'Kiểm tra', 'Ghi chú'], 'TIEUDE');
  (cu && cu.may.length ? cu.may : mayMoc).forEach(function (m, i) { day([i + 1, m.ten, '', '', '', m.kt, m.ghi], 'MAY'); });
  day([], 'TRONG'); day([VT_MUC_VT], 'MUC'); day(VT_COT.slice(0, VT_SO_COT_HIEN), 'TIEUDE');
  const cuoi = [VT_CHUA_NCC, VT_XEM];
  thuTuNhom.filter(function (n) { return cuoi.indexOf(n) < 0; }).concat(cuoi.filter(function (n) { return nhom[n]; })).forEach(function (n) {
    day([n], 'NCC');
    let stt = 0;
    nhom[n].forEach(function (x) {
      const h = dong.length + 1, s = 'SUMIF(H$1:H;H' + h + '&"|*";C$1:C)';
      const tt = x.tong ? '=IF(ROUND(C' + h + '-' + s + ';2)=0;"Đã chia đủ";"Còn phải chia "&ROUND(C' + h + '-' + s + ';2))' : x.tt;
      day([++stt, x.ten, x.sl, x.dvt, tt, x.kt, x.ghi, x.ma, x.bg === null || x.bg === undefined ? '' : x.bg, x.tong ? 'TONG' : ''], x.tong ? 'TONG' : 'VT');
      if (x.canhBao) canhBao.push([h, x.canhBao]);
    });
  });
  return { dong: dong, loai: loai, nhac: nhac, canhBao: canhBao };
}

/** Đọc lại sheet "Danh sách hạng mục" để giữ mã màu, ghi chú, chất liệu đã sửa. */
function VT_docHangMucCu(bang) {
  const cu = []; let phong = '';
  bang.forEach(function (r) {
    if (r[0] === 'STT') return;
    if (VT_laTieuDeNhom(r)) { phong = String(r[0]).trim(); return; }
    if (String(r[1] == null ? '' : r[1]).trim()) cu.push({ phong: phong, r: r.slice(0, VT_COT_HM.length), ma: r[10] || '' });
  });
  return cu;
}
function VT_ghepHangMuc(hangMuc, cu) {
  const dong = [VT_COT_HM.slice()], loai = ['TIEUDE'], theoMa = {}, dung = {}, n = function (v) { return v === null ? '' : VT_tron(v); };
  const day = function (r, l) { while (r.length < VT_COT_HM.length) r.push(''); dong.push(r); loai.push(l); };
  cu.forEach(function (c) { if (c.ma) theoMa[c.ma] = c.r; else c.tay = true; });
  hangMuc.forEach(function (p) {
    day([p.ten], 'PHONG'); let stt = 0;
    p.dong.forEach(function (d) {
      const c = theoMa[d.ma]; dung[d.ma] = 1;
      day([++stt, d.ten, c && c[2] !== c[11] ? c[2] : d.chatLieu, c ? c[3] : '', n(d.dai), n(d.sau), n(d.cao), d.dvt, n(d.sl), c ? c[9] : '', d.ma, d.chatLieu], 'HM');
    });
    cu.filter(function (c) { return c.tay && c.phong === p.ten; }).forEach(function (c) { c.xong = true; c.r[0] = ++stt; day(c.r, 'HM'); });
  });
  // Dòng tự thêm ở phòng không còn, và dòng đã rút khỏi báo giá nhưng có mã màu / ghi chú
  const con = cu.filter(function (c) { return c.tay ? !c.xong : !dung[c.ma] && (c.r[3] !== '' || c.r[9] !== ''); });
  if (con.length) { day(['Không còn trong báo giá'], 'PHONG'); con.forEach(function (c, i) { c.r[0] = i + 1; day(c.r, 'HM'); }); }
  return { dong: dong, loai: loai };
}

/* ===================== PHẦN GHI RA GOOGLE SHEET ===================== */

function VT_docDanhMuc() {
  const sh = getSpreadsheet().getSheetByName(VT_CONFIG.SHEET_DANH_MUC);
  if (sh && sh.getLastRow() > 1) return { bang: sh.getRange(2, 1, sh.getLastRow() - 1, VT_DANH_MUC_COT.length).getValues(), nguon: 'sheet ' + VT_CONFIG.SHEET_DANH_MUC };
  return { bang: VT_DANH_MUC, nguon: 'danh mục có sẵn trong mã' };
}

/** Chạy MỘT LẦN trong trình soạn mã: tạo sheet DanhMucVatTu để sửa từ khoá, nhà cung cấp mặc định. Có rồi thì không đụng vào. */
function taoSheetDanhMucVatTu() {
  const ss = getSpreadsheet();
  if (ss.getSheetByName(VT_CONFIG.SHEET_DANH_MUC)) { Logger.log('Đã có sheet ' + VT_CONFIG.SHEET_DANH_MUC + ', không thay đổi gì.'); return; }
  const sh = ss.insertSheet(VT_CONFIG.SHEET_DANH_MUC, ss.getSheets().length);
  sh.getRange(1, 1, 1, VT_DANH_MUC_COT.length).setValues([VT_DANH_MUC_COT]).setFontWeight('bold').setBackground('#d9ead3').setWrap(true);
  sh.getRange(2, 1, VT_DANH_MUC.length, VT_DANH_MUC_COT.length).setValues(VT_DANH_MUC);
  sh.setFrozenRows(1); sh.setColumnWidth(1, 320); sh.setColumnWidth(3, 230); sh.setColumnWidth(5, 200);
  Logger.log('Đã tạo sheet ' + VT_CONFIG.SHEET_DANH_MUC + ' trong ' + ss.getName());
}

function VT_idTuLink(link) {
  const m = String(link || '').match(/\/d\/([\w-]{20,})/) || String(link || '').match(/[?&]id=([\w-]{20,})/);
  return m ? m[1] : '';
}

function VT_thuMuc() {
  if (VT_CONFIG.THU_MUC_ID) return DriveApp.getFolderById(VT_CONFIG.THU_MUC_ID);
  for (let i = 0; i < VT_CONFIG.THU_MUC_TEN.length; i++) {
    const it = DriveApp.getFoldersByName(VT_CONFIG.THU_MUC_TEN[i]);
    while (it.hasNext()) { const f = it.next(); if (!f.isTrashed()) return f; }
  }
  const ten = VT_CONFIG.THU_MUC_TEN[VT_CONFIG.THU_MUC_TEN.length - 1];
  const cha = DriveApp.getFileById(getSpreadsheet().getId()).getParents();
  return cha.hasNext() ? cha.next().createFolder(ten) : DriveApp.createFolder(ten);
}

/** Mở file đã tạo trước đó theo link lưu ở sheet CongTrinh, chưa có hoặc đã xoá thì tạo file mới. */
function VT_moFileDich(linkCu, ten) {
  const id = VT_idTuLink(linkCu);
  if (id) {
    let f = null;
    try { f = DriveApp.getFileById(id); } catch (e) { throw new Error('Không mở được file Thông tin công trình đã tạo trước đó: ' + linkCu); }
    if (!f.isTrashed()) return { ss: SpreadsheetApp.openById(id), moi: false };
  }
  const thuMuc = VT_thuMuc(), ss = SpreadsheetApp.create(ten);
  DriveApp.getFileById(ss.getId()).moveTo(thuMuc);
  return { ss: ss, moi: true };
}

function VT_sheet(ss, ten) { return ss.getSheetByName(ten) || ss.insertSheet(ten, ss.getSheets().length); }

function VT_to(sh, kq, mauLoai, cotChu) {
  const n = kq.dong.length, w = kq.dong[0].length, mau = [], dam = [], xuong = [];
  sh.clear(); sh.clearNotes(); sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
  if (sh.getMaxRows() < n + 20) sh.insertRowsAfter(sh.getMaxRows(), n + 20 - sh.getMaxRows());
  kq.loai.forEach(function (l) {
    const m = mauLoai[l] || null;
    mau.push(Array(w).fill(m)); dam.push(Array(w).fill(m ? 'bold' : 'normal'));
    xuong.push(Array(w).fill(l !== 'MUC' && l !== 'NCC' && l !== 'PHONG'));   // tiêu đề nhóm để tràn sang phải
  });
  if (cotChu) sh.getRange(1, cotChu, sh.getMaxRows(), 1).setNumberFormat('@');   // đặt trước khi ghi để giữ số 0 ở đầu mã màu
  sh.getRange(1, 1, n, w).setValues(kq.dong).setVerticalAlignment('top').setWraps(xuong).setBackgrounds(mau).setFontWeights(dam);
  sh.getRange(1, 1, n, 1).setHorizontalAlignment('left');
}
const VT_CT_NCC = '=ARRAYFORMULA(IFERROR(LOOKUP(ROW(A1:A);ROW(A1:A)/IF((A1:A<>"")*(B1:B="")*NOT(ISNUMBER(A1:A));1;0);A1:A);""))';
const VT_CT_THEO_NCC = '=IFERROR(LET(d;QUERY(\'Chuẩn bị máy móc\'!A1:K;"select K,B,sum(C),D,E where K is not null and K <> \'\' and not K starts with \'I. \' and not K starts with \'II. \' and B is not null and B <> \'\' and (J is null or J <> \'TONG\') group by K,B,D,E order by K,B label sum(C) \'\'";0);n;CHOOSECOLS(d;1);HSTACK(MAP(SEQUENCE(ROWS(n));LAMBDA(i;IF(i=1;INDEX(n;1);IF(INDEX(n;i)=INDEX(n;i-1);"";INDEX(n;i)))));CHOOSECOLS(d;2;3;4;5)));"Chưa có vật tư")';

function VT_ghiChinh(sh, kq) {
  VT_to(sh, kq, { MUC: '#6aa84f', TIEUDE: '#d9ead3', NCC: '#cfe2f3', TONG: '#fff2cc' });
  const n = kq.dong.length, w = VT_COT.length;
  sh.getRange(1, 3, n, 1).setNumberFormat('General');
  const chon = SpreadsheetApp.newDataValidation().requireValueInList(VT_CONFIG.TRANG_THAI, true).setAllowInvalid(false).build();
  let i = 0;                                 // gom các hàng liền nhau để ghi nhanh
  while (i < n) {
    let j = i; while (j + 1 < n && kq.loai[j + 1] === kq.loai[i]) j++;
    if (kq.loai[i] === 'VT' || kq.loai[i] === 'MAY') sh.getRange(i + 1, 6, j - i + 1, 1).insertCheckboxes();
    if (kq.loai[i] === 'VT') sh.getRange(i + 1, 5, j - i + 1, 1).setDataValidation(chon);
    i = j + 1;
  }
  kq.canhBao.forEach(function (c) { sh.getRange(c[0], 3).setNote(c[1]).setBackground('#f4cccc'); });
  sh.getRange(1, w).setFormula(VT_CT_NCC);
  sh.showColumns(1, w);
  [45, 360, 105, 60, 150, 75, 260].forEach(function (x, c) { sh.setColumnWidth(c + 1, x); });
  sh.hideColumns(VT_SO_COT_HIEN + 1, w - VT_SO_COT_HIEN);
}
function VT_ghiNCC(ss) {
  const sh = VT_sheet(ss, VT_CONFIG.SHEET_NCC); sh.clear();
  sh.getRange(1, 1, 1, 5).setValues([['Nhà cung cấp', 'Vật tư', 'Số lượng đặt', 'ĐVT', 'Trạng thái']]).setFontWeight('bold').setBackground('#d9ead3');
  sh.getRange(2, 1).setFormula(VT_CT_THEO_NCC);
  sh.getRange(2, 1, sh.getMaxRows() - 1, 1).setFontWeight('bold');
  sh.getRange(2, 3, sh.getMaxRows() - 1, 1).setNumberFormat('General');
  sh.setConditionalFormatRules([SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$A2<>""').setBackground('#cfe2f3').setRanges([sh.getRange(2, 1, sh.getMaxRows() - 1, 5)]).build()]);
  sh.setFrozenRows(1); [230, 380, 110, 70, 130].forEach(function (x, c) { sh.setColumnWidth(c + 1, x); });
  if (sh.getMaxColumns() >= 6) { sh.setColumnWidth(6, 100); }
}
function VT_ghiHangMuc(ss, hangMuc, moi) {
  const co = ss.getSheetByName(VT_CONFIG.SHEET_HANG_MUC), sh = co || VT_sheet(ss, VT_CONFIG.SHEET_HANG_MUC);
  const kq = VT_ghepHangMuc(hangMuc, co && !moi && co.getLastRow() ? VT_docHangMucCu(co.getDataRange().getValues()) : []);
  VT_to(sh, kq, { TIEUDE: '#d9ead3', PHONG: '#cfe2f3' }, 4);
  sh.getRange(1, 5, kq.dong.length, 3).setNumberFormat('0.00'); sh.getRange(1, 9, kq.dong.length, 1).setNumberFormat('General');
  sh.setFrozenRows(1); sh.showColumns(1, VT_COT_HM.length);
  [45, 280, 300, 150, 60, 80, 60, 60, 80, 220].forEach(function (x, c) { sh.setColumnWidth(c + 1, x); });
  sh.hideColumns(11, 2);
}

/**
 * Tạo hoặc cập nhật file cho một công trình.
 * Trả về { url, moi, nhac, vatTu }, vatTu là các dòng của sheet "Theo nhà cung cấp" (chưa gộp).
 */
function VT_taoFile(tenCongTrinh, linkBaoGia, linkCu) {
  const id = VT_idTuLink(linkBaoGia);
  if (!id) throw new Error('Link báo giá không phải link Google Sheet.');
  let nguon = null;
  try { nguon = SpreadsheetApp.openById(id); } catch (e) {
    throw new Error('Không mở được file báo giá. Hãy chia sẻ file báo giá cho tài khoản Google đang chạy hệ thống, và kiểm tra đó là Google Sheet chứ không phải file Excel.');
  }
  const shNL = nguon.getSheetByName(VT_CONFIG.SHEET_NHAP_LIEU);
  if (!shNL) throw new Error('File báo giá không có sheet "' + VT_CONFIG.SHEET_NHAP_LIEU + '".');
  const nl = VT_docNhapLieu(shNL.getRange(1, 1, Math.max(shNL.getLastRow(), 1), 16).getValues());
  if (!nl.phong.length) throw new Error('Sheet Nhập liệu của báo giá chưa có hạng mục nào.');
  const boc = VT_boc(nl, VT_quyTac(VT_docDanhMuc().bang));
  const shMau = nguon.getSheetByName(VT_CONFIG.SHEET_MAY_MOC), mau = shMau ? shMau.getDataRange().getValues() : null;

  const dich = VT_moFileDich(linkCu, '[MTG] Thông tin công trình - ' + tenCongTrinh);
  let kq = null;
  try {
    let sh = dich.ss.getSheetByName(VT_CONFIG.SHEET_MAY_MOC), cu = null;
    if (sh && !dich.moi) cu = VT_docCu(sh.getDataRange().getValues());
    if (!sh) sh = dich.moi ? dich.ss.getSheets()[0].setName(VT_CONFIG.SHEET_MAY_MOC) : dich.ss.insertSheet(VT_CONFIG.SHEET_MAY_MOC, 0);
    if (dich.moi) dich.ss.setSpreadsheetLocale('vi_VN');
    kq = VT_ghep(boc.vatTu, cu, mau ? VT_docMayMoc(mau) : []);
    VT_ghiChinh(sh, kq);
    VT_ghiNCC(dich.ss);
    VT_ghiHangMuc(dich.ss, boc.hangMuc, dich.moi);
    const boCu = dich.ss.getSheetByName(VT_CONFIG.SHEET_CU);
    if (boCu) dich.ss.deleteSheet(boCu);
    SpreadsheetApp.flush();
  } catch (e) {
    // Ghi dở thì bỏ file vừa tạo, để lần sau không bị thừa file trống
    if (dich.moi) DriveApp.getFileById(dich.ss.getId()).setTrashed(true);
    throw e;
  }

  const vatTu = [];
  let ncc = '';
  kq.dong.forEach(function (r, i) {
    if (kq.loai[i] === 'NCC') ncc = r[0];
    if (kq.loai[i] === 'VT') vatTu.push({ ncc: ncc, ten: String(r[1]), trangThai: r[4], nhom: String(r[7]).split('|')[0] });
  });
  return {
    url: dich.ss.getUrl(), moi: dich.moi, vatTu: vatTu,
    nhac: kq.nhac.concat(boc.nhac, mau ? VT_thieuSoVoiMau(mau, boc.doiChieu) : [])
  };
}
