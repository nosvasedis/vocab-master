/** Ordered A4 blocks. Minimise page count first, then avoid splitting exercises
 * and balance the space left on each page. Forced starts are hard boundaries. */
export function pagePlan(blocks, height, target = 0) {
  const n = blocks.length;
  const layers = [[{ cost: 0 }]];
  for (let count = 1; count <= n; count++) {
    const prev = layers[count - 1], row = [];
    layers.push(row);
    for (let end = count; end <= n; end++) {
      for (let start = end - 1; start >= count - 1; start--) {
        const used = blocks[end - 1].bottom - blocks[start].top;
        if (used > height && start < end - 1) break;
        if (prev[start]) {
          const cost = prev[start].cost + (1 - used / height) ** 2 + (blocks[start].continuation ? 2 : 0);
          if (!row[end] || cost < row[end].cost) row[end] = { cost, start };
        }
        if (blocks[start].force) break;
      }
    }
    if (row[n] && count >= Math.min(target, n)) {
      const pages = [];
      let end = n;
      for (let i = count; i; i--) {
        const start = layers[i][end].start;
        pages.unshift(blocks.slice(start, end));
        end = start;
      }
      return pages;
    }
  }
  return [];
}

export function printSettings(value = {}) {
  const target = Number(value?.target);
  return {
    target: Number.isInteger(target) && target >= 1 && target <= 20 ? target : 0,
    inset: [0, 4, 8].includes(value?.inset) ? value.inset : 0,
    breaks: Array.isArray(value?.breaks) ? value.breaks.filter(Number.isInteger) : [],
    split: value?.split !== false,
  };
}

// A block holds complete DOM nodes. Recreate just their ancestors on each page,
// so table rows and question lines keep their structure and original numbering.
function collect(sheet, settings, height) {
  const blocks = [];
  let pending = [], index = 0;
  function add(nodes, { force = false, continuation = false } = {}) {
    nodes = pending.concat(nodes);
    pending = [];
    const boxes = nodes.map(node => node.getBoundingClientRect());
    blocks.push({ nodes, top: Math.min(...boxes.map(b => b.top)),
      bottom: Math.max(...boxes.map(b => b.bottom)), force, continuation });
  }
  for (const node of sheet.children) {
    if (node.matches(".ws-head,.ws-section")) pending.push(node);
    else if (node.matches(".vocab-table") && node.rows.length) {
      for (const tr of node.rows) add([tr]);
    } else if (node.matches(".key-section")) {
      const grid = node.querySelector(".key-grid");
      pending.push(node.querySelector(".ws-section"));
      const cards = [...grid.children];
      for (let i = 0; i < cards.length; i += 2) add(cards.slice(i, i + 2));
    } else if (node.matches(".ex-block")) {
      node.dataset.exercise = index;
      const force = settings.breaks.includes(index++);
      node.querySelectorAll(".ex-item").forEach((item, i) => { item.dataset.line = i; });
      const lines = [...node.querySelectorAll(":scope > .ex-item")];
      if (lines.length > 1 && (settings.split || node.getBoundingClientRect().height > height)) {
        const children = [...node.children];
        add(children.slice(0, children.indexOf(lines[1])), { force });
        for (const line of lines.slice(1)) add([line], { continuation: true });
      } else add([node], { force });
    } else add([node]);
  }
  if (pending.length) add([]);
  return blocks;
}

function copyPage(sheet, blocks) {
  const page = sheet.cloneNode(false);
  const copies = new Map([[sheet, page]]);
  function container(node) {
    if (!copies.has(node)) {
      const copy = node.cloneNode(false);
      container(node.parentElement).append(copy);
      copies.set(node, copy);
    }
    return copies.get(node);
  }
  for (const block of blocks) {
    for (const node of block.nodes) container(node.parentElement).append(node.cloneNode(true));
  }
  return page;
}

/** Measure at print width, independent of screen zoom. Leave 2mm for borders
 * and Chromium rounding. Never crop content to satisfy a page request. */
export function paginateWorksheet(html, css, value) {
  const settings = printSettings(value);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-200vw;top:0;visibility:hidden;pointer-events:none;width:182mm";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = '<style>' + css + '</style><div class="ws-page">' + html + '</div>';
  document.body.append(host);
  try {
    const box = root.querySelector(".ws-page");
    box.style.paddingInline = settings.inset + "mm";
    const sheet = box.querySelector(".worksheet");
    const height = 267 * 96 / 25.4;
    const measure = scale => {
      sheet.style.zoom = scale / 100;
      const blocks = collect(sheet, settings, height);
      let limit = height, pages, oversized;
      // Recheck the assembled pages. Outer margins and table borders can
      // change when a section moves to the start of a page.
      for (let pass = 0; pass < 3; pass++) {
        pages = pagePlan(blocks, limit, settings.target);
        const copies = pages.map(group => copyPage(sheet, group));
        box.append(...copies);
        const excess = Math.max(...copies.map(page => page.getBoundingClientRect().height - height));
        copies.forEach(page => page.remove());
        oversized = excess > 0;
        if (!oversized || excess > 80) break;
        limit -= excess + 1;
      }
      return { pages, oversized, scale };
    };
    let result = measure(100);
    if ((settings.target && result.pages.length > settings.target) || result.oversized) {
      for (const scale of [95, 90, 85]) {
        const next = measure(scale);
        if ((next.pages.length < result.pages.length && !next.oversized) || (result.oversized && !next.oversized)) result = next;
        if (!result.oversized && (!settings.target || result.pages.length <= settings.target)) break;
      }
    }
    sheet.style.zoom = result.scale / 100;
    const pages = result.pages.map(blocks => {
      const wrapper = box.cloneNode(false);
      wrapper.append(copyPage(sheet, blocks));
      return wrapper.outerHTML;
    });
    return { html: pages.join(""), count: pages.length, scale: result.scale, oversized: result.oversized };
  } finally { host.remove(); }
}
