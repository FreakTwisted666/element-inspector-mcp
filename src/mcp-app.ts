/**
 * Element Inspector MCP App
 * Allows interactive element inspection of development servers
 */

import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import "./styles.css";

// DOM Elements
const mainEl = document.querySelector(".main") as HTMLElement;
const iframeContainer = document.querySelector(".iframe-container") as HTMLElement;
const devServerIframe = document.getElementById("dev-server-iframe") as HTMLIFrameElement;
const urlInput = document.getElementById("url-input") as HTMLInputElement;
const loadUrlBtn = document.getElementById("load-url-btn") as HTMLButtonElement;
const inspectModeBtn = document.getElementById("inspect-mode-btn") as HTMLButtonElement;
const statusText = document.getElementById("status-text") as HTMLDivElement;
const elementInfo = document.getElementById("element-info") as HTMLDivElement;
const sendToClaudeBtn = document.getElementById("send-to-claude-btn") as HTMLButtonElement;
const clearHistoryBtn = document.getElementById("clear-history-btn") as HTMLButtonElement;
const inspectedElementsList = document.getElementById("inspected-elements-list") as HTMLDivElement;

interface InspectedElement {
  tagName: string;
  id?: string;
  classes: string[];
  text?: string;
  attributes: Record<string, string>;
  styles?: Record<string, string>;
  position: { x: number; y: number; width: number; height: number };
  timestamp: number;
}

let isInspectMode = false;
let inspectedElements: InspectedElement[] = [];
let currentDevServerUrl = "";

// Handle host context changes
function handleHostContextChanged(ctx: McpUiHostContext) {
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
  if (ctx.styles?.css?.fonts) {
    applyHostFonts(ctx.styles.css.fonts);
  }
  if (ctx.safeAreaInsets) {
    const { top, right, bottom, left } = ctx.safeAreaInsets;
    mainEl.style.paddingTop = `${top}px`;
    mainEl.style.paddingRight = `${right}px`;
    mainEl.style.paddingBottom = `${bottom}px`;
    mainEl.style.paddingLeft = `${left}px`;
  }
}

// Extract element information
function extractElementInfo(element: HTMLElement): InspectedElement {
  const rect = element.getBoundingClientRect();
  const computedStyles = window.getComputedStyle(element);

  // Extract relevant styles
  const relevantStyles = [
    "display",
    "position",
    "width",
    "height",
    "margin",
    "padding",
    "backgroundColor",
    "color",
    "fontSize",
    "fontWeight",
    "border",
    "zIndex",
  ];

  const styles: Record<string, string> = {};
  relevantStyles.forEach(prop => {
    const value = computedStyles.getPropertyValue(prop);
    if (value) styles[prop] = value;
  });

  // Extract all attributes
  const attributes: Record<string, string> = {};
  for (let i = 0; i < element.attributes.length; i++) {
    const attr = element.attributes[i];
    attributes[attr.name] = attr.value;
  }

  // Get text content (truncated)
  const text = element.textContent?.trim().slice(0, 200) || undefined;

  return {
    tagName: element.tagName.toLowerCase(),
    id: element.id || undefined,
    classes: Array.from(element.classList),
    text,
    attributes,
    styles,
    position: {
      x: rect.x + window.scrollX,
      y: rect.y + window.scrollY,
      width: rect.width,
      height: rect.height,
    },
    timestamp: Date.now(),
  };
}

// Send element data to Claude
async function sendElementToClaude(element: InspectedElement) {
  const message = formatElementMessage(element);

  try {
    await app.sendMessage({
      role: "user",
      content: [{ type: "text", text: message }],
    });

    // Also update model context for better context
    await (app as any).updateModelContext({
      inspectedElement: element,
      lastInspectionTime: new Date().toISOString(),
    });

    updateStatus("Element information sent to Claude!", "success");
  } catch (error) {
    console.error("Error sending element data:", error);
    updateStatus("Failed to send element data to Claude", "error");
  }
}

// Format element information as a readable message
function formatElementMessage(element: InspectedElement): string {
  const parts: string[] = [];
  const urlObj = new URL(currentDevServerUrl);
  const isLocalDev = urlObj.hostname === 'localhost' || urlObj.hostname === '127.0.0.1';
  const domain = urlObj.hostname;

  parts.push(`🎯 Web Element Inspector Report`);
  parts.push(`\n📍 Website: ${domain}${urlObj.pathname !== '/' ? urlObj.pathname : ''}`);
  if (!isLocalDev) {
    parts.push(`🌐 External Site - Analysis Mode`);
  }
  parts.push(`\n🏷️  Tag: ${element.tagName}`);
  parts.push(`📐 Position: (${Math.round(element.position.x)}, ${Math.round(element.position.y)})`);
  parts.push(`📏 Size: ${Math.round(element.position.width)}×${Math.round(element.position.height)}`);

  if (element.id) {
    parts.push(`🆔 ID: #${element.id}`);
  }

  if (element.classes.length > 0) {
    const classList = element.classes.slice(0, 5).join(".");
    parts.push(`📦 Classes: .${classList}${element.classes.length > 5 ? "..." : ""}`);
  }

  if (element.text) {
    const truncatedText = element.text.length > 100 ? element.text.slice(0, 100) + "..." : element.text;
    parts.push(`📝 Text: "${truncatedText}"`);
  }

  // Highlight important attributes for web analysis
  const importantAttrs = ['href', 'src', 'alt', 'title', 'data-*', 'role', 'aria-label', 'type', 'name', 'placeholder'];
  const foundImportantAttrs = Object.entries(element.attributes).filter(([key]) => {
    return importantAttrs.some(attr => attr === key || (attr.endsWith('*') && key.startsWith(attr.slice(0, -1))));
  });

  if (foundImportantAttrs.length > 0) {
    parts.push(`\n🔧 Key Attributes:`);
    foundImportantAttrs.forEach(([key, value]) => {
      let displayValue = value;
      if (value.length > 50) displayValue = value.slice(0, 50) + "...";
      parts.push(`   ${key}: "${displayValue}"`);
    });
  } else if (Object.keys(element.attributes).length > 2) {
    parts.push(`\n🔧 All Attributes:`);
    Object.entries(element.attributes).forEach(([key, value]) => {
      if (key !== "class" && key !== "id" && value.length < 50) {
        parts.push(`   ${key}: "${value}"`);
      }
    });
  }

  if (element.styles && Object.keys(element.styles).length > 0) {
    parts.push(`\n🎨 Key Styles:`);
    const styleEntries = Object.entries(element.styles).slice(0, 8);
    styleEntries.forEach(([prop, value]) => {
      parts.push(`   ${prop}: ${value}`);
    });
  }

  parts.push(`\n⏰ Inspected at: ${new Date(element.timestamp).toLocaleString()}`);

  return parts.join("\n");
}

// Add element to the inspected elements list
function addElementToList(element: InspectedElement) {
  const elementItem = document.createElement("div");
  elementItem.className = "element-item";

  const summary = document.createElement("div");
  summary.className = "element-summary";
  summary.innerHTML = `
    <span class="element-tag">${element.tagName}</span>
    ${element.id ? `<span class="element-id">#${element.id}</span>` : ""}
    ${element.classes.length > 0 ? `<span class="element-classes">.${element.classes[0]}${element.classes.length > 1 ? "..." : ""}</span>` : ""}
    <span class="element-time">${new Date(element.timestamp).toLocaleTimeString()}</span>
  `;

  const actions = document.createElement("div");
  actions.className = "element-actions";

  const sendBtn = document.createElement("button");
  sendBtn.className = "send-btn";
  sendBtn.textContent = "Send to Claude";
  sendBtn.onclick = () => sendElementToClaude(element);

  const removeBtn = document.createElement("button");
  removeBtn.className = "remove-btn";
  removeBtn.textContent = "Remove";
  removeBtn.onclick = () => {
    inspectedElements = inspectedElements.filter(e => e.timestamp !== element.timestamp);
    elementItem.remove();
  };

  actions.appendChild(sendBtn);
  actions.appendChild(removeBtn);

  elementItem.appendChild(summary);
  elementItem.appendChild(actions);

  inspectedElementsList.appendChild(elementItem);
  inspectedElementsList.scrollTop = inspectedElementsList.scrollHeight;
}

// Update status message
function updateStatus(message: string, type: "info" | "success" | "error" = "info") {
  statusText.textContent = message;
  statusText.className = `status ${type}`;
  setTimeout(() => {
    if (statusText.textContent === message) {
      statusText.textContent = "Ready to inspect elements";
      statusText.className = "status info";
    }
  }, 3000);
}

// Setup element inspection in the iframe
function setupInspectionInIframe() {
  try {
    const iframeDoc = devServerIframe.contentDocument;
    if (!iframeDoc) {
      updateStatus("Cannot access iframe content (CORS restriction)", "error");
      return;
    }

    // Create overlay for highlighting elements
    let overlay = iframeDoc.getElementById("inspector-overlay") as HTMLDivElement;
    if (!overlay) {
      overlay = iframeDoc.createElement("div");
      overlay.id = "inspector-overlay";
      overlay.style.cssText = `
        position: absolute;
        pointer-events: none;
        border: 2px solid #ff6b6b;
        background-color: rgba(255, 107, 107, 0.1);
        z-index: 999999;
        display: none;
        transition: all 0.1s ease;
      `;
      iframeDoc.body.appendChild(overlay);
    }

    // Mouse move handler for highlighting
    const handleMouseMove = (e: MouseEvent) => {
      if (!isInspectMode) return;

      const target = e.target as HTMLElement;
      if (target && target !== overlay) {
        const rect = target.getBoundingClientRect();
        const scrollLeft = iframeDoc.documentElement.scrollLeft || iframeDoc.body.scrollLeft;
        const scrollTop = iframeDoc.documentElement.scrollTop || iframeDoc.body.scrollTop;

        overlay.style.display = "block";
        overlay.style.left = `${rect.left + scrollLeft}px`;
        overlay.style.top = `${rect.top + scrollTop}px`;
        overlay.style.width = `${rect.width}px`;
        overlay.style.height = `${rect.height}px`;
      }
    };

    // Click handler for element selection
    const handleClick = (e: MouseEvent) => {
      if (!isInspectMode) return;

      e.preventDefault();
      e.stopPropagation();

      const target = e.target as HTMLElement;
      if (target && target !== overlay) {
        const elementInfo = extractElementInfo(target);
        inspectedElements.push(elementInfo);
        addElementToList(elementInfo);

        // Visual feedback
        overlay.style.borderColor = "#51cf66";
        overlay.style.backgroundColor = "rgba(81, 207, 102, 0.2)";

        setTimeout(() => {
          overlay.style.borderColor = "#ff6b6b";
          overlay.style.backgroundColor = "rgba(255, 107, 107, 0.1)";
        }, 500);

        updateStatus(`Inspected: ${elementInfo.tagName}`, "success");
      }
    };

    // Remove old listeners
    iframeDoc.removeEventListener("mousemove", iframeDoc.onmousemove as any);
    iframeDoc.removeEventListener("click", iframeDoc.onclick as any);

    // Add new listeners
    iframeDoc.addEventListener("mousemove", handleMouseMove);
    iframeDoc.addEventListener("click", handleClick, true);

    updateStatus("Inspection mode activated in iframe", "success");
  } catch (error) {
    console.error("Error setting up inspection:", error);
    updateStatus("Error: Could not setup inspection in iframe", "error");
  }
}

// Toggle inspect mode
function toggleInspectMode() {
  isInspectMode = !isInspectMode;

  if (isInspectMode) {
    inspectModeBtn.classList.add("active");
    inspectModeBtn.textContent = "🎯 Inspecting... (click to disable)";
    devServerIframe.style.pointerEvents = "auto";
    setupInspectionInIframe();
  } else {
    inspectModeBtn.classList.remove("active");
    inspectModeBtn.textContent = "🔍 Enable Element Inspection";
    devServerIframe.style.pointerEvents = "none";

    // Hide overlay if exists
    try {
      const iframeDoc = devServerIframe.contentDocument;
      const overlay = iframeDoc?.getElementById("inspector-overlay");
      if (overlay) {
        (overlay as HTMLDivElement).style.display = "none";
      }
    } catch (e) {
      // Ignore CORS errors
    }

    updateStatus("Inspection mode disabled", "info");
  }
}

// Load URL in iframe
function loadUrl() {
  let url = urlInput.value.trim();
  if (!url) {
    updateStatus("Please enter a URL", "error");
    return;
  }

  // Add protocol if missing
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
    urlInput.value = url;
  }

  try {
    const urlObj = new URL(url); // Validate URL
    currentDevServerUrl = url;

    // Check if site might block iframe
    const needsWarning = !url.includes('localhost') && !url.includes('127.0.0.1');

    devServerIframe.src = url;
    updateStatus(`Loading ${urlObj.hostname}...`, "info");

    // Wait for iframe to load, then setup inspection
    devServerIframe.onload = () => {
      if (needsWarning) {
        updateStatus(`Loaded ${urlObj.hostname}. Some sites may block inspection due to security policies.`, "success");
      } else {
        updateStatus(`Loaded ${urlObj.hostname}. Enable inspection to click elements.`, "success");
      }

      if (isInspectMode) {
        setupInspectionInIframe();
      }
    };

    // Handle load errors
    devServerIframe.onerror = () => {
      updateStatus(`Failed to load ${url}. The site may block iframe embedding.`, "error");
    };
  } catch (e) {
    updateStatus("Invalid URL format", "error");
  }
}

// Create app instance
const app = new App({
  name: "Element Inspector",
  version: "1.0.0",
});

// Register handlers BEFORE connecting
app.ontoolinput = (params: any) => {
  console.info("Received tool call input:", params);

  // Extract URL from tool arguments
  if (params.name === "inspect-web-elements" && params.arguments?.url) {
    currentDevServerUrl = params.arguments.url as string;
    urlInput.value = currentDevServerUrl;
    loadUrl();
  }
};

app.ontoolresult = (result) => {
  console.info("Received tool call result:", result);
};

app.onteardown = async () => {
  console.info("App is being torn down");
  return {};
};

app.onerror = console.error;
app.onhostcontextchanged = handleHostContextChanged;

// Event listeners
loadUrlBtn.addEventListener("click", loadUrl);
inspectModeBtn.addEventListener("click", toggleInspectMode);
urlInput.addEventListener("keypress", (e) => {
  if (e.key === "Enter") loadUrl();
});

sendToClaudeBtn.addEventListener("click", async () => {
  if (inspectedElements.length === 0) {
    updateStatus("No elements inspected yet", "error");
    return;
  }

  // Send all inspected elements
  const lastElement = inspectedElements[inspectedElements.length - 1];
  await sendElementToClaude(lastElement);
});

clearHistoryBtn.addEventListener("click", () => {
  inspectedElements = [];
  inspectedElementsList.innerHTML = "";
  updateStatus("Inspection history cleared", "info");
});

// Connect to host
app.connect().then(() => {
  const ctx = app.getHostContext();
  if (ctx) {
    handleHostContextChanged(ctx);
  }

  // Check if tool was called with arguments
  const toolInput = app.getHostContext();
  if (toolInput) {
    console.info("Initial host context received");
  }
}).catch(console.error);
