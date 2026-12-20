const CONNECTIONS = [
  {
    id: "conn-web-server",
    from: "web-ui",
    to: "server",
    label: "HTTP / REST API",
  },
  {
    id: "conn-voice-server",
    from: "voice-ui",
    to: "server",
    label: "Voice Agent API",
  },
  {
    id: "conn-server-db",
    from: "server",
    to: "db",
    label: "Read / Write",
  },
];

const diagram = document.getElementById("diagram");
const svg = document.getElementById("arrows-layer");
const nodes = Array.from(document.querySelectorAll(".node"));

let lockedNodeId = null;

function createSvgElement(tag, attrs = {}) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  return el;
}

function getAnchorPoints(fromRect, toRect, containerRect) {
  const isStacked = window.innerWidth <= 1050;

  if (isStacked) {
    const startX = fromRect.left + fromRect.width / 2 - containerRect.left;
    const startY = fromRect.bottom - containerRect.top + 4;
    const endX = toRect.left + toRect.width / 2 - containerRect.left;
    const endY = toRect.top - containerRect.top - 4;
    return { startX, startY, endX, endY, isStacked };
  }

  const startX = fromRect.right - containerRect.left + 4;
  const startY = fromRect.top + fromRect.height / 2 - containerRect.top;
  const endX = toRect.left - containerRect.left - 4;
  const endY = toRect.top + toRect.height / 2 - containerRect.top;
  return { startX, startY, endX, endY, isStacked };
}

function drawArrows() {
  // Remove previous dynamic elements while keeping <defs>
  Array.from(svg.children).forEach((child) => {
    if (child.tagName.toLowerCase() !== "defs") {
      child.remove();
    }
  });

  const containerRect = diagram.getBoundingClientRect();

  CONNECTIONS.forEach((conn) => {
    const fromEl = document.getElementById(`node-${conn.from}`);
    const toEl = document.getElementById(`node-${conn.to}`);
    if (!fromEl || !toEl) return;

    const fromRect = fromEl.getBoundingClientRect();
    const toRect = toEl.getBoundingClientRect();
    const { startX, startY, endX, endY, isStacked } = getAnchorPoints(
      fromRect,
      toRect,
      containerRect
    );

    let d;
    let labelX;
    let labelY;

    if (isStacked) {
      const midY = (startY + endY) / 2;
      d = `M ${startX} ${startY} C ${startX} ${midY}, ${endX} ${midY}, ${endX} ${endY}`;
      labelX = (startX + endX) / 2;
      labelY = midY;
    } else {
      const midX = (startX + endX) / 2;
      d = `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`;
      labelX = midX;
      labelY = (startY + endY) / 2;
    }

    const group = createSvgElement("g", {
      "data-from": conn.from,
      "data-to": conn.to,
      id: conn.id,
    });

    const path = createSvgElement("path", {
      d,
      class: "arrow-path",
      "marker-start": "url(#arrow-start)",
      "marker-end": "url(#arrow-end)",
    });

    const paddingX = 14;
    const textWidth = conn.label.length * 8.2 + paddingX * 2;
    const pillHeight = 30;

    const labelBg = createSvgElement("rect", {
      x: labelX - textWidth / 2,
      y: labelY - pillHeight / 2,
      width: textWidth,
      height: pillHeight,
      class: "arrow-label-bg",
    });

    const labelText = createSvgElement("text", {
      x: labelX,
      y: labelY + 1,
      class: "arrow-label-text",
    });
    labelText.textContent = conn.label;

    group.appendChild(path);
    group.appendChild(labelBg);
    group.appendChild(labelText);
    svg.appendChild(group);
  });

  if (lockedNodeId) {
    applyHighlight(lockedNodeId);
  }
}

function applyHighlight(activeNodeId) {
  const connectedNodes = new Set([activeNodeId]);

  CONNECTIONS.forEach((conn) => {
    const group = document.getElementById(conn.id);
    if (!group) return;

    const path = group.querySelector(".arrow-path");
    const bg = group.querySelector(".arrow-label-bg");
    const text = group.querySelector(".arrow-label-text");

    const isConnected = conn.from === activeNodeId || conn.to === activeNodeId;

    if (isConnected) {
      connectedNodes.add(conn.from);
      connectedNodes.add(conn.to);
      path.classList.add("active");
      path.classList.remove("dimmed");
      path.setAttribute("marker-start", "url(#arrow-start-active)");
      path.setAttribute("marker-end", "url(#arrow-end-active)");
      bg.classList.add("active");
      bg.classList.remove("dimmed");
      text.classList.remove("dimmed");
    } else {
      path.classList.remove("active");
      path.classList.add("dimmed");
      path.setAttribute("marker-start", "url(#arrow-start)");
      path.setAttribute("marker-end", "url(#arrow-end)");
      bg.classList.remove("active");
      bg.classList.add("dimmed");
      text.classList.add("dimmed");
    }
  });

  nodes.forEach((node) => {
    const id = node.dataset.node;
    if (connectedNodes.has(id)) {
      node.classList.add("active");
      node.classList.remove("dimmed");
    } else {
      node.classList.remove("active");
      node.classList.add("dimmed");
    }
  });
}

function clearHighlight() {
  nodes.forEach((node) => {
    node.classList.remove("active", "dimmed");
  });

  CONNECTIONS.forEach((conn) => {
    const group = document.getElementById(conn.id);
    if (!group) return;

    const path = group.querySelector(".arrow-path");
    const bg = group.querySelector(".arrow-label-bg");
    const text = group.querySelector(".arrow-label-text");

    path.classList.remove("active", "dimmed");
    path.setAttribute("marker-start", "url(#arrow-start)");
    path.setAttribute("marker-end", "url(#arrow-end)");
    bg.classList.remove("active", "dimmed");
    text.classList.remove("dimmed");
  });
}

nodes.forEach((node) => {
  const id = node.dataset.node;

  node.addEventListener("mouseenter", () => {
    if (!lockedNodeId) applyHighlight(id);
  });

  node.addEventListener("mouseleave", () => {
    if (!lockedNodeId) clearHighlight();
  });

  node.addEventListener("click", (e) => {
    e.stopPropagation();
    if (lockedNodeId === id) {
      lockedNodeId = null;
      clearHighlight();
    } else {
      lockedNodeId = id;
      applyHighlight(id);
    }
  });
});

document.addEventListener("click", () => {
  if (lockedNodeId) {
    lockedNodeId = null;
    clearHighlight();
  }
});

window.addEventListener("load", drawArrows);
window.addEventListener("resize", drawArrows);
