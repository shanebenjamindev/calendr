// iPhone chỉ bật bàn phím khi focus() được gọi ngay trong sự kiện chạm. Khi chạm sẽ chuyển sang màn
// khác rồi mới focus (ví dụ tạo ghi chú mới), gọi primeKeyboard() trong sự kiện chạm: một ô ẩn nhận
// focus để bàn phím bật lên, sau đó focus chuyển sang ô thật thì bàn phím vẫn giữ nguyên.
export function primeKeyboard() {
  let el = document.getElementById("kb-primer") as HTMLInputElement | null;
  if (!el) {
    el = document.createElement("input");
    el.id = "kb-primer";
    el.type = "text";
    el.tabIndex = -1;
    el.setAttribute("aria-hidden", "true");
    // Cỡ chữ 16px để iPhone không tự phóng to; 1px và trong suốt để không thấy.
    Object.assign(el.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "1px",
      height: "1px",
      opacity: "0",
      fontSize: "16px",
      border: "0",
      padding: "0",
    });
    document.body.appendChild(el);
  }
  el.focus({ preventScroll: true });
}
