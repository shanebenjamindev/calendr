import { useLayoutEffect, useRef } from "react";

interface Props {
  value: string;
  onChange: (text: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
}

/** Ô nhập một câu. Đọc bằng mic trên bàn phím điện thoại (đọc chính tả mặc định của máy). */
export function VoiceInput({ value, onChange, onSubmit, placeholder, autoFocus }: Props) {
  const box = useRef<HTMLTextAreaElement | null>(null);

  // Tự giãn chiều cao theo nội dung để thấy hết câu vừa nói.
  useLayoutEffect(() => {
    const ta = box.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${ta.scrollHeight}px`;
  }, [value]);

  return (
    <div className="voice">
      <textarea
        ref={box}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && onSubmit) {
            e.preventDefault();
            onSubmit();
          }
        }}
        placeholder={placeholder}
        autoFocus={autoFocus}
        enterKeyHint="done"
        aria-label="Nói hoặc gõ lịch hẹn"
      />
    </div>
  );
}
