// Self-contained SVGs for the READMEs. No timer samples or local fonts are
// embedded, so regenerating the illustrations does not rerun the speed tests.
const ink = '#132b42', muted = '#475f70', rule = '#d4dfe5';
const color = { TUON: '#007461', JSON: '#4858b8', CSV: '#b45017', both: '#455774' };
const num = value => value.toLocaleString('en-US');
const xml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const text = (x, y, value, size = 18, fill = ink, weight = 400, anchor = 'start') =>
  `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${xml(value)}</text>`;
const box = (x, y, w, h, fill, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" rx="${r}"/>`;
const line = (x, y, x2, y2) => `<path d="M${x} ${y}L${x2} ${y2}" stroke="${rule}"/>`;
const header = (x, y, value) => text(x, y, value, 17, muted, 600);

function figure(height, title, subtitle, description, body) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${height}" viewBox="0 0 960 ${height}" role="img" aria-labelledby="title desc">`,
    `<title id="title">${xml(title)}</title>`,
    `<desc id="desc">${xml(subtitle + ' ' + description)}</desc>`,
    box(0, 0, 960, height, '#fff', 14),
    '<g font-family="Segoe UI, Helvetica, Arial, sans-serif" style="font-variant-numeric:tabular-nums">',
    text(34, 51, title, 32, ink, 700),
    text(34, 87, subtitle, 19, muted),
    text(926, 49, 'TUON', 20, color.TUON, 700, 'end'),
    ...body, '</g>', '</svg>', '',
  ].join('\n');
}

export { ink, muted, color, num, xml, text, box, line, header, figure };
