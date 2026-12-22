const SPREADSHEET_ID = '1FVsNFKoAMweO9yjb5eF_D88BV9Er7tN7NfUQPTT0RNc';
const ORDER_INVOICE_FOLDER_ID ='1ZxEcAbPOIm-wRLKOEcZr4pt6lV9uZ8Zt';
const SHEET_PROJECTS = 'CongTrinh';
const TIMEZONE = 'Asia/Ho_Chi_Minh';
const SHEET_SUPPLIERS = 'NhaCungCap';
const SHEET_ORDER_CATEGORIES = 'NhomHangHoa';
const EXPENSE_PREFIX = 'KhoanChi_';
const SHEET_KHACH_HANG = 'KhachHang';
const INCOME_PREFIX = 'KhoanThu_';
const SHEET_ACCOUNTS = 'TaiKhoan';
const SHEET_TRANSFERS = 'Transfers';
const SHEET_ORDERS = 'DonHang_2026';

const ORDER_HEADERS = [
  'id',
  'NgayDat',
  'NgayNhan',
  'ThangDat',
  'NhaCungCap',
  'NoiDung',
  'GiaTri',
  'CongTrinh',
  'PhanLoai',
  'LinkHoaDoan',
  'NguoiNhap',
  'NgayNhap'
];

const CUSTOMER_HEADERS = [
  'ID',
  'TenKH',
  'DiaChi',
  'SDT',
  'NgheNghiep',
  'TheLoai'
];

const PROJECT_HEADERS = [
  'project_id',
  'project_name',
  'status',
  'KhachHang',
  'DiaChi',
  'MapLink',
  'QuoteLink',
  'TongGiaTri',
  'NguoiTao',
  'NgayTao'
];

const TRANSFER_HEADERS = [
  'id',
  'from_account',
  'to_account',
  'amount',
  'transfer_date',
  'month_year',
  'note',
  'created_by',
  'created_at'
];

const INCOME_HEADERS = [
  'id',
  'NguoiChuyen',
  'GiaTri',
  'NgayNhan',
  'ThangNhan',
  'CongTrinh',
  'TaiKhoanNhan',
  'GhiChu',
  'NguoiNhap',
  'NgayNhap'
];

const EXPENSE_HEADERS = [
  'id',
  'NgayChi',
  'ThangChi',
  'NoiDung',
  'MucChi',
  'NguoiNhan',
  'TaiKhoanChi',
  'NguoiNhap',
  'NgayNhap'
];

const SHEET_DEBTS_SUPPLIER_COLS = [
  'ID',
  'TenNhaCungCap',
  'DiaChi',
  'TheLoai',
  'TongDonHang',
  'TongThanhToan',
  'ConLai'
];

const SHEET_DEBTS_CUSTOMER_COLS = [
  'ID',
  'TenKH',
  'DiaChi',
  'SDT',
  'NgheNghiep',
  'TheLoai',
  'GiaTriTongCongTrinh',
  'TongThanhToan',
  'ConLai'
];


