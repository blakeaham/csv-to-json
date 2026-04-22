# PRD: CSV → JSON (the bad design one)

## The Joke

"I hate JSON, I just don't get it, so I made THIS."

Instead of writing JSON directly, you lay your data out in a spreadsheet. The **column position** of a cell encodes the **nesting depth** in JSON. You save it as a `.csv` file (or type it in the grid right there), and out comes valid JSON.

It's cursed. It's logical. It works.

---

## Spatial Rules

These are the only rules. Column A = depth 0, Column B = depth 1, etc.

| What you put in the CSV grid | What comes out in JSON |
|---|---|
| `key \| value` (cols N and N+1 both filled) | `"key": "value"` |
| `key \| (blank) \| a \| b \| c` (blank at N+1, values at N+2+) | `"key": ["a", "b", "c"]` |
| `key \| (blank)` and the rows below are shifted right one column | `"key": { ...nested object... }` |
| A blank row between two data sections | Sibling objects → output becomes `[{...}, {...}]` |

### Example

```
A         B        C        D
name      Alice
age       30
hobbies            reading  cooking
address
          city     NYC
          zip      10001
```

Produces:
```json
{
  "name": "Alice",
  "age": 30,
  "hobbies": ["reading", "cooking"],
  "address": {
    "city": "NYC",
    "zip": "10001"
  }
}
```

Add a blank row + a second block for Bob → output becomes `[{Alice}, {Bob}]`.

---

## What It Is

- **Web app** — runs in the browser, served by a tiny Node.js/Express server
- **Two panels:** left = spreadsheet editor, right = live JSON output
- **Input methods:** type directly into the grid, or drop/upload a `.csv` file
- **Containerized:** ships as a Docker image (good intro to Docker concepts)

---

## Aesthetic

**Outer shell:** Windows 98 / Web 1.0 chrome
- Classic teal desktop background
- Raised/inset window border
- Blue gradient title bar with fake minimize/maximize/close buttons
- Fake menu bar, toolbar with Win98-style buttons
- Status bar at the bottom

**Inner content:** Modern and clean
- Dark theme JSON output with syntax highlighting (keys, strings, numbers, booleans)
- Clean spreadsheet grid with column headers (A, B, C...) and row numbers
- Smooth live updates as you type

The tension between the modern output and the clunky chrome IS the joke.

---

## File Structure

```
csv-to-json/
  server.js          ← Express static server (~20 lines, heavily commented)
  public/
    index.html       ← The UI shell (Win98 window, two panels)
    app.js           ← All logic, split into 3 sections:
                         // === PARSER ===    (pure function, no DOM)
                         // === EDITOR ===    (spreadsheet table management)
                         // === UI GLUE ===   (file drop, live update, copy button)
    style.css        ← The aesthetic
  package.json       ← { "dependencies": { "express": "..." } }
  Dockerfile
  .dockerignore
  PRD.md             ← this file
```

---

## How to Run

### Locally (with Node.js)
```bash
npm install
node server.js
# Open http://localhost:3000
```

### With Docker
```bash
docker build -t csv-to-json .
docker run -p 3000:3000 csv-to-json
# Open http://localhost:3000
```

---

## Parser Algorithm (how the magic works)

The parser is a **recursive descent** through the grid. Each depth level "owns" its column.

```
csvToJson(text):
  1. Split text into rows (handle quoted CSV fields)
  2. Split rows into "blocks" at blank rows
  3. If 1 block → return one object
     If N blocks → return array of N objects

parseBlock(rows, depth):
  for each row:
    key = row[depth]
    if key is empty → skip this row

    nextCell = row[depth + 1]

    if nextCell is not empty:
      → simple value:  result[key] = nextCell

    else:
      arrayItems = any non-empty cells at row[depth+2], row[depth+3], ...

      if arrayItems exist:
        → array:  result[key] = [arrayItems]

      else:
        childRows = all following rows where first non-empty col > depth
        → nested object:  result[key] = parseBlock(childRows, depth + 1)
```

The parser is a pure function (`csvToJson(text) → object`). You can test it in the browser DevTools console without touching the UI at all.

---

## Value Coercion

The parser automatically coerces cell values:
- `"true"` / `"false"` → boolean
- `"null"` → null
- Numeric strings (`"42"`, `"3.14"`) → number
- Everything else → string

---

## What's Not In Scope (for now)

- Exporting back to CSV from JSON
- Sharing via URL / permalink
- Comments or annotations in the grid
- Schema validation
