function escapeCsvCell(value) {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function downloadCsv(filename, columns, rows) {
  const header = columns.map((col) => escapeCsvCell(col.label)).join(",");
  const body = rows.map((row) =>
    columns
      .map((col) =>
        escapeCsvCell(
          typeof col.value === "function" ? col.value(row) : row[col.key]
        )
      )
      .join(",")
  );
  const blob = new Blob([[header, ...body].join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
