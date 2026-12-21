import { Plus, Trash2 } from "lucide-react";

const colourPresets = {
  Black: "#171717",
  White: "#ffffff",
  Grey: "#808080",
  Beige: "#d6c9ad",
  Cream: "#fff4dc",
  Brown: "#70513c",
  Olive: "#69725b",
  Green: "#3f7354",
  Navy: "#222c47",
  Blue: "#426b9f",
  Red: "#b72d3a",
  Pink: "#d788a0",
  Purple: "#79588d",
};
const sizes = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL", "One size"];
const defaultHex = "#b9ae9c";
const hexPattern = /^#[0-9a-f]{6}$/i;

function newStockRow(id, colourId = "") {
  return { id, size: "", customSize: false, colourId, stock: "0", sku: "" };
}

export function createInventory(product) {
  const colours = (product?.colors || []).map(({ name, hex }, index) => ({
    id: String(index), name, hex: hex || defaultHex,
  }));
  const rows = (product?.variants || []).map(({ size, color, stock, sku }, index) => ({
    id: String(colours.length + index),
    size,
    customSize: !sizes.includes(size),
    colourId: colours.find(({ name }) => name === color)?.id || "",
    stock: String(stock ?? 0),
    sku: sku || "",
  }));
  if (!rows.length) rows.push(newStockRow(String(colours.length), colours.length === 1 ? colours[0].id : ""));
  return { colours, rows, nextId: colours.length + rows.length };
}

export default function ProductInventory({ inventory, setInventory, disabled }) {
  const { colours, rows } = inventory;
  const namedColours = colours.filter(({ name }) => name.trim());
  const usedColours = new Set(rows.map(({ colourId }) => colourId));
  const colourNames = new Set(namedColours.map(({ name }) => name.trim().toLowerCase()));

  function updateRow(list, id, updates) {
    setInventory((current) => ({
      ...current,
      [list]: current[list].map((row) => row.id === id ? { ...row, ...updates } : row),
    }));
  }

  function removeRow(list, id) {
    setInventory((current) => ({
      ...current,
      [list]: current[list].filter((row) => row.id !== id),
    }));
  }

  function addColour(preset) {
    setInventory((current) => {
      const id = String(current.nextId);
      const colour = preset === "custom"
        ? { id, name: "", hex: defaultHex }
        : { id, name: preset, hex: colourPresets[preset] };
      return {
        ...current,
        nextId: current.nextId + 1,
        colours: [...current.colours, colour],
        rows: current.colours.length ? current.rows : current.rows.map((row) => ({ ...row, colourId: id })),
      };
    });
  }

  function addStockRow() {
    setInventory((current) => {
      const colourId = namedColours.length === 1 ? namedColours[0].id : "";
      return {
        ...current,
        nextId: current.nextId + 1,
        rows: [...current.rows, newStockRow(String(current.nextId), colourId)],
      };
    });
  }

  return (
    <fieldset className="inventory-editor" aria-label="Product inventory" disabled={disabled}>
      <section className="inventory-section" aria-labelledby="product-colours-title">
        <div className="inventory-heading">
          <h3 id="product-colours-title">Colours</h3>
          <select
            className="inventory-colour-menu"
            aria-label="Add a colour"
            value=""
            onChange={(event) => addColour(event.target.value)}
            disabled={colours.length >= 30}
          >
            <option value="" disabled>Add a colour</option>
            {Object.keys(colourPresets).map((name) => (
              <option key={name} value={name} disabled={colourNames.has(name.toLowerCase())}>{name}</option>
            ))}
            <option value="custom">Custom colour…</option>
          </select>
        </div>
        {colours.map((colour, index) => {
          const inUse = usedColours.has(colour.id);
          return (
            <div className="inventory-row inventory-colour-row" role="group" aria-label={`Colour ${index + 1}`} key={colour.id}>
              <label>
                Name
                <input value={colour.name} maxLength={60} required onChange={(event) => updateRow("colours", colour.id, { name: event.target.value })} />
              </label>
              <div className="inventory-swatch-field">
                <label htmlFor={`product-colour-hex-${colour.id}`}>Colour code</label>
                <div className="inventory-swatch-controls">
                  <input
                    type="color"
                    aria-label="Pick swatch colour"
                    value={hexPattern.test(colour.hex) ? colour.hex : defaultHex}
                    onChange={(event) => updateRow("colours", colour.id, { hex: event.target.value })}
                  />
                  <input
                    id={`product-colour-hex-${colour.id}`}
                    value={colour.hex}
                    pattern="#[0-9a-fA-F]{6}"
                    maxLength={7}
                    title="Use a six-digit hex code such as #69725B."
                    required
                    onChange={(event) => updateRow("colours", colour.id, { hex: event.target.value })}
                  />
                </div>
              </div>
              <button
                className="icon-button inventory-remove"
                type="button"
                aria-label={`Remove colour ${colour.name || index + 1}`}
                title={inUse ? "Change or remove stock rows using this colour first." : "Remove colour"}
                disabled={inUse}
                onClick={() => removeRow("colours", colour.id)}
              ><Trash2 size={16} /></button>
            </div>
          );
        })}
      </section>

      <section className="inventory-section" aria-labelledby="product-stock-title">
        <div className="inventory-heading">
          <h3 id="product-stock-title">Sizes &amp; stock</h3>
          <button className="admin-secondary" type="button" onClick={addStockRow} disabled={rows.length >= 200}>
            <Plus size={16} /> Add stock row
          </button>
        </div>
        {rows.map((row, index) => (
          <div className="inventory-row inventory-stock-row" role="group" aria-label={`Stock row ${index + 1}`} key={row.id}>
            <div className="inventory-size-fields">
              <div className="inventory-field">
                <label htmlFor={`product-stock-size-${row.id}`}>Size</label>
                <select id={`product-stock-size-${row.id}`} value={row.customSize ? "custom" : row.size} required onChange={(event) => {
                  const size = event.target.value;
                  updateRow("rows", row.id, { size: size === "custom" ? "" : size, customSize: size === "custom" });
                }}>
                  <option value="" disabled>Select size</option>
                  {sizes.map((size) => <option key={size}>{size}</option>)}
                  <option value="custom">Custom size…</option>
                </select>
              </div>
              {row.customSize && <label>
                Custom size
                <input value={row.size} maxLength={30} required onChange={(event) => updateRow("rows", row.id, { size: event.target.value })} />
              </label>}
            </div>
            <div className="inventory-field">
              <label htmlFor={`product-stock-colour-${row.id}`}>Colour</label>
              <select id={`product-stock-colour-${row.id}`} value={row.colourId} required onChange={(event) => updateRow("rows", row.id, { colourId: event.target.value })}>
                <option value="" disabled>{namedColours.length ? "Select colour" : "Add a colour first"}</option>
                {colours.map(({ id, name }) => (
                  <option key={id} value={id} disabled={!name.trim()}>{name.trim() || "Unnamed colour"}</option>
                ))}
              </select>
            </div>
            <label>
              Stock
              <input type="number" min="0" max="100000" step="1" value={row.stock} required onChange={(event) => updateRow("rows", row.id, { stock: event.target.value })} />
            </label>
            <label>
              <span>SKU <small>(optional)</small></span>
              <input value={row.sku} maxLength={80} onChange={(event) => updateRow("rows", row.id, { sku: event.target.value })} />
            </label>
            <button className="icon-button inventory-remove" type="button" aria-label={`Remove stock row ${index + 1}`} onClick={() => removeRow("rows", row.id)}>
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </section>
    </fieldset>
  );
}
