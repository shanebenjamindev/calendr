import { useState } from "react";
import { primeKeyboard } from "../lib/keyboard.ts";
import { navigate } from "../router.ts";
import { useStore } from "../store.tsx";
import { ChevronRight, Compose, FolderIcon, FolderPlus, NoteIcon, Trash } from "./Icons.tsx";

export function FoldersView() {
  const { notes, folders, createFolder, renameFolder, deleteFolder, createNote } = useStore();
  const [editing, setEditing] = useState(false);

  const count = (folderId: string | null) => notes.filter((n) => n.folderId === folderId).length;

  const addFolder = () => {
    const name = window.prompt("Tên thư mục mới")?.trim();
    if (name) createFolder(name.slice(0, 100));
  };

  return (
    <div className="page">
      <header className="topbar">
        <span className="topbar-side" />
        <span className="topbar-side right">
          {folders.length > 0 && (
            <button className="glass-pill" onClick={() => setEditing(!editing)}>
              {editing ? "Xong" : "Sửa"}
            </button>
          )}
        </span>
      </header>

      <h1 className="large-title">Thư mục</h1>

      <ul className="group">
        <li>
          <button className="row" onClick={() => navigate("/f/all")}>
            <NoteIcon className="row-icon" />
            <span className="row-label">Tất cả ghi chú</span>
            <span className="row-count">{notes.length}</span>
            <ChevronRight className="row-chevron" />
          </button>
        </li>
        <li>
          <button className="row" onClick={() => navigate("/f/none")}>
            <FolderIcon className="row-icon" />
            <span className="row-label">Ghi chú</span>
            <span className="row-count">{count(null)}</span>
            <ChevronRight className="row-chevron" />
          </button>
        </li>
        {folders.map((f) => (
          <li key={f.id}>
            <div className="row">
              {editing && (
                <button
                  className="icon-btn danger"
                  aria-label={`Xoá thư mục ${f.name}`}
                  onClick={() => {
                    if (window.confirm(`Xoá thư mục "${f.name}"? Ghi chú bên trong sẽ chuyển về mục "Ghi chú".`)) {
                      deleteFolder(f.id);
                    }
                  }}
                >
                  <Trash />
                </button>
              )}
              <button
                className="row-main"
                onClick={() => {
                  if (!editing) return navigate(`/f/${f.id}`);
                  const name = window.prompt("Đổi tên thư mục", f.name)?.trim();
                  if (name && name !== f.name) renameFolder(f.id, name.slice(0, 100));
                }}
              >
                <FolderIcon className="row-icon" />
                <span className="row-label">{f.name}</span>
                {!editing && <span className="row-count">{count(f.id)}</span>}
                {editing ? <span className="row-hint">Đổi tên</span> : <ChevronRight className="row-chevron" />}
              </button>
            </div>
          </li>
        ))}
      </ul>

      <button className="fab left" onClick={addFolder} aria-label="Thư mục mới">
        <FolderPlus />
      </button>
      <button
        className="fab"
        onClick={() => {
          primeKeyboard();
          navigate(`/n/${createNote({}).id}`);
        }}
        aria-label="Ghi chú mới"
      >
        <Compose />
      </button>
    </div>
  );
}
