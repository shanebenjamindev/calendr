import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAppointment } from "./parseVi.ts";
import { lunarToSolar } from "./lunar.ts";

// Chủ nhật 6/12/2026, 8:00 sáng
const NOW = new Date(2026, 11, 6, 8, 0);
const p = (text: string) => parseAppointment(text, NOW);

const cases: [string, Partial<ReturnType<typeof p>>][] = [
  [
    "Khám răng 3 giờ chiều thứ sáu tuần sau tại nha khoa Kim, nhắc trước 1 tiếng",
    { title: "Khám răng", date: "2026-12-11", time: "15:00", location: "nha khoa Kim", remindMin: 60 },
  ],
  ["mai 9h họp nhóm", { title: "Họp nhóm", date: "2026-12-07", time: "09:00" }],
  ["Họp 15/12 lúc 8 giờ 30 sáng", { title: "Họp", date: "2026-12-15", time: "08:30" }],
  ["đi chùa mùng 1 tháng 11 âm lịch", { title: "Đi chùa", date: "2026-12-09", time: null }],
  ["rằm tháng giêng", { date: "2027-02-20" }],
  ["ăn tối với gia đình 7 giờ tối nay", { title: "Ăn tối với gia đình", date: "2026-12-06", time: "19:00" }],
  ["Tôi đi khám 10h", { title: "Đi khám", date: "2026-12-06", time: "10:00" }],
  ["gọi mẹ chủ nhật", { title: "Gọi mẹ", date: "2026-12-06", time: null }],
  ["thứ 2 nộp báo cáo, không nhắc", { title: "Nộp báo cáo", date: "2026-12-07", remindMin: null }],
  ["9 giờ rưỡi sáng ngày 20 họp phụ huynh", { title: "Họp phụ huynh", date: "2026-12-20", time: "09:30" }],
  ["3 giờ kém 15 chiều đón con", { title: "Đón con", date: "2026-12-06", time: "14:45" }],
  ["ngày mốt đi Đà Lạt", { title: "Đi Đà Lạt", date: "2026-12-08" }],
  ["một giờ chiều gặp khách", { title: "Gặp khách", date: "2026-12-06", time: "13:00" }],
  ["Sinh nhật Lan 25/12", { title: "Sinh nhật Lan", date: "2026-12-25", time: null }],
  ["họp 1/1", { title: "Họp", date: "2027-01-01" }],
  ["8h tối thứ 7 xem phim ở CGV Vincom", { title: "Xem phim", date: "2026-12-12", time: "20:00", location: "CGV Vincom" }],
  ["kham rang 3h chieu thu 6", { title: "Kham rang", date: "2026-12-11", time: "15:00" }],
  ["chiều mai 4 giờ đá bóng", { title: "Đá bóng", date: "2026-12-07", time: "16:00" }],
  ["nộp thuế trước 20/12, nhắc trước 1 ngày", { date: "2026-12-20", remindMin: 1440 }],
  ["6h30 chạy bộ", { title: "Chạy bộ", date: "2026-12-07", time: "06:30" }],
];

for (const [text, expected] of cases) {
  test(text, () => {
    const got = p(text);
    for (const [k, v] of Object.entries(expected)) {
      assert.equal(got[k as keyof typeof got], v, `${k}: ${JSON.stringify(got)}`);
    }
  });
}

test("phân biệt ngày nói trong câu với ngày đoán theo giờ", () => {
  assert.equal(p("8 giờ sáng họp").dateFromText, false);
  assert.equal(p("thứ 2 họp").dateFromText, true);
});

test("không nói gì về nhắc thì remindMin là undefined", () => {
  assert.equal(p("họp 9h").remindMin, undefined);
});

test("âm lịch → dương lịch", () => {
  assert.deepEqual(lunarToSolar(1, 1, 2026), [17, 2, 2026]);
  assert.deepEqual(lunarToSolar(1, 6, 2025, true), [25, 7, 2025]);
  assert.equal(lunarToSolar(1, 5, 2025, true), null);
});
