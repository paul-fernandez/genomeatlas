/** Every keyboard and mouse shortcut, as shown on the Help page. "+" joins keys held together; "/" separates alternatives. */
export const shortcutGroups = [
  ["Move and zoom", [
    ["Pan", "Drag"], ["Pan from anywhere, even over sequence", "Space + Drag / Middle-drag"], ["Zoom", "Wheel / + / −"], ["Zoom in on a gene or exon", "Double-click"],
    ["Step along the genome", "← / →"], ["Step 10 times further", "Ctrl + ← / →"], ["Jump to the start or end of the selected gene", "Home / End"], ["Pan and zoom by touch", "Drag / Pinch"]]],
  ["Select", [
    ["Select a gene, exon or intron", "Click"], ["Add or remove another part", "Shift + Click"], ["Select everything in a box", "Right-drag"], ["Add a box to the selection", "Shift + Right-drag"],
    ["Select DNA bases", "Drag on the sequence"], ["Select only the exon bases in a stretch", "Ctrl + Drag on the sequence"], ["Extend the selection", "Shift + ← / →"],
    ["Move a clicked selection edge by 1, 10 or 100 bases", "← / → · Alt · Ctrl"], ["Turn snapping off while dragging an edge", "Alt"], ["Clear the selection", "Esc / Right-click empty space"]]],
  ["Amino acids", [
    ["Select one, or a whole exon when zoomed out", "Click"], ["Select a range", "Drag"], ["Extend from the last one", "Shift + Click"],
    ["Follow the reading frame into the next exon", "Alt + Click"], ["Follow it the other way", "Alt + Shift + Click"]]],
  ["Copy", [
    ["Copy the selected DNA or protein", "Ctrl + C"], ["Copy the top strand", "Shift + C"], ["Copy the bottom strand, 5′ → 3′", "Ctrl + Shift + C"]]],
  ["Isoforms on the map", [
    ["Open every gene on screen", "Settings, General"], ["Select an isoform or its exon, in any gene", "Click"], ["Step through the isoforms", "↑ / ↓"], ["List the transcripts of a grouped protein", "Click its name"], ["Zoom or pan the genome", "Wheel / Drag"]]],
  ["Search and panels", [
    ["Search for a gene", "/"], ["Open the first result", "Enter"], ["Open the track drawer", "T"], ["Open this help", "?"], ["Close settings, the drawer or a selection", "Esc"], ["Show drawing performance", "D"]]],
  ["3D nucleus", [
    ["Rotate", "Drag"], ["Pan", "Shift + Drag / Right-drag"], ["Zoom", "Wheel"], ["Focus a region", "Double-click"]]],
];

/** Splits "Ctrl + C / Esc" into key caps and the plain text between them. */
export function shortcutParts(keys, mac = false) {
  const parts = [], words = keys.split(/ ([+/·]) /);
  for (const [index, word] of words.entries()) parts.push(index % 2 ? { text: word === "/" ? "or" : word } : { key: mac && word === "Ctrl" && /\bC$/.test(keys) ? "⌘" : word });
  return parts;
}

export function renderShortcuts(container, mac) {
  for (const [title, rows] of shortcutGroups) {
    const group = document.createElement("div"); group.className = "settings-group";
    const heading = document.createElement("h3"); heading.textContent = title; group.append(heading);
    for (const [action, keys] of rows) {
      const row = document.createElement("div"); row.className = "setting-row shortcut-row"; row.dataset.settingRow = ""; row.dataset.search = `${title} shortcut keyboard mouse key`;
      const label = document.createElement("span"), caps = document.createElement("span"); label.textContent = action; caps.className = "shortcut-keys";
      for (const part of shortcutParts(keys, mac)) { const node = document.createElement(part.key ? "kbd" : "i"); node.textContent = part.key || part.text; caps.append(node); }
      row.append(label, caps); group.append(row);
    }
    container.append(group);
  }
}
