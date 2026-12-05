// Loaded only when a PDF is requested.
export async function exportPdf(
  name: string,
  columns: string[],
  rows: unknown[][],
  period: string,
) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const left = 14,
    width = 269,
    colWidth = width / columns.length;
  let y = 0,
    page = 0;
  function heading() {
    page++;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(32, 34, 31);
    doc.text("m-fleet / " + name, left, 18);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(period + "   |   " + rows.length + " records", left, 26);
    doc.text("Page " + page, 270, 18);
    doc.setFillColor(239, 241, 233);
    doc.rect(left, 32, width, 12, "F");
    doc.setFontSize(8);
    columns.forEach((c, i) =>
      doc.text(
        doc.splitTextToSize(c, colWidth - 4),
        left + i * colWidth + 2,
        37,
      ),
    );
    y = 47;
  }
  heading();
  for (const row of rows) {
    const cells = row.map(
      (v) => doc.splitTextToSize(String(v ?? ""), colWidth - 4) as string[],
    );
    const maxLines = Math.max(...cells.map((c) => c.length), 1);
    for (let start = 0; start < maxLines; ) {
      if (y + 8 > 194) {
        doc.addPage();
        heading();
      }
      const take = Math.min(
          maxLines - start,
          Math.max(1, Math.floor((194 - y - 4) / 4)),
        ),
        height = take * 4 + 4;
      doc.setFontSize(8);
      doc.setTextColor(52, 56, 47);
      cells.forEach((c, i) => {
        const lines = c.slice(start, start + take);
        if (lines.length) doc.text(lines, left + i * colWidth + 2, y + 4);
      });
      doc.setDrawColor(226, 230, 218);
      doc.line(left, y + height, left + width, y + height);
      y += height + 2;
      start += take;
    }
  }
  doc.save("mfleet-" + name.toLowerCase().replaceAll(" ", "-") + ".pdf");
}
