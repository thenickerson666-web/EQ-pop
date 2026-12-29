// 5x7 pixel font: each glyph is 7 rows, 5 bits per row
const GLYPHS = {
  A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'uhhhhhu', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhf',
  H: 'hhhvhhh', I: 'e44444e', J: '72222ic', K: 'hikokih', L: 'ggggggv', M: 'hrllhhh', N: 'hhpljhh',
  O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid', R: 'uhhukih', S: 'fgge11u', T: 'v444444', U: 'hhhhhhe',
  V: 'hhhhha4', W: 'hhhllla', X: 'hha4ahh', Y: 'hha4444', Z: 'v1248gv',
  0: 'ehjlphe', 1: '4c4444e', 2: 'eh1248v', 3: 'v2421he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe',
  7: 'v124888', 8: 'ehhehhe', 9: 'ehhf12c',
  ':': '0cc0cc0', '+': '044v440', '-': '000v000', '.': '00000cc', _: '000000v', '!': '4444404',
  '?': 'eh12404', ' ': '0000000',
};

function textWidth(str, scale) {
  return str.length * 6 * scale - scale;
}

function drawText(ctx, str, x, y, scale, color) {
  ctx.fillStyle = color;
  [...String(str).toUpperCase()].forEach((ch, i) => {
    const rows = GLYPHS[ch] || GLYPHS['?'];
    for (let r = 0; r < 7; r++) {
      const bits = parseInt(rows[r], 32);
      for (let c = 0; c < 5; c++) {
        if (bits & (16 >> c)) ctx.fillRect(x + (i * 6 + c) * scale, y + r * scale, scale, scale);
      }
    }
  });
}
