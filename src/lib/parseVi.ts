// Phân tích câu tiếng Việt (gõ hoặc đọc chính tả) thành lịch hẹn. Chạy hoàn toàn trên máy.
// Ví dụ: "Khám răng 3 giờ chiều thứ sáu tuần sau tại nha khoa Kim, nhắc trước 1 tiếng"

import { lunarToSolar, solarToLunar } from "./lunar.ts";
import { pad, toISO } from "./date.ts";

export interface ParsedAppointment {
  title: string;
  date: string | null;
  /** false = câu không nói ngày, `date` chỉ là đoán (hôm nay/ngày mai theo giờ) */
  dateFromText: boolean;
  time: string | null;
  /** undefined = câu không nói gì về nhắc; null = "không nhắc" */
  remindMin: number | null | undefined;
  location: string;
}

const B = "(?<![a-z0-9])";
const E = "(?![a-z0-9])";

const NUMBER_WORDS: Record<string, number> = {
  mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9,
  muoi: 10, "muoi mot": 11, "muoi hai": 12,
};
const NUM_WORD_RE = "muoi\\s+mot|muoi\\s+hai|muoi|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin";

const toNumber = (s: string): number => {
  const k = s.replace(/\s+/g, " ");
  return k in NUMBER_WORDS ? NUMBER_WORDS[k] : Number(k);
};

// Thứ trong tuần → getDay() (0 = Chủ nhật)
const WEEKDAY: Record<string, number> = {
  "2": 1, hai: 1, "3": 2, ba: 2, "4": 3, tu: 3, "5": 4, nam: 4, "6": 5, sau: 5, "7": 6, bay: 6,
};

const LUNAR_MONTH = (s: string) => (s === "gieng" ? 1 : s === "chap" ? 12 : Number(s));

/** Bỏ dấu từng ký tự, giữ nguyên độ dài để vị trí khớp với câu gốc. */
function plainOf(text: string): string {
  let out = "";
  for (const ch of text) {
    if (ch === "đ" || ch === "Đ") out += "d";
    else out += ch.normalize("NFD")[0].toLowerCase();
  }
  return out;
}

class Scanner {
  readonly orig: string;
  plain: string;
  private used: boolean[];

  constructor(text: string) {
    this.orig = text;
    this.plain = plainOf(text);
    this.used = new Array(text.length).fill(false);
  }

  /** Tìm và "ăn" đoạn khớp đầu tiên thoả validator. */
  take(re: RegExp, accept: (m: RegExpExecArray) => boolean = () => true): RegExpExecArray | null {
    const g = new RegExp(re.source, "g");
    let m: RegExpExecArray | null;
    while ((m = g.exec(this.plain))) {
      if (m[0].trim() === "") {
        g.lastIndex++;
        continue;
      }
      if (accept(m)) {
        this.consume(m.index, m.index + m[0].length);
        return m;
      }
    }
    return null;
  }

  origOf(m: RegExpExecArray, group = 0): string {
    const start = m.index + m[0].indexOf(m[group]);
    return this.orig.slice(start, start + m[group].length).toLowerCase();
  }

  consume(start: number, end: number) {
    for (let i = start; i < end; i++) this.used[i] = true;
    this.plain = this.plain.slice(0, start) + " ".repeat(end - start) + this.plain.slice(end);
  }

  rest(): string {
    let out = "";
    for (let i = 0; i < this.orig.length; i++) out += this.used[i] ? " " : this.orig[i];
    return out;
  }
}

const dateOnly = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const iso = (d: Date) => toISO(d.getFullYear(), d.getMonth() + 1, d.getDate());

function validDate(y: number, m: number, d: number): Date | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  return dt.getMonth() === m - 1 ? dt : null;
}

function applyPeriod(hour: number, period: string | undefined): number {
  switch (period) {
    case "sang":
      return hour === 12 ? 0 : hour;
    case "trua":
      return hour <= 2 ? hour + 12 : hour;
    case "chieu":
    case "toi":
      return hour < 12 ? hour + 12 : hour;
    case "dem":
      return hour === 12 ? 0 : hour >= 6 && hour < 12 ? hour + 12 : hour;
    default:
      // Không nói buổi: 1–5 giờ hiểu là buổi chiều (hẹn 3 giờ thường là 15h).
      return hour >= 1 && hour <= 5 ? hour + 12 : hour;
  }
}

const FILLER = new Set(["luc", "vao", "ngay", "hom", "buoi", "va", "nhe", "nha", "la", "o", "tai", "thi"]);

function cleanTitle(raw: string): string {
  let words = raw.replace(/[,;.!?]+/g, " ").split(/\s+/).filter(Boolean);
  // "nhắc tôi ..." ở đầu câu
  while (words.length && ["nhac", "toi", "minh", "giup"].includes(plainOf(words[0]))) words = words.slice(1);
  while (words.length && FILLER.has(plainOf(words[0]))) words = words.slice(1);
  while (words.length && FILLER.has(plainOf(words[words.length - 1]))) words = words.slice(0, -1);
  const title = words.join(" ");
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function parseAppointment(input: string, now: Date = new Date()): ParsedAppointment {
  const s = new Scanner(input.normalize("NFC"));
  const today = dateOnly(now);
  let date: Date | null = null;
  let remindMin: number | null | undefined;

  // ----- Nhắc trước -----
  if (s.take(new RegExp(`${B}khong\\s+(?:can\\s+)?nhac${E}`))) {
    remindMin = null;
  } else {
    const r = s.take(
      new RegExp(`${B}(?:nhac(?:\\s+(?:toi|minh))?\\s+)?truoc\\s+(\\d+|${NUM_WORD_RE}|nua)\\s*(phut|p|tieng|gio|h|ngay)${E}`),
    );
    if (r) {
      const n = r[1] === "nua" ? 0.5 : toNumber(r[1]);
      const unit = r[2] === "ngay" ? 1440 : r[2] === "phut" || r[2] === "p" ? 1 : 60;
      remindMin = Math.round(n * unit);
    }
  }

  // ----- Âm lịch -----
  const resolveLunar = (day: number, month: number | null): Date | null => {
    const lt = solarToLunar(today.getDate(), today.getMonth() + 1, today.getFullYear());
    let m = month ?? lt.month;
    let y = lt.year;
    for (let i = 0; i < 3; i++) {
      const r = lunarToSolar(day, m, y);
      const d = r && validDate(r[2], r[1], r[0]);
      if (d && d >= today) return d;
      if (month === null) {
        m = m === 12 ? 1 : m + 1;
        if (m === 1) y++;
      } else {
        y++;
      }
    }
    return null;
  };

  const AM = "(?:am(?:\\s+lich)?|al)";
  const LM = "(\\d{1,2}|gieng|chap)";
  let lm = s.take(new RegExp(`${B}(?:ngay\\s+|mung\\s+|mong\\s+)?(\\d{1,2})\\s*(?:\\/|-|\\s+thang\\s+)${LM}\\s+${AM}${E}`));
  if (lm) {
    date = resolveLunar(Number(lm[1]), LUNAR_MONTH(lm[2]));
  } else if ((lm = s.take(new RegExp(`${B}ram(?:\\s+thang\\s+${LM})?(?:\\s+${AM})?${E}`), (m) => s.origOf(m).startsWith("rằm")))) {
    date = resolveLunar(15, lm[1] ? LUNAR_MONTH(lm[1]) : null);
  } else if ((lm = s.take(new RegExp(`${B}(?:mung|mong)\\s+(\\d{1,2})\\s+${AM}${E}`)))) {
    date = resolveLunar(Number(lm[1]), null);
  }

  // ----- Dương lịch: ngày cụ thể -----
  const withYear = (d: number, m: number, y?: number): Date | null => {
    if (y !== undefined) return validDate(y < 100 ? 2000 + y : y, m, d);
    const dt = validDate(today.getFullYear(), m, d);
    return dt && dt < today ? validDate(today.getFullYear() + 1, m, d) : dt;
  };

  if (!date) {
    const m1 = s.take(
      new RegExp(`${B}(?:ngay\\s+|mung\\s+|mong\\s+)?(\\d{1,2})\\s*[\\/-]\\s*(\\d{1,2})(?:\\s*[\\/-]\\s*(\\d{2,4}))?${E}`),
      (m) => withYear(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined) !== null,
    );
    if (m1) date = withYear(Number(m1[1]), Number(m1[2]), m1[3] ? Number(m1[3]) : undefined);
  }
  if (!date) {
    const m2 = s.take(
      new RegExp(`${B}(?:ngay\\s+|mung\\s+|mong\\s+)?(\\d{1,2})\\s+thang\\s+(\\d{1,2})(?:\\s+nam\\s+(\\d{4}))?${E}`),
      (m) => withYear(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined) !== null,
    );
    if (m2) date = withYear(Number(m2[1]), Number(m2[2]), m2[3] ? Number(m2[3]) : undefined);
  }

  // ----- Ngày tương đối -----
  if (!date) {
    let nextWeek = false;
    if (s.take(new RegExp(`${B}tuan\\s+(?:sau|toi)${E}`))) nextWeek = true;
    else s.take(new RegExp(`${B}tuan\\s+nay${E}`));

    const wd = s.take(new RegExp(`${B}(?:thu\\s*(2|3|4|5|6|7|hai|ba|tu|nam|sau|bay)|(chu\\s+nhat|cn))(?:\\s+nay)?${E}`));
    if (wd) {
      const target = wd[2] ? 0 : WEEKDAY[wd[1]];
      if (nextWeek) {
        // Tuần bắt đầu từ thứ hai.
        const monday = addDays(today, -((today.getDay() + 6) % 7) + 7);
        date = addDays(monday, (target + 6) % 7);
      } else {
        date = addDays(today, (target - today.getDay() + 7) % 7);
      }
    } else if (s.take(new RegExp(`${B}cuoi\\s+tuan${E}`))) {
      const base = nextWeek ? addDays(today, 7) : today;
      const dow = base.getDay();
      date = dow === 6 || dow === 0 ? base : addDays(base, 6 - dow);
    } else if (nextWeek) {
      date = addDays(today, 7);
    }
  }
  if (!date) {
    if (s.take(new RegExp(`${B}(?:hom|bua)\\s+nay${E}`))) date = today;
    else if (s.take(new RegExp(`(?<=(?:sang|trua|chieu|toi|dem)\\s+)nay${E}`))) date = today;
    else if (s.take(new RegExp(`${B}(?:ngay\\s+)?mai${E}`))) date = addDays(today, 1);
    else if (s.take(new RegExp(`${B}(?:ngay\\s+|hom\\s+)?(?:kia|mot)${E}`), (m) => /mốt|kia/.test(s.origOf(m)))) {
      date = addDays(today, 2);
    }
  }
  if (!date) {
    const m3 = s.take(
      new RegExp(`${B}(?:ngay|mung|mong)\\s+(\\d{1,2})${E}`),
      (m) => Number(m[1]) >= 1 && Number(m[1]) <= 31,
    );
    if (m3) {
      const d = Number(m3[1]);
      let y = today.getFullYear();
      let mo = today.getMonth() + 1;
      let dt = validDate(y, mo, d);
      while (!dt || dt < today) {
        mo++;
        if (mo > 12) { mo = 1; y++; }
        dt = validDate(y, mo, d);
      }
      date = dt;
    }
  }

  const dateFromText = date !== null;

  // ----- Giờ -----
  let time: string | null = null;
  const PERIOD = "(?:\\s+(?:buoi\\s+)?(sang|trua|chieu|toi|dem))?";
  const t = s.take(
    new RegExp(
      `${B}(\\d{1,2}|${NUM_WORD_RE})\\s*(?:h|g|gio|:)\\s*(?:(\\d{1,2})(?:\\s*(?:phut|p))?|(ruoi)|kem\\s+(\\d{1,2})(?:\\s*phut)?)?${PERIOD}${E}`,
    ),
    (m) => {
      const h = toNumber(m[1]);
      const mi = m[2] ? Number(m[2]) : 0;
      return h <= 24 && mi < 60 && (/\d/.test(m[1]) || /gio|h/.test(m[0]));
    },
  ) ?? s.take(new RegExp(`${B}(\\d{1,2})()()()\\s+(sang|trua|chieu|toi|dem)${E}`), (m) => Number(m[1]) <= 12);

  if (t) {
    let hour = toNumber(t[1]);
    let minute = t[2] ? Number(t[2]) : t[3] ? 30 : 0;
    if (t[4]) {
      hour -= 1;
      minute = 60 - Number(t[4]);
    }
    let period: string | undefined = t[5];
    if (!period) {
      // Buổi nói ở chỗ khác trong câu, ví dụ "chiều mai 3 giờ". Chỉ nhận từ có dấu để tránh nhầm "tôi"/"tới".
      const p = s.take(new RegExp(`${B}(?:buoi\\s+)?(sang|trua|chieu|toi|dem)${E}`), (m) =>
        /sáng|trưa|chiều|tối|đêm/.test(s.origOf(m)),
      );
      period = p?.[1];
    }
    hour = applyPeriod(hour, period) % 24;
    time = `${pad(hour)}:${pad(minute)}`;
    if (!date) {
      const at = new Date(today.getFullYear(), today.getMonth(), today.getDate(), hour, minute);
      date = at > now ? today : addDays(today, 1);
    }
  }

  // ----- Tiêu đề & địa điểm -----
  let title = s.rest();
  let location = "";
  const flat = ` ${title} `.replace(/\s+/g, " ");
  const loc = /\s(tại|ở)\s/i.exec(flat);
  if (loc) {
    const before = flat.slice(0, loc.index);
    const after = flat.slice(loc.index + loc[0].length);
    if (cleanTitle(before) && after.trim()) {
      title = before;
      location = after.replace(/[,;.]+\s*$/, "").replace(/[,;]+/g, " ").replace(/\s+/g, " ").trim();
    }
  }

  return {
    title: cleanTitle(title),
    date: date ? iso(date) : null,
    dateFromText,
    time,
    remindMin,
    location,
  };
}
