import { test } from "node:test";
import assert from "node:assert/strict";
import { canChiDay, canChiYear, getDayInfo, solarToLunar, tietKhi, jdFromDate } from "./lunar.ts";

const lunar = (d: number, m: number, y: number) => {
  const l = solarToLunar(d, m, y);
  return `${l.day}/${l.month}${l.leap ? "N" : ""}/${l.year}`;
};

test("Tết Nguyên Đán các năm", () => {
  assert.equal(lunar(22, 1, 2023), "1/1/2023");
  assert.equal(lunar(10, 2, 2024), "1/1/2024");
  assert.equal(lunar(29, 1, 2025), "1/1/2025");
  assert.equal(lunar(17, 2, 2026), "1/1/2026");
});

test("tháng nhuận 6 năm 2025", () => {
  assert.equal(lunar(25, 7, 2025), "1/6N/2025");
  assert.equal(lunar(24, 7, 2025), "30/6/2025");
});

test("ngày giáp năm", () => {
  assert.equal(lunar(1, 1, 2000), "25/11/1999");
  assert.equal(lunar(16, 2, 2026), "29/12/2025");
});

test("can chi", () => {
  assert.equal(canChiYear(2026), "Bính Ngọ");
  assert.equal(canChiYear(2025), "Ất Tỵ");
  assert.equal(canChiDay(jdFromDate(1, 1, 2000)), "Mậu Ngọ");
});

test("thứ trong tuần khớp với Date", () => {
  for (const [d, m, y] of [[6, 12, 2026], [1, 1, 2000], [29, 2, 2024]]) {
    assert.equal(getDayInfo(d, m, y).solar.weekday, new Date(y, m - 1, d).getDay());
  }
});

test("tiết khí", () => {
  assert.deepEqual(tietKhi(jdFromDate(4, 2, 2026)), { name: "Lập xuân", isStart: true });
  assert.equal(tietKhi(jdFromDate(10, 2, 2026)).name, "Lập xuân");
});

test("ngày lễ âm lịch và giao thừa", () => {
  assert.ok(getDayInfo(17, 2, 2026).holidays.includes("Tết Nguyên Đán"));
  assert.ok(getDayInfo(16, 2, 2026).holidays.includes("Giao thừa"));
  assert.ok(getDayInfo(2, 9, 2026).holidays.includes("Quốc khánh"));
});
