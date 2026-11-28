import type { Completion, Priority, Status, Task, TaskList } from '../types';
import { INBOX_ID } from '../constants';

export interface ExportData {
  app: 'tasks';
  version: 1;
  exportedAt: string;
  tasks: Task[];
  lists: TaskList[];
  completions: Completion[];
}

export type ImportRow = Partial<Task> & { listName?: string };

export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toJSON(tasks: Task[], lists: TaskList[], completions: Completion[]): string {
  const data: ExportData = { app: 'tasks', version: 1, exportedAt: new Date().toISOString(), tasks, lists, completions };
  return JSON.stringify(data, null, 2);
}

export function parseJSON(text: string): Pick<ExportData, 'tasks' | 'lists' | 'completions'> {
  const d = JSON.parse(text);
  if (!d || !Array.isArray(d.tasks) || !Array.isArray(d.lists)) throw new Error('This file is not a Tasks export.');
  return { tasks: d.tasks, lists: d.lists, completions: Array.isArray(d.completions) ? d.completions : [] };
}

// ---- CSV ----

const HEADERS = ['Title', 'Notes', 'List', 'Due', 'Time', 'Priority', 'Labels', 'Status', 'Progress', 'Created', 'Completed'];

/** Quote when needed, and neutralise spreadsheet formulas (CSV injection). */
const cell = (v: string, text = false) => {
  let s = v;
  if (text && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCSV(tasks: Task[], lists: TaskList[]): string {
  const listName = (id: string) => (id === INBOX_ID ? 'Inbox' : lists.find((l) => l.id === id)?.name ?? '');
  const rows = tasks.map((t) =>
    [
      cell(t.title, true), cell(t.notes, true), cell(listName(t.listId), true), t.due ?? '', t.time ?? '',
      `P${t.priority}`, cell(t.labels.join(' '), true), t.status, String(t.progress),
      new Date(t.createdAt).toISOString(), t.completedAt ? new Date(t.completedAt).toISOString() : '',
    ].join(',')
  );
  return [HEADERS.join(','), ...rows].join('\r\n');
}

export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
      } else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); rows.push(row); row = []; cur = '';
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export function rowsFromCSV(text: string): ImportRow[] {
  const [head, ...body] = parseCSV(text.replace(/^﻿/, ''));
  if (!head) return [];
  const idx = (name: string) => head.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  const col = { title: idx('title'), notes: idx('notes'), list: idx('list'), due: idx('due'), time: idx('time'),
    priority: idx('priority'), labels: idx('labels'), status: idx('status'), progress: idx('progress') };
  if (col.title < 0) throw new Error('The CSV needs a “Title” column.');
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  return body
    .map((r): ImportRow | null => {
      const title = get(r, col.title).replace(/^'/, '');
      if (!title) return null;
      const p = Number(get(r, col.priority).replace(/p/i, ''));
      const status = get(r, col.status) as Status;
      const due = get(r, col.due);
      const time = get(r, col.time);
      return {
        title,
        notes: get(r, col.notes).replace(/^'/, ''),
        listName: get(r, col.list).replace(/^'/, ''),
        due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null,
        time: /^\d{2}:\d{2}$/.test(time) ? time : null,
        priority: (p >= 1 && p <= 4 ? p : 4) as Priority,
        labels: get(r, col.labels).replace(/^'/, '').split(/[\s,]+/).filter(Boolean),
        status: ['todo', 'in_progress', 'done'].includes(status) ? status : 'todo',
        progress: Math.min(100, Math.max(0, Number(get(r, col.progress)) || 0)),
      };
    })
    .filter((r): r is ImportRow => r !== null);
}
