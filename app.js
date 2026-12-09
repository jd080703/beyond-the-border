const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[character]));
const format = (value, digits = 3) => Number(value).toFixed(digits);
const percentDifference = (a, b) => {
  const mean = (a + b) / 2;
  return `${format(mean === 0 ? 0 : Math.abs(a - b) / mean * 100, 1)}%`;
};
const colors = { finland: "#b85c24", namibia: "#007a78", highlight: "#6941b5" };
const fieldColors = {access:'#6847b0',services:'#007d88',livelihoods:'#b66c14',movement:'#b34571',participation:'#496da5'};
let pairFieldFilter='all';
let historyMetric='total';

let dataset;
let worldGeo;
let policyCodes;
let countries;
let finland;
let namibia;
let selectedPair;
let selectedMapKey = "Finland";
let mapField = "total";
let mapYear = 2022;
let currentTolerance = 0.005;
let currentMetric = "total";
let pointCache = [];
let heroPointCache = [];
let hoveredPair = null;
let pairSearchOptions = [];

async function init() {
  const read=async(name,path)=>{const embedded=document.getElementById('embedded-'+name);if(embedded)return JSON.parse(embedded.textContent);const response=await fetch(path);if(!response.ok)throw new Error('Cannot load '+path);return response.json()};
  [dataset, worldGeo, policyCodes] = await Promise.all([
    read('dwrap', 'data/dwrap.json'),
    read('world', 'data/world-simplified.geojson'),
    read('policy-codes', 'data/policy-codes-2022.json').catch(() => null)
  ]);
  if (policyCodes?.sourceSha256 !== dataset.summary.sourceSha256) policyCodes = null;
  countries = new Map(dataset.countries.map((country) => [country.id, country]));
  finland = dataset.countries.find((country) => country.name === "Finland");
  namibia = dataset.countries.find((country) => country.name === "Namibia");
  const casePercent = $("#case-movement-percent");
  if (casePercent) casePercent.textContent = percentDifference(finland.scores.movement, namibia.scores.movement);
  selectedPair = dataset.focus.pair;
  selectedMapKey = finland.mapKey;

  setupHeroCloud();
  setupWorldMap();
  setupStoryChart();
  setupStoryObserver();
  setupPairChart();
  setupTimeline();
  renderInspector(selectedPair);
  setupExplorerHistory();
}

function setupHeroCloud() {
  const canvas = $("#hero-cloud");
  const tooltip = $("#hero-tooltip");

  const draw = () => renderHeroCloud();
  canvas.addEventListener("mousemove", (event) => {
    const rectangle = canvas.getBoundingClientRect();
    const x = event.clientX - rectangle.left;
    const y = event.clientY - rectangle.top;
    let nearest = null;
    let nearestDistance = 90;
    for (const point of heroPointCache) {
      const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
      if (distance < nearestDistance) {
        nearest = point;
        nearestDistance = distance;
      }
    }
    if (!nearest) {
      tooltip.hidden = true;
      canvas.style.cursor = "default";
      return;
    }
    canvas.style.cursor = "pointer";
    tooltip.innerHTML = `<strong>${esc(nearest.country.name)}</strong>Overall index ${format(nearest.country.total, 3)}`;
    tooltip.style.left = `${Math.min(x + 12, rectangle.width - 225)}px`;
    tooltip.style.top = `${Math.max(y - 22, 4)}px`;
    tooltip.hidden = false;
  });
  canvas.addEventListener("mouseleave", () => {
    tooltip.hidden = true;
    canvas.style.cursor = "default";
  });
  canvas.addEventListener("click", (event) => {
    const rectangle = canvas.getBoundingClientRect();
    const x = event.clientX - rectangle.left;
    const y = event.clientY - rectangle.top;
    const selected = heroPointCache
      .map((point) => ({ point, distance: (point.x - x) ** 2 + (point.y - y) ** 2 }))
      .sort((a, b) => a.distance - b.distance)[0];
    if (!selected || selected.distance > 100 || !selected.point.country.mapKey) return;
    selectedMapKey = selected.point.country.mapKey;
    renderWorldMap();
    $("#world").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  new ResizeObserver(draw).observe(canvas);
  draw();
}

function renderHeroCloud() {
  const canvas = $("#hero-cloud");
  const rectangle = canvas.getBoundingClientRect();
  if (!rectangle.width || !rectangle.height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rectangle.width * ratio);
  canvas.height = Math.round(rectangle.height * ratio);
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const width = rectangle.width;
  const height = rectangle.height;
  const margin = { top: 28, right: 14, bottom: 34, left: 16 };
  const x = (value) => margin.left + (value / 0.7) * (width - margin.left - margin.right);
  const center = (height - margin.bottom + margin.top) / 2;
  const band = Math.min(118, (height - margin.top - margin.bottom) * 0.42);
  context.clearRect(0, 0, width, height);

  context.strokeStyle = "#d9d6cf";
  context.fillStyle = "#6c6d68";
  context.font = "11px Avenir Next, Helvetica Neue, sans-serif";
  [0, 0.2, 0.4, 0.6].forEach((tick) => {
    const px = x(tick);
    context.beginPath();
    context.moveTo(px, margin.top);
    context.lineTo(px, height - margin.bottom);
    context.stroke();
    context.textAlign = "center";
    context.fillText(tick.toFixed(1), px, height - 10);
  });

  heroPointCache = dataset.countries.map((country) => {
    const seed = [...country.name].reduce((sum, character) => sum + character.charCodeAt(0), 0);
    const jitter = ((seed * 9301 + 49297) % 233280) / 233280 - 0.5;
    return { country, x: x(country.total), y: center + jitter * band * 2 };
  });

  // Position and sequential color encode the same overall score.
  heroPointCache.forEach((point) => {
    const focus=point.country.id===finland.id||point.country.id===namibia.id;
    context.fillStyle=point.country.id===finland.id?colors.finland:point.country.id===namibia.id?colors.namibia:scoreColor(point.country.total);
    context.beginPath();
    if(point.country.id===finland.id)context.rect(point.x-5,point.y-5,10,10);
    else context.arc(point.x,point.y,point.country.id===namibia.id?5:3.7,0,Math.PI*2);
    context.fill();
    context.strokeStyle=focus?'#fff':'rgba(72,48,116,.4)';context.lineWidth=focus?1.5:.6;context.stroke();
  });
  const zeroCount = dataset.countries.filter((country) => country.total === 0).length;
  context.fillStyle = "#79566c";
  context.textAlign = "left";
  context.fillText(`${zeroCount} entities score 0`, margin.left + 5, margin.top + 4);
  context.textAlign = "right";
  context.fillText("Ecuador 0.674", width - margin.right, margin.top + 4);
}

function setupWorldMap() {
  const svg = $("#world-map");
  svg.innerHTML = `<defs><pattern id="no-data" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#e7e5df"></rect><line x1="0" y1="0" x2="0" y2="6" stroke="#d3d0c8" stroke-width="1"></line></pattern></defs>`;

  worldGeo.features
    .filter((feature) => feature.properties.name !== "Antarctica")
    .forEach((feature) => {
      const path = svgElement("path", {
        class: "map-country",
        d: geometryPath(feature.geometry),
        "data-map-key": feature.properties.name,
        tabindex: "0"
      });
      path.addEventListener("mouseenter", showMapTooltip);
      path.addEventListener("mousemove", showMapTooltip);
      path.addEventListener("mouseleave", () => { $("#map-tooltip").hidden = true; });
      path.addEventListener("click", () => {
        selectedMapKey = feature.properties.name;
        renderWorldMap();
      });
      path.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        selectedMapKey = feature.properties.name;
        renderWorldMap();
      });
      svg.append(path);
    });

  $$("[data-map-field]").forEach((button) => {
    button.addEventListener("click", () => {
      mapField = button.dataset.mapField;
      $$("[data-map-field]").forEach((node) => node.classList.toggle("is-active", node === button));
      renderWorldMap();
    });
  });
  $("#map-year").addEventListener("input", (event) => {
    mapYear = Number(event.target.value);
    $("#map-year-label").textContent = mapYear;
    renderWorldMap();
  });
  renderWorldMap();
}

function geometryPath(geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons.map((polygon) => polygon.map(ringPath).join(" ")).join(" ");
}

function ringPath(ring) {
  let previous = null;
  let path = "";
  ring.forEach(([longitude, latitude], index) => {
    const x = ((longitude + 180) / 360) * 1100;
    const y = ((85 - Math.max(-60, Math.min(85, latitude))) / 145) * 570;
    const command = index === 0 || (previous && Math.abs(x - previous.x) > 550) ? "M" : "L";
    path += `${command}${x.toFixed(2)},${y.toFixed(2)}`;
    previous = { x, y };
  });
  return `${path}Z`;
}

function mapRows() {
  return dataset.map.years[String(mapYear)] || [];
}

function mapValueIndex() {
  return dataset.map.columns.indexOf(mapField);
}

function renderWorldMap() {
  const rows = mapRows();
  const index = mapValueIndex();
  const byKey = new Map(rows.map((row) => [row[0], row]));
  $$(".map-country").forEach((path) => {
    const row = byKey.get(path.dataset.mapKey);
    const value = row?.[index];
    path.style.fill = value == null ? "url(#no-data)" : scoreColor(value);
    path.classList.toggle("is-selected", path.dataset.mapKey === selectedMapKey);
    path.setAttribute("aria-label", row ? `${row[1]}, ${fieldLabel(mapField)}, ${format(value)}` : `${path.dataset.mapKey}, no observation`);
  });
  const coverage = dataset.map.coverage[String(mapYear)];
  const missingShape = mapYear === 2022 ? " Yugoslavia is included in the dataset total but has no present-day shape in this map." : " Historical entities without a present-day shape are not drawn.";
  $("#map-caption").textContent = `${coverage.mapped} of ${coverage.total} entities in the ${mapYear} dataset are drawn. Boundaries are present-day and are used only as geographic reference.${missingShape}`;
  renderMapInspector(byKey.get(selectedMapKey));
}

function showMapTooltip(event) {
  const path = event.currentTarget;
  const row = mapRows().find((item) => item[0] === path.dataset.mapKey);
  const tooltip = $("#map-tooltip");
  const figure = path.closest("figure").getBoundingClientRect();
  const value = row?.[mapValueIndex()];
  tooltip.innerHTML = row
    ? `<strong>${esc(row[1])}</strong>${esc(fieldLabel(mapField))} ${format(value, 3)} · ${mapYear}`
    : `<strong>${esc(path.dataset.mapKey)}</strong>No observation in ${mapYear}`;
  tooltip.style.left = `${Math.min(event.clientX - figure.left + 12, figure.width - 230)}px`;
  tooltip.style.top = `${Math.max(event.clientY - figure.top - 12, 4)}px`;
  tooltip.hidden = false;
}

function scoreColor(value) {
  const start = [235, 227, 249];
  const end = [74, 38, 139];
  const t = Math.max(0, Math.min(1, value));
  const rgb = start.map((channel, index) => Math.round(channel + (end[index] - channel) * t));
  return `rgb(${rgb.join(",")})`;
}

function renderMapInspector(row) {
  if (!row) {
    $("#map-country-title").textContent = selectedMapKey;
    $("#map-country-summary").textContent = `No DWRAP observation is attached to this map shape in ${mapYear}.`;
    $("#map-profile").innerHTML = "";
    return;
  }
  const values = Object.fromEntries(dataset.map.columns.map((column, index) => [column, row[index]]));
  $("#map-country-title").textContent = values.country;
  $("#map-country-summary").textContent = `${mapYear} overall score ${format(values.total, 3)}. The map currently shows ${fieldLabel(mapField).toLowerCase()} (${format(values[mapField], 3)}).`;
  $("#map-profile").innerHTML = dataset.fields.map((field) => `<div class="mini-row">
    <span>${esc(field.label)}</span>
    <div class="mini-track" aria-label="${esc(values.country)} ${esc(field.label)} ${format(values[field.key])}">
      <i class="mini-dot" style="left:${values[field.key] * 100}%"></i>
    </div>
    <span class="mini-values">${format(values[field.key])}</span>
  </div>`).join("");
}

function svgElement(name, attributes = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function setupStoryChart() {
  const container = $("#story-chart");
  const svg = svgElement("svg", { viewBox: "0 0 760 520", "aria-hidden": "true" });
  const axis = svgElement("g", { class: "story-axis" });
  const profile = svgElement("g", { class: "profile-group" });
  const codes = svgElement("g", { class: "code-group", opacity: "0" });

  [0, 0.25, 0.5, 0.75, 1].forEach((tick) => {
    const x = storyX(tick);
    axis.append(svgElement("line", { class: "axis-line", x1: x, x2: x, y1: 44, y2: 456 }));
    const label = svgElement("text", { x, y: 484, "text-anchor": "middle", "font-size": 11 });
    label.textContent = tick;
    axis.append(label);
  });

  const rows = [
    { key: "total", label: "Overall score", a: finland.total, b: namibia.total },
    ...dataset.fields.map((field) => ({
      key: field.key,
      label: field.label,
      a: finland.scores[field.key],
      b: namibia.scores[field.key]
    }))
  ];

  rows.forEach((row) => {
    const group = svgElement("g", { class: "profile-data-row", "data-key": row.key });
    const label = svgElement("text", { class: "field-label", x: 0, y: 0 });
    label.textContent = row.label;
    const connector = svgElement("line", { class: "connector", y1: 0, y2: 0, stroke: "#b9b3a8", "stroke-width": 3 });
    const aMark = svgElement("rect", { class: "mark a", width: 14, height: 14, rx: 1, fill: colors.finland });
    const bMark = svgElement("circle", { class: "mark b", r: 7, fill: colors.namibia });
    const aValue = svgElement("text", { class: "value-a", fill: colors.finland, "font-size": 11, "font-weight": 700 });
    const bValue = svgElement("text", { class: "value-b", fill: colors.namibia, "font-size": 11, "font-weight": 700 });
    aValue.textContent = format(row.a);
    bValue.textContent = format(row.b);
    group.append(label, connector, aMark, bMark, aValue, bValue);
    profile.append(group);
  });

  const codeRows = [
    { key: "move", label: "Free movement guarantee", a: finland.movementCodes.move, b: namibia.movementCodes.move },
    { key: "move_cond", label: "Conditions on movement", a: finland.movementCodes.move_cond, b: namibia.movementCodes.move_cond },
    { key: "camp", label: "Designated residence areas", a: finland.movementCodes.camp, b: namibia.movementCodes.camp }
  ];

  codeRows.forEach((row, index) => {
    const y = 155 + index * 105;
    const group = svgElement("g", { class: "code-row", "data-key": row.key });
    const label = svgElement("text", { class: "field-label", x: 0, y: y - 20 });
    label.textContent = row.label;
    group.append(label);
    group.append(svgElement("line", { x1: storyX(0), x2: storyX(1), y1: y, y2: y, stroke: "#b9b3a8", "stroke-width": 3 }));
    group.append(svgElement("rect", { x: codeX(row.a) - 7, y: y - 7, width: 14, height: 14, rx: 1, fill: colors.finland }));
    group.append(svgElement("circle", { cx: codeX(row.b), cy: y, r: 8, fill: colors.namibia }));

    const aText = svgElement("text", { x: codeX(row.a), y: y - 15, "text-anchor": "middle", fill: colors.finland, "font-size": 11, "font-weight": 700 });
    const bText = svgElement("text", { x: codeX(row.b), y: y + 27, "text-anchor": "middle", fill: colors.namibia, "font-size": 11, "font-weight": 700 });
    aText.textContent = `Finland ${row.a}`;
    bText.textContent = `Namibia ${row.b}`;
    group.append(aText, bText);
    codes.append(group);
  });

  [0, 1, 2].forEach((tick) => {
    const text = svgElement("text", { x: codeX(tick), y: 474, "text-anchor": "middle", "font-size": 11 });
    text.textContent = tick;
    codes.append(text);
  });
  const low = svgElement("text", { x: codeX(0), y: 498, "text-anchor": "start", "font-size": 10 });
  low.textContent = "more restrictive / absent";
  const high = svgElement("text", { x: codeX(2), y: 498, "text-anchor": "end", "font-size": 10 });
  high.textContent = "more liberal / unrestricted";
  codes.append(low, high);

  svg.append(axis, profile, codes);
  container.append(svg);
  renderStoryStep(0);
}

function storyX(value) { return 130 + value * 570; }
function codeX(value) { return 130 + (value / 2) * 570; }

function renderStoryStep(step) {
  const chart = $("#story-chart");
  const axis = $(".story-axis", chart);
  const profile = $(".profile-group", chart);
  const codes = $(".code-group", chart);
  const rows = $$(".profile-data-row", chart);

  if (step === 3) {
    axis.style.opacity = "0";
    profile.style.opacity = "0";
    codes.style.opacity = "1";
    $("#story-caption").textContent = "Selected raw movement codes, 2022. These three items use a 0–2 ordinal scale; the meaning of each level depends on the provision.";
    return;
  }

  axis.style.opacity = "1";
  profile.style.opacity = "1";
  codes.style.opacity = "0";

  rows.forEach((group) => {
    const key = group.dataset.key;
    const row = key === "total"
      ? { a: finland.total, b: namibia.total }
      : { a: finland.scores[key], b: namibia.scores[key] };
    const isTotal = key === "total";
    const fieldIndex = dataset.fields.findIndex((field) => field.key === key);
    const y = step === 0 ? 245 : (isTotal ? 68 : 142 + fieldIndex * 67);
    const visible = step === 0 ? isTotal : true;
    const emphasized = step !== 2 || key === "movement" || isTotal;
    const opacity = visible ? (emphasized ? 1 : 0.18) : 0;
    group.style.opacity = opacity;
    group.style.transition = matchMedia("(prefers-reduced-motion: reduce)").matches ? "none" : "opacity 260ms ease, transform 500ms cubic-bezier(.2,.75,.3,1)";
    group.setAttribute("transform", `translate(0 ${y})`);

    const left = Math.min(storyX(row.a), storyX(row.b));
    const right = Math.max(storyX(row.a), storyX(row.b));
    const connector = $(".connector", group);
    connector.setAttribute("x1", left);
    connector.setAttribute("x2", right);
    const aMark = $(".mark.a", group);
    const bMark = $(".mark.b", group);
    aMark.setAttribute("x", storyX(row.a) - 7);
    aMark.setAttribute("y", -7);
    bMark.setAttribute("cx", storyX(row.b));
    bMark.setAttribute("cy", 0);
    $(".value-a", group).setAttribute("x", storyX(row.a));
    $(".value-a", group).setAttribute("y", -13);
    $(".value-a", group).setAttribute("text-anchor", "middle");
    $(".value-b", group).setAttribute("x", storyX(row.b));
    $(".value-b", group).setAttribute("y", 24);
    $(".value-b", group).setAttribute("text-anchor", "middle");
  });

  $("#story-caption").textContent = step === 0
    ? "Overall policy index, 2022. Amber square: Finland. Teal circle: Namibia."
    : step === 1
      ? "The overall index and the five fields are separately weighted 0–1 aggregates. They do not add together."
      : "Movement is highlighted because it is the pair’s largest field gap: 0.5272.";
}

function setupStoryObserver() {
  const steps = $$(".step");
  const observer = new IntersectionObserver((entries) => {
    const visible = entries
      .filter((entry) => entry.isIntersecting)
      .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!visible) return;
    const step = Number(visible.target.dataset.step);
    steps.forEach((node) => node.classList.toggle("is-active", node === visible.target));
    renderStoryStep(step);
  }, { rootMargin: "-28% 0px -48% 0px", threshold: [0.15, 0.4, 0.65] });
  steps.forEach((step) => observer.observe(step));
}

function setupPairChart() {
  for(const key of ['a','b']){
    $('#country-'+key).innerHTML=dataset.countries.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');
    $('#country-'+key).addEventListener('change',()=>{
      const a=Number($('#country-a').value),b=Number($('#country-b').value);
      const pair=dataset.pairs.find(p=>(p.a===a&&p.b===b)||(p.a===b&&p.b===a));
      if(pair)selectPair({...pair,a,b});
    });
  }
  $('#pair-field-filter').addEventListener('change',event=>{pairFieldFilter=event.target.value;renderPairChart()});
  const pairSearch=$('#pair-search');
  const chooseTypedPair=()=>{
    const match=pairSearchOptions.find(option=>option.label===pairSearch.value);
    if(match)selectPair(dataset.pairs.find(pair=>pairKey(pair)===match.key));
  };
  pairSearch.addEventListener('change',chooseTypedPair);
  pairSearch.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();chooseTypedPair()}});
  $('#pair-color-legend').innerHTML=dataset.fields.map(f=>`<span><i style="background:${fieldColors[f.key]}"></i>${esc(f.label)}</span>`).join('');
  const slider = $("#tolerance");
  slider.addEventListener("input", () => {
    currentTolerance = Number(slider.value);
    $("#tolerance-label").textContent = currentTolerance.toFixed(3);
    renderPairChart();
  });

  const canvas = $("#pair-chart");
  const tooltip = $("#pair-tooltip");
  canvas.addEventListener("mousemove", (event) => {
    const rectangle = canvas.getBoundingClientRect();
    const x = event.clientX - rectangle.left;
    const y = event.clientY - rectangle.top;
    hoveredPair = nearestPair(x, y);
    if (!hoveredPair) {
      tooltip.hidden = true;
      canvas.style.cursor = "default";
      return;
    }
    canvas.style.cursor = "pointer";
    const a = countries.get(hoveredPair.a);
    const b = countries.get(hoveredPair.b);
    tooltip.innerHTML = `<strong>${esc(a.name)} and ${esc(b.name)}</strong>Overall gap ${format(hoveredPair.overallGap, 4)}<br>Largest field gap ${format(hoveredPair.largestGap, 3)} (${esc(fieldLabel(hoveredPair.largestField).toLowerCase())})`;
    const figure = canvas.closest("figure").getBoundingClientRect();
    tooltip.style.left = `${Math.min(event.clientX - figure.left + 12, figure.width - 230)}px`;
    tooltip.style.top = `${Math.max(event.clientY - figure.top - 18, 4)}px`;
    tooltip.hidden = false;
  });
  canvas.addEventListener("mouseleave", () => {
    hoveredPair = null;
    tooltip.hidden = true;
    canvas.style.cursor = "default";
  });
  canvas.addEventListener("click", (event) => {
    const rect=canvas.getBoundingClientRect();
    const pair=nearestPair(event.clientX-rect.left,event.clientY-rect.top);
    if(pair)selectPair(pair);
  });
  // The adjacent type-ahead exposes every plotted pair to keyboard and touch users.

  new ResizeObserver(renderPairChart).observe(canvas);
  renderPairChart();
}

function renderPairChart() {
  const canvas = $("#pair-chart");
  const rectangle = canvas.getBoundingClientRect();
  if (!rectangle.width || !rectangle.height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rectangle.width * ratio);
  canvas.height = Math.round(rectangle.height * ratio);
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const width = rectangle.width;
  const height = rectangle.height;
  const margin = { top: 20, right: 16, bottom: 34, left: 42 };
  const x = (value) => margin.left + (value / 0.7) * (width - margin.left - margin.right);
  const y = (value) => margin.top + (1 - value / 0.8) * (height - margin.top - margin.bottom);

  context.clearRect(0, 0, width, height);
  context.font = "11px Avenir Next, Helvetica Neue, sans-serif";
  context.fillStyle = "#74776f";
  context.strokeStyle = "#ddd8cd";
  context.lineWidth = 1;

  [0, 0.2, 0.4, 0.6, 0.8].forEach((tick) => {
    const py = y(tick);
    context.beginPath();
    context.moveTo(margin.left, py);
    context.lineTo(width - margin.right, py);
    context.stroke();
    context.textAlign = "right";
    context.fillText(tick.toFixed(1), margin.left - 8, py + 4);
  });
  [0, 0.2, 0.4, 0.6].forEach((tick) => {
    const px = x(tick);
    context.textAlign = "center";
    context.fillText(tick.toFixed(1), px, height - 10);
  });

  for(const key of ['a','b']){
    const select=$('#country-'+key),other=selectedPair[key==='a'?'b':'a'];
    select.value=selectedPair[key];
    for(const option of select.options)option.disabled=Number(option.value)===other;
  }
  const withinTolerance=dataset.pairs.filter(pair=>pair.overallGap<=currentTolerance);
  const qualifying=withinTolerance.filter(pair=>pairFieldFilter==='all'||pair.largestField===pairFieldFilter);
  const sorted=[...qualifying].sort((a,b)=>b.largestGap-a.largestGap||a.overallGap-b.overallGap||a.a-b.a||a.b-b.b);
  const selectedVisible=qualifying.some(p=>pairKey(p)===pairKey(selectedPair));
  const searchable=[selectedPair].concat(sorted.filter(pair=>pairKey(pair)!==pairKey(selectedPair))).map(pair=>({
    key:pairKey(pair),
    label:`${countries.get(pair.a).name} × ${countries.get(pair.b).name} · ${fieldLabel(pair.largestField)} gap ${format(pair.largestGap)}${pairKey(pair)===pairKey(selectedPair)&&!selectedVisible?' (outside filter)':''}`
  }));
  pairSearchOptions=searchable;
  $('#pair-options').innerHTML=searchable.map(option=>`<option value="${esc(option.label)}"></option>`).join('');
  $('#pair-search').value=searchable.find(option=>option.key===pairKey(selectedPair))?.label||`${countries.get(selectedPair.a).name} × ${countries.get(selectedPair.b).name}`;
  const selectedA=countries.get(selectedPair.a);
  const selectedB=countries.get(selectedPair.b);
  const toleranceHidden=selectedPair.overallGap>currentTolerance+1e-12;
  const fieldHidden=pairFieldFilter!=='all'&&selectedPair.largestField!==pairFieldFilter;
  const requiredTolerance=Math.ceil((selectedPair.overallGap-1e-12)*1000)/1000;
  const toleranceMaximum=Number($('#tolerance').max);
  const visibility=$('#pair-visibility');
  visibility.className=`plot-visibility ${selectedVisible?'is-visible':'is-hidden'}`;
  if(selectedVisible){
    visibility.innerHTML=`<strong>Visible on the scatterplot.</strong><span>${esc(selectedA.name)} × ${esc(selectedB.name)} meets “within ${currentTolerance.toFixed(3)}” and the current field filter. Its point has a dark outline.</span>`;
  }else{
    const reasons=[];
    if(toleranceHidden){
      reasons.push(requiredTolerance<=toleranceMaximum
        ? `Set “within” to at least ${requiredTolerance.toFixed(3)} to show it.`
        : `It would require “within ${requiredTolerance.toFixed(3)}”; this close-pair control stops at ${toleranceMaximum.toFixed(3)}.`);
    }else{
      reasons.push(`Its overall-score gap already meets “within ${currentTolerance.toFixed(3)}.”`);
    }
    if(fieldHidden)reasons.push(`Choose “All largest-gap fields” or “${fieldLabel(selectedPair.largestField)}” in the field filter.`);
    visibility.innerHTML=`<strong>Not shown on the scatterplot.</strong><span>${esc(selectedA.name)} × ${esc(selectedB.name)} has an overall-score gap of ${format(selectedPair.overallGap,4)}. ${esc(reasons.join(' '))}</span>`;
  }
  $('#pair-selection-note').textContent=selectedVisible?'The selected pair is outlined in the scatterplot above.':'The historical comparison still updates even when the selected pair is outside the scatterplot.';
  pointCache = [];

  qualifying.forEach((pair) => {
    const a = countries.get(pair.a);
    const b = countries.get(pair.b);
    const px = x((a.total + b.total) / 2);
    const py = y(pair.largestGap);
    pointCache.push({ x: px, y: py, pair });
    context.beginPath();
    context.arc(px, py, 3.2, 0, Math.PI * 2);
    context.fillStyle=fieldColors[pair.largestField];context.globalAlpha=.62;context.fill();context.globalAlpha=1;
  });

  const focus = qualifying.find((pair) => pairKey(pair) === pairKey(dataset.focus.pair));
  if (focus) drawSpecialPair(context, focus, x, y, colors.highlight, 5.5, false);
  const chosen = qualifying.find((pair) => pairKey(pair) === pairKey(selectedPair));
  if (chosen) drawSpecialPair(context, chosen, x, y, "#20211f", 7.5, true);

  const substantial = qualifying.filter((pair) => pair.largestGap >= 0.25).length;
  $("#pair-count").textContent = `${withinTolerance.length.toLocaleString()} pairs meet the overall-score tolerance; ${qualifying.length.toLocaleString()} are shown by the field filter. ${substantial.toLocaleString()} shown pairs differ by at least 0.25 in a field.`;
}

function drawSpecialPair(context, pair, x, y, color, radius, ring) {
  const a = countries.get(pair.a);
  const b = countries.get(pair.b);
  const px = x((a.total + b.total) / 2);
  const py = y(pair.largestGap);
  context.save();
  context.beginPath();
  context.arc(px, py, radius, 0, Math.PI * 2);
  context.fillStyle = ring ? "#fbfaf7" : color;
  context.fill();
  context.strokeStyle = color;
  context.lineWidth = ring ? 2.5 : 1.5;
  context.stroke();
  context.restore();
}

function nearestPair(x, y) {
  let best = null;
  let bestDistance = 100;
  for (const point of pointCache) {
    const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = point.pair;
    }
  }
  return best;
}

function pairKey(pair) { return [pair.a, pair.b].sort((a, b) => a - b).join("-"); }
function fieldLabel(key) { return key === "total" ? "Overall" : dataset.fields.find((field) => field.key === key)?.label || key; }

function renderInspector(pair) {
  const a = countries.get(pair.a);
  const b = countries.get(pair.b);
  const gaps = dataset.fields.map((field) => ({
    ...field,
    a: a.scores[field.key],
    b: b.scores[field.key],
    gap: Math.abs(a.scores[field.key] - b.scores[field.key])
  }));
  const largest = gaps.find((field) => field.key === pair.largestField);
  $("#selected-pair-title").textContent = `${a.name} and ${b.name}`;
  $("#selected-pair-summary").textContent = `Overall gap ${format(pair.overallGap, 4)}. Their largest field difference is ${largest.label.toLowerCase()} (${format(largest.gap, 3)}). Amber square: ${a.name}. Teal circle: ${b.name}.`;
  $("#selected-profile").innerHTML = gaps.map((field) => {
    const isLargest = field.key === largest.key;
    const left = Math.min(field.a, field.b) * 100;
    const width = field.gap * 100;
    return `<div class="mini-row ${isLargest ? "is-largest" : ""}">
      <span>${esc(field.label)}${isLargest ? `<small class="mini-percent-gap">${percentDifference(field.a, field.b)} difference</small>` : ""}</span>
      <div class="mini-track" aria-label="${esc(field.label)}: ${esc(a.name)} ${format(field.a)}, ${esc(b.name)} ${format(field.b)}">
        <i class="mini-gap" style="left:${left}%;width:${width}%"></i>
        <i class="mini-dot" style="left:${field.a * 100}%"></i>
        <i class="mini-dot b" style="left:${field.b * 100}%"></i>
      </div>
      <span class="mini-values">${format(field.a)}<br>${format(field.b)}</span>
    </div>`;
  }).join("");
  renderPairPolicyCodes(a, b, largest);
}

function renderPairPolicyCodes(a, b, field) {
  const content = $("#pair-policy-codes-content");
  if (!content) return;
  $("#pair-policy-codes-summary").textContent = `See the raw ${field.label.toLowerCase()} codes`;
  const definition = policyCodes?.fields?.[field.key];
  const left = policyCodes?.countries?.[a.id]?.[field.key];
  const right = policyCodes?.countries?.[b.id]?.[field.key];
  if (!definition || !left || !right) {
    content.textContent = "The 2022 provision codes are unavailable for this pair.";
    return;
  }

  const rows = definition.provisions.map(([, label, meanings], index) => {
    const aCode = left[index];
    const bCode = right[index];
    const descriptions = [...new Set([aCode, bCode])].sort((x, y) => x - y).map((code) => (
      code == null ? "<div>— No code in the workbook</div>"
        : `<div><strong>${code}</strong> ${esc(meanings[code])}</div>`
    )).join("");
    return `<tr><th scope="row">${esc(label)}</th><td class="series-label-a">${aCode ?? "—"}</td><td class="series-label-b">${bCode ?? "—"}</td><td>${descriptions}</td></tr>`;
  }).join("");
  content.innerHTML = `
    <p>These ${definition.provisions.length} provisions make up the field in 2022. Each code describes a rule on paper. DWRAP combines the codes into a weighted field score.</p>
    <div class="table-scroll" tabindex="0" role="region" aria-label="${esc(field.label)} codes for ${esc(a.name)} and ${esc(b.name)}">
      <table><thead><tr><th scope="col">DWRAP provision</th><th scope="col" class="series-label-a">${esc(a.name)}</th><th scope="col" class="series-label-b">${esc(b.name)}</th><th scope="col">What the codes mean</th></tr></thead>
      <tbody>${rows}</tbody></table>
    </div>
    <p class="code-source">Definitions from the <a href="${esc(definition.source)}" target="_blank" rel="noopener">DWRAP Technical Guide</a>.</p>`;
}

function setupTimeline() {
  $$(".metric-tabs button").forEach((button) => {
    button.addEventListener("click", () => {
      currentMetric = button.dataset.metric;
      $$(".metric-tabs button").forEach((node) => node.classList.toggle("is-active", node === button));
      renderTimeline();
    });
  });
  renderTimeline();
}

function selectPair(pair){
  if(!pair)return;
  selectedPair=pair;
  historyMetric=pair.largestField;
  $('#pair-history-field').value=historyMetric;
  renderInspector(pair);renderPairChart();renderExplorerHistory();
}

function setupExplorerHistory(){
  $('#pair-history-field').addEventListener('change',event=>{historyMetric=event.target.value;renderExplorerHistory()});
  $('#history-year').addEventListener('input',renderExplorerHistory);
  renderExplorerHistory();
}

function renderTimeline(){
  $('#timeline-chart').innerHTML=timelineSVG(dataset.focus.pair,currentMetric,2022,true);
}

function renderExplorerHistory(){
  const a=countries.get(selectedPair.a),b=countries.get(selectedPair.b),year=Number($('#history-year').value);
  $('#pair-history-title').textContent=`${a.name} and ${b.name} · ${fieldLabel(historyMetric)}`;
  $('#history-year-label').textContent=year;
  $('#pair-history-legend').innerHTML=`<span class="series-label-a">■ ${esc(a.name)} · solid line</span><span class="series-label-b">● ${esc(b.name)} · dashed line</span>`;
  $('#pair-history-chart').innerHTML=timelineSVG(selectedPair,historyMetric,year,false);
  $('#pair-history-readout').textContent=[a,b].map(c=>{const r=dataset.histories[c.id]?.find(r=>r.year===year);return `${c.name} · ${year}: ${r?format(r[historyMetric],4):'No observation'}`}).join(' | ');
}

function timelineSVG(pair,metric,year,showEvents){
  const a=countries.get(pair.a),b=countries.get(pair.b);
  const width=1100,height=420,margin={top:65,right:28,bottom:42,left:55};
  const x=yr=>margin.left+(yr-1951)/71*(width-margin.left-margin.right);
  const y=v=>margin.top+(1-v)*(height-margin.top-margin.bottom);
  let svg=`<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(a.name)} and ${esc(b.name)} ${esc(fieldLabel(metric))} scores, 1951 to 2022">`;
  for(const tick of [0,.25,.5,.75,1])svg+=`<line class="grid-line" x1="${margin.left}" x2="${width-margin.right}" y1="${y(tick)}" y2="${y(tick)}"/><text x="${margin.left-10}" y="${y(tick)+4}" text-anchor="end" font-size="17">${tick}</text>`;
  for(const yr of [1951,1970,1990,2010,2022])svg+=`<text x="${x(yr)}" y="${height-12}" text-anchor="middle" font-size="17">${yr}</text>`;
  if(showEvents){
    for(const [i,event] of [{year:1999,name:'Namibia · Refugees Act'},{year:2004,name:'Finland · Aliens Act'}].entries())svg+=`<line class="event-line" x1="${x(event.year)}" x2="${x(event.year)}" y1="65" y2="${height-margin.bottom}"/><text x="${x(event.year)+(i?8:-8)}" y="${24+i*23}" text-anchor="${i?'start':'end'}" font-size="14">${esc(event.name)} · ${event.year}</text>`;
  }else svg+=`<line class="event-line" x1="${x(year)}" x2="${x(year)}" y1="65" y2="${height-margin.bottom}"/>`;
  [a,b].forEach((c,i)=>{
    const rows=dataset.histories[c.id]||[],r=rows.find(r=>r.year===year);
    svg+=`<path class="series-${i?'b':'a'}" d="${stepPath(rows,metric,x,y)}"/>`;
    if(r)svg+=i?`<circle cx="${x(year)}" cy="${y(r[metric])}" r="5" fill="${colors.namibia}"/>`:`<rect x="${x(year)-5}" y="${y(r[metric])-5}" width="10" height="10" rx="1" fill="${colors.finland}"/>`;
  });
  return svg+'</svg>';
}

function stepPath(rows, metric, x, y) {
  let path = "";
  let previous = null;
  rows.forEach((row) => {
    if (!previous || row.year !== previous.year + 1) {
      path += `M${x(row.year)},${y(row[metric])}`;
    } else {
      path += `H${x(row.year)}V${y(row[metric])}`;
    }
    previous = row;
  });
  return path;
}

init().catch((error) => {
  console.error(error);
  const message = $("#load-error");
  message.hidden = false;
  message.textContent = "The data could not load. Serve this folder over HTTP rather than opening the file directly.";
});

