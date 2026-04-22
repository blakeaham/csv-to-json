// =============================================================================
// === PARSER ===
//
// This section is a pure function: csvToJson(text) → object or array.
// It has no knowledge of the DOM (no document, no getElementById, etc.).
// You can paste any of these functions into the browser DevTools console
// and test them directly with your own CSV strings.
//
// The spatial rules:
//   Column N filled + Column N+1 filled  →  "key": "value"
//   Column N filled + N+1 blank + N+2+ filled  →  "key": ["a", "b", "c"]
//   Column N filled + N+1 blank + rows below shifted right  →  "key": { nested }
//   Blank row  →  new sibling object (output becomes an array)
// =============================================================================

// Parse a single CSV line into an array of cell strings.
// Handles quoted fields (e.g. "hello, world" stays as one cell).
function parseCSVLine(line) {
  const cells = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      // Two double-quotes inside quotes = one literal double-quote
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

// Try to turn a cell string into a more useful JS type.
// "30" → 30, "true" → true, "null" → null, "Alice" → "Alice"
function coerceValue(str) {
  const s = str.trim();
  if (s === 'true')  return true;
  if (s === 'false') return false;
  if (s === 'null')  return null;
  if (s !== '' && !isNaN(Number(s))) return Number(s);
  return s;
}

// Recursively parse a 2D grid of cells starting at a given column depth.
// Each call "owns" one column: it reads keys from column `depth` and
// decides what to do based on what's in the columns to its right.
function parseBlock(rows, depth) {
  const result = {};
  let i = 0;

  while (i < rows.length) {
    const row = rows[i];
    const key = (row[depth] || '').trim();

    // Skip rows that have nothing in the key column at this depth
    if (!key) {
      i++;
      continue;
    }

    const nextCell = (row[depth + 1] || '').trim();

    if (nextCell !== '') {
      // Case 1: simple key → value
      result[key] = coerceValue(nextCell);
      i++;

    } else {
      // Check whether the same row has values further to the right (array case)
      const arrayItems = [];
      for (let c = depth + 2; c < row.length; c++) {
        const v = (row[c] || '').trim();
        if (v !== '') arrayItems.push(coerceValue(v));
      }

      if (arrayItems.length > 0) {
        // Case 2: array — values are in cols depth+2, depth+3, ... of this row
        result[key] = arrayItems;
        i++;

      } else {
        // Case 3: nested object — collect all following rows that are indented
        // deeper than the current depth, then recurse into them.
        const childRows = [];
        let j = i + 1;
        while (j < rows.length) {
          const childRow = rows[j];
          const firstNonEmpty = childRow.findIndex(c => c && c.trim() !== '');
          // Stop when we hit a row that is at the same depth or shallower
          if (firstNonEmpty === -1 || firstNonEmpty <= depth) break;
          childRows.push(childRow);
          j++;
        }
        result[key] = parseBlock(childRows, depth + 1);
        i = j; // skip past all the child rows we just consumed
      }
    }
  }

  return result;
}

// Main entry point. Takes a raw CSV string, returns a JS object or array.
function csvToJson(text) {
  const lines = text.split('\n');
  const allRows = lines.map(parseCSVLine);

  // Group rows into "blocks" separated by blank rows.
  // Each block becomes one JSON object.
  const blocks = [];
  let current = [];

  for (const row of allRows) {
    const isBlank = row.every(cell => (cell || '').trim() === '');
    if (isBlank) {
      if (current.length > 0) {
        blocks.push(current);
        current = [];
      }
    } else {
      current.push(row);
    }
  }
  if (current.length > 0) blocks.push(current);

  if (blocks.length === 0) return null;
  if (blocks.length === 1) return parseBlock(blocks[0], 0);
  return blocks.map(b => parseBlock(b, 0));
}


// =============================================================================
// === EDITOR ===
//
// This section manages the spreadsheet table in the DOM.
// It builds the <table>, wires up keyboard navigation (Tab, arrows, Enter),
// and can read the current cell values back out as a 2D array.
// =============================================================================

const INITIAL_ROWS = 12;
const INITIAL_COLS = 6;

// Convert a 0-based column index to a spreadsheet column label: 0→A, 1→B, etc.
function colLabel(n) {
  let label = '';
  n = n + 1;
  while (n > 0) {
    n--;
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26);
  }
  return label;
}

// Read the current table contents as a 2D array of strings.
function getGridData() {
  const tbody = document.getElementById('editor-body');
  const rows = [];
  for (const tr of tbody.rows) {
    const row = [];
    // Start at cell index 1 to skip the row-number cell
    for (let i = 1; i < tr.cells.length; i++) {
      row.push(tr.cells[i].textContent);
    }
    rows.push(row);
  }
  return rows;
}

// Convert a 2D array back to a CSV string (used before passing to the parser).
function gridToCsv(grid) {
  return grid.map(row =>
    row.map(cell => {
      const s = String(cell).replace(/"/g, '""');
      return (s.includes(',') || s.includes('"') || s.includes('\n')) ? `"${s}"` : s;
    }).join(',')
  ).join('\n');
}

// Build the table from scratch with the given dimensions.
function buildTable(numRows, numCols) {
  const headerRow = document.getElementById('col-header-row');
  const tbody     = document.getElementById('editor-body');

  // Clear existing columns (keep the corner cell at index 0)
  while (headerRow.cells.length > 1) headerRow.deleteCell(1);
  tbody.innerHTML = '';

  // Add column headers: A, B, C, ...
  for (let c = 0; c < numCols; c++) {
    const th = document.createElement('th');
    th.textContent = colLabel(c);
    headerRow.appendChild(th);
  }

  // Add data rows
  for (let r = 0; r < numRows; r++) {
    tbody.appendChild(makeRow(numCols, r + 1));
  }
}

// Create a single table row with a row-number cell and `numCols` editable cells.
function makeRow(numCols, rowNumber) {
  const tr = document.createElement('tr');

  const numCell = document.createElement('td');
  numCell.className = 'row-num';
  numCell.textContent = rowNumber;
  tr.appendChild(numCell);

  for (let c = 0; c < numCols; c++) {
    tr.appendChild(makeCell());
  }
  return tr;
}

// Create one editable data cell with all its event listeners attached.
function makeCell() {
  const td = document.createElement('td');
  td.contentEditable = 'true';
  td.className = 'data-cell';
  td.addEventListener('input',   onCellInput);
  td.addEventListener('keydown', onCellKeydown);
  td.addEventListener('focus',   onCellFocus);
  return td;
}

// Fired whenever cell content changes — trigger a JSON re-render.
function onCellInput() {
  updateJsonOutput();
}

// Highlight the active column header when a cell is focused.
function onCellFocus(e) {
  const td = e.target;
  const colIdx = Array.from(td.parentElement.cells).indexOf(td);
  document.querySelectorAll('#col-header-row th').forEach((th, i) => {
    th.classList.toggle('active-header', i === colIdx);
  });
}

// Keyboard navigation: Tab, arrows, Enter all move focus between cells.
function onCellKeydown(e) {
  const td      = e.target;
  const tr      = td.parentElement;
  const tbody   = document.getElementById('editor-body');
  const headers = document.getElementById('col-header-row');

  const rowIdx  = tr.rowIndex - 1;                          // 0-based in tbody
  const colIdx  = Array.from(tr.cells).indexOf(td) - 1;    // 0-based, skip row-num
  const numCols = headers.cells.length - 1;
  const numRows = tbody.rows.length;

  if (e.key === 'Tab') {
    e.preventDefault();
    if (!e.shiftKey) {
      if (colIdx < numCols - 1) {
        moveFocus(rowIdx, colIdx + 1);
      } else if (rowIdx < numRows - 1) {
        moveFocus(rowIdx + 1, 0);
      } else {
        // At the very last cell — grow the table
        tbody.appendChild(makeRow(numCols, numRows + 1));
        moveFocus(rowIdx + 1, 0);
      }
    } else {
      if (colIdx > 0) {
        moveFocus(rowIdx, colIdx - 1);
      } else if (rowIdx > 0) {
        moveFocus(rowIdx - 1, numCols - 1);
      }
    }

  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (rowIdx < numRows - 1) {
      moveFocus(rowIdx + 1, colIdx);
    } else {
      tbody.appendChild(makeRow(numCols, numRows + 1));
      moveFocus(rowIdx + 1, colIdx);
    }

  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (rowIdx < numRows - 1) {
      moveFocus(rowIdx + 1, colIdx);
    } else {
      tbody.appendChild(makeRow(numCols, numRows + 1));
      moveFocus(rowIdx + 1, colIdx);
    }

  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (rowIdx > 0) moveFocus(rowIdx - 1, colIdx);

  } else if (e.key === 'ArrowRight' && isCaretAtEnd(td)) {
    e.preventDefault();
    if (colIdx < numCols - 1) moveFocus(rowIdx, colIdx + 1);

  } else if (e.key === 'ArrowLeft' && isCaretAtStart(td)) {
    e.preventDefault();
    if (colIdx > 0) moveFocus(rowIdx, colIdx - 1);
  }
}

// Focus a cell by its row/col indices (both 0-based, not counting header/row-num).
function moveFocus(rowIdx, colIdx) {
  const tbody = document.getElementById('editor-body');
  const tr = tbody.rows[rowIdx];
  if (!tr) return;
  const td = tr.cells[colIdx + 1]; // +1 to skip the row-number cell
  if (!td) return;
  td.focus();
  placeCaretAtEnd(td);
}

function placeCaretAtEnd(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function isCaretAtEnd(el) {
  const sel = window.getSelection();
  if (!sel.rangeCount) return true;
  return sel.getRangeAt(0).endOffset >= el.textContent.length;
}

function isCaretAtStart(el) {
  const sel = window.getSelection();
  if (!sel.rangeCount) return true;
  return sel.getRangeAt(0).startOffset === 0;
}

// Fill the table with data from a 2D array of strings.
function loadGrid(grid) {
  const numRows = Math.max(grid.length + 3, INITIAL_ROWS);
  const numCols = Math.max(Math.max(...grid.map(r => r.length), 0) + 1, INITIAL_COLS);

  buildTable(numRows, numCols);

  const tbody = document.getElementById('editor-body');
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const cell = tbody.rows[r] && tbody.rows[r].cells[c + 1];
      if (cell) cell.textContent = grid[r][c];
    }
  }

  updateJsonOutput();
}

// Add one empty column to the right of all existing columns.
function addColumn() {
  const headers = document.getElementById('col-header-row');
  const tbody   = document.getElementById('editor-body');
  const newIdx  = headers.cells.length - 1;

  const th = document.createElement('th');
  th.textContent = colLabel(newIdx);
  headers.appendChild(th);

  for (const tr of tbody.rows) {
    tr.appendChild(makeCell());
  }
}


// =============================================================================
// === UI GLUE ===
//
// This section wires together the PARSER and EDITOR with the actual page:
// buttons, file input, drag-and-drop, JSON rendering, copy button.
// =============================================================================

// The example data that loads on startup (two objects → output is an array).
const EXAMPLE_CSV =
`name,Alice
age,30
hobbies,,reading,cooking
address,,
,city,NYC
,zip,10001
,,
name,Bob
age,25
hobbies,,gaming,hiking
address,,
,city,Austin
,zip,78701`;

// Wrap JSON tokens in <span> elements for syntax highlighting.
// This is just a regex that matches the four main token types in JSON.
function highlight(json) {
  return json.replace(
    /("(\\u[\da-fA-F]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g,
    match => {
      let cls = 'n'; // number
      if (/^"/.test(match)) {
        cls = /:$/.test(match) ? 'k' : 's'; // key or string
      } else if (/true|false/.test(match)) {
        cls = 'b'; // boolean
      } else if (/null/.test(match)) {
        cls = 'z'; // null
      }
      return `<span class="j-${cls}">${match}</span>`;
    }
  );
}

// Read the current grid, parse it, and update the JSON panel.
function updateJsonOutput() {
  const grid    = getGridData();
  const csv     = gridToCsv(grid);
  const output  = document.getElementById('json-output');
  const status  = document.getElementById('status-text');

  try {
    const result = csvToJson(csv);

    if (result === null || (typeof result === 'object' && !Array.isArray(result) && Object.keys(result).length === 0)) {
      output.innerHTML = '<span class="j-empty">// empty — start typing in the grid</span>';
      status.textContent = 'Ready.';
      return;
    }

    const jsonStr = JSON.stringify(result, null, 2);
    output.innerHTML = highlight(jsonStr);

    const count = Array.isArray(result)
      ? `${result.length} object${result.length !== 1 ? 's' : ''}`
      : '1 object';
    status.textContent = `Parsed → ${count}`;

  } catch (err) {
    output.innerHTML = `<span class="j-err">// Error: ${err.message}</span>`;
    status.textContent = `Error: ${err.message}`;
  }
}

// Load a raw CSV string into the grid.
function loadCsvText(text) {
  const lines = text.split('\n');
  const grid  = lines.map(parseCSVLine);
  const maxLen = Math.max(...grid.map(r => r.length), 0);
  const normalized = grid.map(r => {
    while (r.length < maxLen) r.push('');
    return r;
  });
  loadGrid(normalized);
}

// Wire everything up once the page is ready.
function init() {
  buildTable(INITIAL_ROWS, INITIAL_COLS);
  loadCsvText(EXAMPLE_CSV);

  document.getElementById('btn-add-row').addEventListener('click', () => {
    const tbody = document.getElementById('editor-body');
    tbody.appendChild(makeRow(
      document.getElementById('col-header-row').cells.length - 1,
      tbody.rows.length + 1
    ));
  });

  document.getElementById('btn-add-col').addEventListener('click', addColumn);

  document.getElementById('btn-clear').addEventListener('click', () => {
    document.querySelectorAll('.data-cell').forEach(td => td.textContent = '');
    updateJsonOutput();
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    // Save current values, rebuild at default size, restore what still fits
    const saved = getGridData();
    buildTable(INITIAL_ROWS, INITIAL_COLS);
    const tbody = document.getElementById('editor-body');
    for (let r = 0; r < Math.min(saved.length, INITIAL_ROWS); r++) {
      for (let c = 0; c < Math.min(saved[r].length, INITIAL_COLS); c++) {
        if (tbody.rows[r] && tbody.rows[r].cells[c + 1]) {
          tbody.rows[r].cells[c + 1].textContent = saved[r][c];
        }
      }
    }
    updateJsonOutput();
  });

  document.getElementById('btn-example').addEventListener('click', () => {
    loadCsvText(EXAMPLE_CSV);
  });

  document.getElementById('file-input').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => loadCsvText(ev.target.result);
    reader.readAsText(file);
    e.target.value = ''; // reset so the same file can be re-loaded
  });

  document.getElementById('btn-copy').addEventListener('click', () => {
    const text = document.getElementById('json-output').textContent;
    navigator.clipboard.writeText(text).then(() => {
      const msg = document.getElementById('copy-msg');
      msg.textContent = 'Copied!';
      setTimeout(() => msg.textContent = '', 1500);
    });
  });

  // Drag-and-drop: accept .csv files dropped anywhere on the page
  const dropZone = document.getElementById('drop-zone');

  document.body.addEventListener('dragover', e => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });

  document.body.addEventListener('dragleave', e => {
    if (!e.relatedTarget || e.relatedTarget === document.documentElement) {
      dropZone.classList.remove('drag-over');
    }
  });

  document.body.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = ev => loadCsvText(ev.target.result);
      reader.readAsText(file);
    }
  });
}

document.addEventListener('DOMContentLoaded', init);
