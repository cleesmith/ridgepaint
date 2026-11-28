// Drawing coordinates and brush sizes use pixels on the sheet, independent of the display.
const widthInches = 11, heightInches = 8.5, dpi = 300;
export const letter = {
  widthInches, heightInches, dpi,
  width: widthInches * dpi, height: heightInches * dpi
};

// JPEG's JFIF density is an unsigned 16-bit integer.
export const maxDpi = 65535;
export function validSize(size) {
  return size && Number.isSafeInteger(size.width) && size.width > 0 &&
    Number.isSafeInteger(size.height) && size.height > 0 &&
    Number.isInteger(size.dpi) && size.dpi >= letter.dpi && size.dpi <= maxDpi;
}
export function printSize(size) {
  const inches = pixels => {
    const value = pixels / size.dpi;
    return Number(value < 0.001 ? value.toPrecision(2) : value.toFixed(3));
  };
  return inches(size.width) + ' × ' + inches(size.height) + ' in';
}

export const papers = {
  cold: {name: 'Cold press', code: 0, color: '#fbfaf5'},
  hot: {name: 'Hot press', code: 1, color: '#fcfbf7'},
  canvas: {name: 'Gessoed canvas', code: 2, color: '#faf9f4'},
  plain: {name: 'Plain', code: 3, color: '#ffffff'}
};

export const initialSheet = {paper: 'cold', fill: null};
export const sheetColor = sheet => sheet.fill ?? papers[sheet.paper].color;
