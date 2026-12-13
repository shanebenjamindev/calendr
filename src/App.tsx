import { useEffect } from "react";
import { navigate, useRoute } from "./router.ts";
import { StoreProvider, useStore } from "./store.tsx";
import { refreshPushSubscription, useInAppReminders } from "./lib/notify.ts";
import { FoldersView } from "./components/FoldersView.tsx";
import { NotesList } from "./components/NotesList.tsx";
import { NoteEditor } from "./components/NoteEditor.tsx";
import { CalendarView } from "./components/CalendarView.tsx";
import { AppointmentsView } from "./components/AppointmentsView.tsx";
import { AppointmentEditor } from "./components/AppointmentEditor.tsx";
import { Bell, CalendarIcon, NoteIcon } from "./components/Icons.tsx";

// Dữ liệu nằm trên máy (IndexedDB) nên app mở được ngay cả khi mất mạng;
// tài khoản thiết bị và đồng bộ được StoreProvider xử lý ở nền.
export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

const TABS = [
  { key: "notes", label: "Ghi chú", path: "/", Icon: NoteIcon },
  { key: "appointments", label: "Lịch hẹn", path: "/appt", Icon: Bell },
  { key: "calendar", label: "Lịch", path: "/cal", Icon: CalendarIcon },
] as const;

function Shell() {
  const route = useRoute();
  const { toast, appointments, showToast, syncState } = useStore();
  const tab = route.name === "calendar" ? "calendar" : route.name === "appointments" ? "appointments" : "notes";
  const fullScreen = route.name === "note" || route.name === "appointment";

  useInAppReminders(appointments, showToast);

  useEffect(() => {
    refreshPushSubscription().catch(() => undefined);
  }, []);

  return (
    <div className="app">
      {syncState === "offline" && <div className="offline-pill" role="status">Ngoại tuyến</div>}

      <main className="content">
        {route.name === "folders" && <FoldersView />}
        {route.name === "notes" && <NotesList folder={route.folder} />}
        {route.name === "note" && <NoteEditor key={route.id} id={route.id} />}
        {route.name === "calendar" && <CalendarView date={route.date} />}
        {route.name === "appointments" && <AppointmentsView />}
        {route.name === "appointment" && (
          <AppointmentEditor
            key={route.id ?? `new-${route.date}-${route.from?.blockId}`}
            id={route.id}
            date={route.date}
            from={route.from}
          />
        )}
      </main>

      {!fullScreen && (
        <nav className="tabbar" aria-label="Điều hướng chính">
          {TABS.map(({ key, label, path, Icon }) => (
            <button
              key={key}
              className={tab === key ? "tab active" : "tab"}
              onClick={() => navigate(path, { replace: true })}
              aria-current={tab === key ? "page" : undefined}
            >
              <Icon />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
