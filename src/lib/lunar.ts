// Âm lịch Việt Nam. Thuật toán của Hồ Ngọc Đức (https://www.informatik.uni-leipzig.de/~duc/amlich/),
// tính theo múi giờ GMT+7.

const TZ = 7;
const PI = Math.PI;
const INT = Math.floor;

export const CAN = ["Giáp", "Ất", "Bính", "Đinh", "Mậu", "Kỷ", "Canh", "Tân", "Nhâm", "Quý"];
export const CHI = ["Tý", "Sửu", "Dần", "Mão", "Thìn", "Tỵ", "Ngọ", "Mùi", "Thân", "Dậu", "Tuất", "Hợi"];

// 24 tiết khí, bắt đầu từ kinh độ mặt trời 0° (Xuân phân), mỗi tiết 15°.
export const TIET_KHI = [
  "Xuân phân", "Thanh minh", "Cốc vũ", "Lập hạ", "Tiểu mãn", "Mang chủng",
  "Hạ chí", "Tiểu thử", "Đại thử", "Lập thu", "Xử thử", "Bạch lộ",
  "Thu phân", "Hàn lộ", "Sương giáng", "Lập đông", "Tiểu tuyết", "Đại tuyết",
  "Đông chí", "Tiểu hàn", "Đại hàn", "Lập xuân", "Vũ thủy", "Kinh trập",
];

export function jdFromDate(dd: number, mm: number, yy: number): number {
  const a = INT((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045;
  if (jd < 2299161) jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
  return jd;
}

export function jdToDate(jd: number): [number, number, number] {
  let b: number, c: number;
  if (jd > 2299160) {
    const a = jd + 32044;
    b = INT((4 * a + 3) / 146097);
    c = a - INT((b * 146097) / 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = INT((4 * c + 3) / 1461);
  const e = c - INT((1461 * d) / 4);
  const m = INT((5 * e + 2) / 153);
  const day = e - INT((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * INT(m / 10);
  const year = b * 100 + d - 4800 + INT(m / 10);
  return [day, month, year];
}

function newMoon(k: number): number {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat =
    T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return Jd1 + C1 - deltat;
}

/** Kinh độ mặt trời (radian, 0..2π) tại thời điểm jdn. */
function sunLongitude(jdn: number): number {
  const T = (jdn - 2451545.0) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL = DL + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L = L - PI * 2 * INT(L / (PI * 2));
  return L;
}

/** Cung hoàng đạo (0..11, mỗi cung 30°) lúc 0h giờ địa phương của ngày. */
function getSunLongitude(dayNumber: number): number {
  return INT((sunLongitude(dayNumber - 0.5 - TZ / 24) / PI) * 6);
}

function getNewMoonDay(k: number): number {
  return INT(newMoon(k) + 0.5 + TZ / 24);
}

function getLunarMonth11(yy: number): number {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = INT(off / 29.530588853);
  let nm = getNewMoonDay(k);
  if (getSunLongitude(nm) >= 9) nm = getNewMoonDay(k - 1);
  return nm;
}

function getLeapMonthOffset(a11: number): number {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last: number;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i));
  do {
    last = arc;
    i++;
    arc = getSunLongitude(getNewMoonDay(k + i));
  } while (arc !== last && i < 14);
  return i - 1;
}

export interface LunarDate {
  day: number;
  month: number;
  year: number;
  leap: boolean;
  jd: number;
}

export function solarToLunar(dd: number, mm: number, yy: number): LunarDate {
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1);
  if (monthStart > dayNumber) monthStart = getNewMoonDay(k);
  let a11 = getLunarMonth11(yy);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = INT((monthStart - a11) / 29);
  let leap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) leap = true;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
  return { day: lunarDay, month: lunarMonth, year: lunarYear, leap, jd: dayNumber };
}

/** Âm lịch → dương lịch. Trả về null nếu tháng nhuận không tồn tại trong năm đó. */
export function lunarToSolar(
  lunarDay: number,
  lunarMonth: number,
  lunarYear: number,
  leap = false,
): [number, number, number] | null {
  let a11: number, b11: number;
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1);
    b11 = getLunarMonth11(lunarYear);
  } else {
    a11 = getLunarMonth11(lunarYear);
    b11 = getLunarMonth11(lunarYear + 1);
  }
  const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (leap && lunarMonth !== leapMonth) return null;
    if (leap || off >= leapOff) off += 1;
  } else if (leap) {
    return null;
  }
  const monthStart = getNewMoonDay(k + off);
  return jdToDate(monthStart + lunarDay - 1);
}

// ---------- Can chi ----------

export const canChiDay = (jd: number) => `${CAN[(jd + 9) % 10]} ${CHI[(jd + 1) % 12]}`;
export const canChiMonth = (m: number, y: number) => `${CAN[(y * 12 + m + 3) % 10]} ${CHI[(m + 1) % 12]}`;
export const canChiYear = (y: number) => `${CAN[(y + 6) % 10]} ${CHI[(y + 8) % 12]}`;

// ---------- Giờ hoàng đạo ----------

// Mỗi chuỗi: 12 giờ từ Tý đến Hợi, '1' = hoàng đạo. Ngày Tý/Ngọ dùng chung, Sửu/Mùi dùng chung...
const GIO_HD = ["110100101100", "001101001011", "110011010010", "101100110100", "001011001101", "010010110011"];

export interface GioHoangDao {
  chi: string;
  range: string;
}

export function gioHoangDao(jd: number): GioHoangDao[] {
  const pattern = GIO_HD[((jd + 1) % 12) % 6];
  const out: GioHoangDao[] = [];
  for (let i = 0; i < 12; i++) {
    if (pattern[i] === "1") {
      const start = (i * 2 + 23) % 24;
      const end = (i * 2 + 1) % 24;
      out.push({ chi: CHI[i], range: `${start}h–${end}h` });
    }
  }
  return out;
}

// ---------- Ngày hoàng đạo / hắc đạo (12 thần trực nhật) ----------

const THAN = [
  { name: "Thanh Long", good: true },
  { name: "Minh Đường", good: true },
  { name: "Thiên Hình", good: false },
  { name: "Chu Tước", good: false },
  { name: "Kim Quỹ", good: true },
  { name: "Kim Đường", good: true },
  { name: "Bạch Hổ", good: false },
  { name: "Ngọc Đường", good: true },
  { name: "Thiên Lao", good: false },
  { name: "Huyền Vũ", good: false },
  { name: "Tư Mệnh", good: true },
  { name: "Câu Trận", good: false },
];

/** Thanh Long khởi ở Tý (tháng 1, 7), Dần (2, 8), Thìn (3, 9)... rồi đi thuận theo chi của ngày. */
export function thanTrucNhat(lunarMonth: number, jd: number) {
  const start = ((lunarMonth - 1) % 6) * 2;
  const dayChi = (jd + 1) % 12;
  return THAN[(dayChi - start + 12) % 12];
}

// ---------- Tiết khí ----------

function tietKhiIndexAt(jd: number): number {
  return INT((sunLongitude(jd - 0.5 - TZ / 24) / PI) * 12);
}

/** Tiết khí hiện tại, và có phải ngày bắt đầu tiết không. */
export function tietKhi(jd: number): { name: string; isStart: boolean } {
  const today = tietKhiIndexAt(jd);
  const tomorrow = tietKhiIndexAt(jd + 1);
  return today !== tomorrow ? { name: TIET_KHI[tomorrow], isStart: true } : { name: TIET_KHI[today], isStart: false };
}

// ---------- Ngày kỵ ----------

const TAM_NUONG = [3, 7, 13, 18, 22, 27];
const NGUYET_KY = [5, 14, 23];

export function ngayKy(lunarDay: number): string[] {
  const out: string[] = [];
  if (TAM_NUONG.includes(lunarDay)) out.push("Tam nương");
  if (NGUYET_KY.includes(lunarDay)) out.push("Nguyệt kỵ");
  return out;
}

/** Tuổi xung với ngày: chi đối xung (cách 6). */
export function tuoiXung(jd: number): string {
  return CHI[((jd + 1) % 12 + 6) % 12];
}

// ---------- Ngày lễ ----------

const SOLAR_HOLIDAYS: Record<string, string> = {
  "1/1": "Tết Dương lịch",
  "3/2": "Thành lập Đảng CSVN",
  "14/2": "Lễ Tình nhân",
  "8/3": "Quốc tế Phụ nữ",
  "30/4": "Giải phóng miền Nam",
  "1/5": "Quốc tế Lao động",
  "19/5": "Ngày sinh Chủ tịch Hồ Chí Minh",
  "1/6": "Quốc tế Thiếu nhi",
  "27/7": "Thương binh Liệt sĩ",
  "2/9": "Quốc khánh",
  "20/10": "Phụ nữ Việt Nam",
  "20/11": "Nhà giáo Việt Nam",
  "22/12": "Quân đội Nhân dân Việt Nam",
  "24/12": "Đêm Giáng sinh",
  "25/12": "Giáng sinh",
};

const LUNAR_HOLIDAYS: Record<string, string> = {
  "1/1": "Tết Nguyên Đán",
  "2/1": "Mùng 2 Tết",
  "3/1": "Mùng 3 Tết",
  "15/1": "Tết Nguyên Tiêu",
  "3/3": "Tết Hàn Thực",
  "10/3": "Giỗ Tổ Hùng Vương",
  "15/4": "Lễ Phật Đản",
  "5/5": "Tết Đoan Ngọ",
  "15/7": "Lễ Vu Lan",
  "15/8": "Tết Trung Thu",
  "9/9": "Tết Trùng Cửu",
  "23/12": "Ông Công Ông Táo",
};

export function holidays(dd: number, mm: number, lunar: LunarDate): string[] {
  const out: string[] = [];
  const s = SOLAR_HOLIDAYS[`${dd}/${mm}`];
  if (s) out.push(s);
  if (!lunar.leap) {
    const l = LUNAR_HOLIDAYS[`${lunar.day}/${lunar.month}`];
    if (l) out.push(l);
    if (lunar.month === 12) {
      // Giao thừa: ngày cuối tháng Chạp (hôm sau là mùng 1 Tết).
      const [nd, nm, ny] = jdToDate(lunar.jd + 1);
      const next = solarToLunar(nd, nm, ny);
      if (next.day === 1 && next.month === 1) out.push("Giao thừa");
    }
  }
  return out;
}

// ---------- Tổng hợp thông tin một ngày ----------

export interface DayInfo {
  solar: { day: number; month: number; year: number; weekday: number };
  lunar: LunarDate;
  canChi: { day: string; month: string; year: string };
  than: { name: string; good: boolean };
  gioHoangDao: GioHoangDao[];
  tietKhi: { name: string; isStart: boolean };
  ngayKy: string[];
  tuoiXung: string;
  holidays: string[];
}

export function getDayInfo(dd: number, mm: number, yy: number): DayInfo {
  const lunar = solarToLunar(dd, mm, yy);
  return {
    solar: { day: dd, month: mm, year: yy, weekday: (lunar.jd + 1) % 7 },
    lunar,
    canChi: {
      day: canChiDay(lunar.jd),
      month: canChiMonth(lunar.month, lunar.year),
      year: canChiYear(lunar.year),
    },
    than: thanTrucNhat(lunar.month, lunar.jd),
    gioHoangDao: gioHoangDao(lunar.jd),
    tietKhi: tietKhi(lunar.jd),
    ngayKy: ngayKy(lunar.day),
    tuoiXung: tuoiXung(lunar.jd),
    holidays: holidays(dd, mm, lunar),
  };
}

export const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];
