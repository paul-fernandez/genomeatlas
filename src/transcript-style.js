export const noncodingFillAlpha = "59";

export const transcriptFeaturesStyle = [
  ["coding", "CDS"], ["utr5", "5′ UTR"], ["utr3", "3′ UTR"], ["noncoding", "Noncoding exon"],
  ["retained", "Retained intron"], ["junction", "Splice junction"], ["intron", "Intron"],
];

export const transcriptPalettes = {
  ocean: ["Ocean & Coral", "#669BE8 #63CDB5 #EF9B91 #BAA1E8 #63CDB5 #E5BF68 #84919D", "#3976C2 #278F7A #CB6D62 #7958A9 #278F7A #A77B20 #8996A2"],
  jewel: ["Jewel Tones", "#9C87E4 #54C5CB #E784A8 #8EC8A0 #54C5CB #E9C46A #84919D", "#6851AB #277F86 #AA4C75 #437E59 #277F86 #987019 #8996A2"],
  mineral: ["Mineral", "#7FADD2 #79BCA0 #D69B75 #AA9BC5 #79BCA0 #DCC176 #84919D", "#416F95 #387C62 #A15E3B #725F92 #387C62 #8F7427 #8996A2"],
  chromatic: ["Chromatic", "#55A4F2 #B4D875 #ED89B0 #A28CF5 #72C9C2 #F1C65C #84919D", "#286FBA #607F29 #AE4C75 #674CB6 #287D78 #9F7312 #8996A2"],
  warm: ["Warm Coding", "#E89A78 #7BAEE5 #B39AE2 #6AC7B3 #6AC7B3 #E7C866 #84919D", "#B05E3B #4575AE #7756A3 #2B7F70 #2B7F70 #93721A #8996A2"],
  blue: ["Blue & Magenta", "#659DEB #C79BEA #DC7FA2 #6BC8C8 #6BC8C8 #E6BC61 #84919D", "#366FBA #8752AE #A3456A #287F80 #287F80 #966B1B #8996A2"],
};

export function transcriptStyle(name, theme, custom = {}) {
  const baseline = transcriptPalettes[name] || transcriptPalettes.ocean;
  const values = baseline[theme === "light" ? 2 : 1].split(" ");
  const colors = Object.fromEntries(transcriptFeaturesStyle.map(([key], index) => [key, values[index]]));
  if (name === "custom") for (const [key] of transcriptFeaturesStyle) {
    const value = custom[theme]?.[key];
    if (/^#[a-f0-9]{6}$/i.test(value || "")) colors[key] = value;
  }
  return { ...colors, unknown: theme === "light" ? "#636A80" : "#A6ADC6", alternative: "#50E5C7",
    hatchBackground: theme === "light" ? "#E4ECEC" : "#17282C" };
}
export function transcriptGlyph(kind, colors, x = 1, width = 23) {
  const color = colors[kind];
  if (kind === "junction") return `<path d="M${x} 11l5-7h${width - 10}l5 7" fill="none" stroke="${color}" stroke-linejoin="round"/>`;
  if (kind === "intron") return `<path d="M${x} 8h${width}" stroke="${color}"/>`;
  const thin = kind === "utr5" || kind === "utr3";
  const outline = kind === "noncoding" || kind === "retained" || kind === "selection";
  const body = `<rect x="${x}" y="${thin ? 5.5 : 3}" width="${width}" height="${thin ? 5 : 10}" fill="${kind === "retained" ? colors.hatchBackground : color}" fill-opacity="${kind === "noncoding" ? parseInt(noncodingFillAlpha, 16) / 255 : kind === "selection" ? .15 : 1}"${outline ? ` stroke="${color}"` : ""}/>`;
  if (kind !== "retained") return body;
  let hatch = "";
  for (let dx = 0; dx < width + 10; dx += 4) {
    hatch += `M${x + Math.max(0, dx - 10)} ${3 + Math.min(10, dx)}L${x + Math.min(width, dx)} ${3 + Math.max(0, dx - width)}`;
  }
  return body + `<path d="${hatch}" fill="none" stroke="${color}" opacity=".65"/>`;
}
