// Drawing coordinates and brush sizes use pixels on the sheet, independent of the display.
const widthInches = 11, heightInches = 8.5, dpi = 300;
export const letter = {
  widthInches, heightInches, dpi,
  width: widthInches * dpi, height: heightInches * dpi
};

export const papers = {
  cold: {name: 'Cold press', code: 0, color: '#fbfaf5'},
  hot: {name: 'Hot press', code: 1, color: '#fcfbf7'},
  canvas: {name: 'Gessoed canvas', code: 2, color: '#faf9f4'},
  plain: {name: 'Plain', code: 3, color: '#ffffff'}
};

export const initialSheet = {paper: 'cold', fill: null};
export const sheetColor = sheet => sheet.fill ?? papers[sheet.paper].color;
