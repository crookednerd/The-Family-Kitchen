// Conservative parsing: only split sections when recognizable headings exist.
// The user reviews the extracted text and every field before publishing.
export function parseRecognizedText(value) {
  const lines = String(value).replace(/\r\n?/g, "\n").split("\n");
  const result = { ingredients: [], steps: [], notes: [] };
  let section = "notes";
  for (const line of lines) {
    const heading = line.trim().replace(/:$/, "").toLowerCase();
    if (/^(ingredients|what you need)$/.test(heading)) {
      section = "ingredients";
      continue;
    }
    if (/^(instructions|directions|method|preparation)$/.test(heading)) {
      section = "steps";
      continue;
    }
    if (/^(notes|tips|family notes)$/.test(heading)) {
      section = "notes";
      continue;
    }
    if (line.trim()) result[section].push(line.trim());
  }
  return Object.fromEntries(
    Object.entries(result).map(([k, v]) => [k, v.join("\n")]),
  );
}
