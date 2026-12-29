function confirmDelete(itemName = "この項目") {
  return new Promise((resolve) => {
    // 二重表示防止
    document.querySelector(".travesia-confirm-backdrop")?.remove();

    const backdrop = document.createElement("div");
    backdrop.className = "travesia-confirm-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");

    backdrop.innerHTML = `
      <div class="travesia-confirm-dialog">
        <p class="travesia-confirm-title">「${escapeHtml(itemName)}」を削除しますか？</p>
        <p class="travesia-confirm-sub">この操作は元に戻せません。</p>
        <div class="travesia-confirm-actions">
          <button type="button" class="travesia-btn-cancel">キャンセル</button>
          <button type="button" class="travesia-btn-danger">削除する</button>
        </div>
      </div>
    `;

    const cleanup = (result) => {
      document.removeEventListener("keydown", onKeyDown);
      backdrop.remove();
      resolve(result);
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape") cleanup(false);
    };

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) cleanup(false);
    });
    backdrop.querySelector(".travesia-btn-cancel").addEventListener("click", () => cleanup(false));
    backdrop.querySelector(".travesia-btn-danger").addEventListener("click", () => cleanup(true));
    document.addEventListener("keydown", onKeyDown);

    document.body.appendChild(backdrop);
    backdrop.querySelector(".travesia-btn-cancel").focus();
  });
}

const CACHE_NAME = "travesia-v1"; // ← ファイルを更新したら v2, v3 に上げる
const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json",
  "./icon-192.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

let editingExpenseId = null;
const STORAGE_KEY = "travel_planner_state_v1";

// 初期プランデータ（必要に応じて追加・変更してください）
const DEFAULT_PLANS = [
  {
    id: 1,
    title: "京都・宇治 1泊2日",
    startDate: "2026-12-20",
    endDate: "2026-12-21"
  },
  {
    id: 2,
    title: "大阪・神戸 日帰り旅",
    startDate: "2026-12-27",
    endDate: "2026-12-27"
  }
];

let plans = loadState(DEFAULT_PLANS);

if (!Array.isArray(plans)) {
  plans = DEFAULT_PLANS;
}

// 画面要素
const portalScreen = document.getElementById("portalScreen");
const createScreen = document.getElementById("createScreen");
const appShell = document.getElementById("appShell");
const bottomBarWrap = document.getElementById("bottomBarWrap");

// 一覧・作成フォーム要素
const planListEl = document.getElementById("planList");
const openCreateBtn = document.getElementById("openCreateBtn");
const backToPortalBtn = document.getElementById("backToPortalBtn");
const createForm = document.getElementById("createForm");
const tripTitleInput = document.getElementById("tripTitle");
const submitPlanBtn = document.getElementById("submitPlanBtn");

// カレンダー要素
const modeStartBtn = document.getElementById("modeStartBtn");
const modeEndBtn = document.getElementById("modeEndBtn");
const startDisplay = document.getElementById("startDisplay");
const endDisplay = document.getElementById("endDisplay");
const prevMonthBtn = document.getElementById("prevMonthBtn");
const nextMonthBtn = document.getElementById("nextMonthBtn");
const calMonthLabel = document.getElementById("calMonthLabel");
const calDowGrid = document.getElementById("calDowGrid");
const calDaysGrid = document.getElementById("calDaysGrid");
const calHint = document.getElementById("calHint");

// メイン画面要素
const switchPlanBtn = document.getElementById("switchPlanBtn");
const headerPlanTitle = document.getElementById("headerPlanTitle");
const tripSummary = document.getElementById("tripSummary");
const navButtons = document.querySelectorAll(".nav-tile");
const views = document.querySelectorAll(".view");

function navigateToView(viewName) {
  const labelMap = {
    spots: ["マップ", "スポット"],
    moves: ["移動"],
    schedule: ["スケジュール"],
    budget: ["費用"],
    packing: ["持ち物"],
    memories: ["写真"],
    home: ["ホーム"]
  };

  const labels = labelMap[viewName] || [viewName];
  const tiles = [...document.querySelectorAll(".nav-tile")];
  const btn = tiles.find((el) => {
    const aria = (el.getAttribute("aria-label") || "").trim();
    return labels.includes(aria) || labels.includes(el.dataset.view);
  });

  if (btn) {
    btn.click();
    return;
  }
  console.warn("遷移先の nav-tile が見つかりません:", viewName);
}

const LINK_VIEW_MAP = {
  spot: { label: "スポットへ", view: "spots" },
  move: { label: "移動へ", view: "moves" }
};

// カレンダー状態
const today = new Date();
let viewYear = today.getFullYear();
let viewMonth = today.getMonth();
let dateMode = "start"; // "start"（出発日選択中） または "end"（帰着日選択中）
let selectedStart = null; // "YYYY-MM-DD"
let selectedEnd = null;   // "YYYY-MM-DD"

// スケジュール状態
let currentPlan = null;
let schedViewYear = today.getFullYear();
let schedViewMonth = today.getMonth();
let selectedScheduleDate = null;

const schedPrevMonthBtn = document.getElementById("schedPrevMonthBtn");
const schedNextMonthBtn = document.getElementById("schedNextMonthBtn");
const schedMonthLabel = document.getElementById("schedMonthLabel");
const schedDowGrid = document.getElementById("schedDowGrid");
const schedDaysGrid = document.getElementById("schedDaysGrid");
const schedCalHint = document.getElementById("schedCalHint");
const schedSelectedDateLabel = document.getElementById("schedSelectedDateLabel");
const schedItemList = document.getElementById("schedItemList");
const schedAddForm = document.getElementById("schedAddForm");
const schedTimeInput = document.getElementById("schedTimeInput");
const schedTextInput = document.getElementById("schedTextInput");
const schedStartTimeInput = document.getElementById("schedStartTimeInput");
const schedEndTimeInput = document.getElementById("schedEndTimeInput");
const schedTimelineAxis = document.getElementById("schedTimelineAxis");
const schedTimelineGrid = document.getElementById("schedTimelineGrid");
const schedTimelineEvents = document.getElementById("schedTimelineEvents");
const schedLineTimeInput = document.getElementById("schedLineTimeInput");
const schedLineTextInput = document.getElementById("schedLineTextInput");
const schedSimpleForm = document.getElementById("schedSimpleForm");
const schedStartInput = document.getElementById("schedStartInput");
const schedEndInput = document.getElementById("schedEndInput");
const schedRangeStartInput = document.getElementById("schedRangeStartInput");
const schedRangeEndInput = document.getElementById("schedRangeEndInput");
const schedRangeTextInput = document.getElementById("schedRangeTextInput");
const schedClearEndBtn = document.getElementById("schedClearEndBtn");

// カテゴリ（タグ）ごとのロゴとテーマカラー定義
const SPOT_TAG_META = {
  "観光": { icon: "🏛️", color: "#2f5d7c", bg: "#e6f0f7" },
  "グルメ": { icon: "🍽️", color: "#c2591b", bg: "#fdf0e6" },
  "カフェ": { icon: "☕", color: "#7c5234", bg: "#f5ede8" },
  "買い物": { icon: "🛍️", color: "#8c3b72", bg: "#f7eaf3" },
  "温泉": { icon: "♨️", color: "#b83227", bg: "#fdecea" },
  "お土産": { icon: "🎁", color: "#2e7d52", bg: "#e8f5ee" },
  "その他": { icon: "📦", color: "#6d4c41", bg: "#f5f5f5" }
};

// 移動手段ごとのアイコン・色・Google Maps travelmode 定義
const MOVE_MODE_META = {
  "電車": { icon: "🚃", color: "#1565c0", bg: "#e3f2fd", gmMode: "transit" },
  "バス": { icon: "🚌", color: "#00838f", bg: "#e0f7fa", gmMode: "transit" },
  "新幹線": { icon: "🚄", color: "#283593", bg: "#e8eaf6", gmMode: "transit" },
  "車": { icon: "🚗", color: "#d84315", bg: "#fbe9e7", gmMode: "driving" },
  "自転車": { icon: "🚲", color: "#2e7d32", bg: "#e8f5e9", gmMode: "bicycling" },
  "徒歩": { icon: "🚶", color: "#5d4037", bg: "#efebe9", gmMode: "walking" },
  "その他": { icon: "📦", color: "#6d4c41", bg: "#f5f5f5", gmMode: "driving" }
};

// 移動画面要素
const openMoveFormBtn = document.getElementById("openMoveFormBtn");
const closeMoveFormBtn = document.getElementById("closeMoveFormBtn");
const moveForm = document.getElementById("moveForm");
const moveFormTitle = document.getElementById("moveFormTitle");
const moveModeSelector = document.getElementById("moveModeSelector");
const moveOriginInput = document.getElementById("moveOriginInput");
const moveDestInput = document.getElementById("moveDestInput");
const moveDateSelect = document.getElementById("moveDateSelect");
const moveDepartTimeInput = document.getElementById("moveDepartTimeInput");
const moveArriveTimeInput = document.getElementById("moveArriveTimeInput");
const moveClearTimeBtn = document.getElementById("moveClearTimeBtn");
const moveFareInput = document.getElementById("moveFareInput");
const moveTransferInput = document.getElementById("moveTransferInput");
const moveSeatInput = document.getElementById("moveSeatInput");
const moveMemoInput = document.getElementById("moveMemoInput");
const moveFilterBar = document.getElementById("moveFilterBar");
const moveListEl = document.getElementById("moveList");

let selectedMoveMode = "電車";
let activeMoveFilter = "ALL";
let editingMoveId = null;

// マップ（スポット）画面要素
const openSpotFormBtn = document.getElementById("openSpotFormBtn");
const closeSpotFormBtn = document.getElementById("closeSpotFormBtn");
const spotForm = document.getElementById("spotForm");
const spotFormTitle = document.getElementById("spotFormTitle");
const spotTagSelector = document.getElementById("spotTagSelector");
const spotNameInput = document.getElementById("spotNameInput");
const spotAddressInput = document.getElementById("spotAddressInput");
const spotSiteInput = document.getElementById("spotSiteInput");
const spotMapUrlInput = document.getElementById("spotMapUrlInput");
const spotVisitDateSelect = document.getElementById("spotVisitDateSelect");
const spotStartTimeInput = document.getElementById("spotStartTimeInput");
const spotEndTimeInput = document.getElementById("spotEndTimeInput");
const spotClearTimeBtn = document.getElementById("spotClearTimeBtn");
const spotCostInput = document.getElementById("spotCostInput");
const spotHoursInput = document.getElementById("spotHoursInput");
const spotMemoInput = document.getElementById("spotMemoInput");
const spotFilterBar = document.getElementById("spotFilterBar");
const spotListEl = document.getElementById("spotList");

let selectedSpotTag = "観光";
let activeSpotFilter = "ALL";
let editingSpotId = null;

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toDateStr(y, m, d) {
  return `${y}-${pad2(m + 1)}-${pad2(d)}`;
}

// 曜日ヘッダー初期化
const dowLabels = ["日", "月", "火", "水", "木", "金", "土"];
dowLabels.forEach((label) => {
  const div = document.createElement("div");
  div.className = "cal-dow";
  div.textContent = label;
  calDowGrid.appendChild(div);
});

// プラン一覧の描画
// ごみ箱アイコン（SVG）を生成するヘルパー
function createTrashIcon() {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const paths = [
    "M3 6h18",
    "M8 6V4h8v2",
    "M19 6l-1 14H6L5 6",
    "M10 11v6",
    "M14 11v6"
  ];

  paths.forEach((d) => {
    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  });

  return svg;
}

// YYYY-MM-DD をローカルの 00:00:00 Date に変換（タイムゾーンずれ防止）
function parsePlanDate(dateStr) {
  if (!dateStr) return null;
  const parts = String(dateStr).split("-");
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (Number.isNaN(y) || Number.isNaN(m) || Number.isNaN(d)) return null;
  return new Date(y, m, d, 0, 0, 0, 0);
}

// プランを「未来（今日以降）」と「過去（今日より前）」に分類してソート
function getCategorizedPlans(planArray) {
  const now = new Date();
  const baseToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const msPerDay = 1000 * 60 * 60 * 24;

  const upcoming = [];
  const past = [];

  (planArray || []).forEach((plan, index) => {
    const startObj = parsePlanDate(plan.startDate);
    const endObj = parsePlanDate(plan.endDate) || startObj;

    // 終了日がある場合は終了日基準、なければ開始日基準で過去判定
    const pastCheckDate = endObj || startObj;
    const isPast = pastCheckDate ? pastCheckDate < baseToday : false;

    const daysUntil = startObj
      ? Math.round((startObj.getTime() - baseToday.getTime()) / msPerDay)
      : null;

    const item = { plan, index, startObj, endObj, daysUntil };
    if (isPast) {
      past.push(item);
    } else {
      upcoming.push(item);
    }
  });

  // 未来のプラン：近い順（開始日が早い順）
  upcoming.sort((a, b) => {
    if (a.startObj && b.startObj) return a.startObj - b.startObj;
    if (a.startObj) return -1;
    if (b.startObj) return 1;
    return a.index - b.index;
  });

  // 過去のプラン：新しい順（開始日が新しい順）
  past.sort((a, b) => {
    if (a.startObj && b.startObj) return b.startObj - a.startObj;
    if (a.startObj) return -1;
    if (b.startObj) return 1;
    return a.index - b.index;
  });

  const nearestUpcoming =
    upcoming.find((item) => item.daysUntil !== null && item.daysUntil >= 0) ||
    upcoming[0] ||
    null;

  return { nearestUpcoming, upcoming, past };
}

// プランカード（削除確認UI付き）を生成するヘルパー
function buildPlanCard(plan, options = {}) {
  const card = document.createElement("div");
  card.className = "plan-card";
  if (options.isPast) card.classList.add("is-past-plan");
  card.setAttribute("role", "button");
  card.tabIndex = 0;

  const infoEl = document.createElement("div");
  infoEl.className = "plan-card-info";

  const titleEl = document.createElement("span");
  titleEl.className = "plan-card-title";
  titleEl.textContent = plan.title;

  const dateEl = document.createElement("span");
  dateEl.className = "plan-card-date";
  dateEl.textContent = `${plan.startDate} 〜 ${plan.endDate}`;

  infoEl.appendChild(titleEl);
  infoEl.appendChild(dateEl);

  const rightWrap = document.createElement("div");
  rightWrap.className = "plan-card-right";

  const palette = getPlanPalette(plan, options.paletteMap);
  card.style.borderLeft = `4px solid ${palette.border}`;
  card.style.background = options.isPast ? "#f5f2ec" : palette.softBg;

  if (options.badgeText) {
  const badge = document.createElement("span");
  badge.className = "portal-plan-badge";
  if (options.isPast) badge.classList.add("is-memory");
  badge.textContent = options.badgeText;
  badge.style.background = options.isPast ? "#e6e0d5" : palette.bg;
  badge.style.color = options.isPast ? "#4b5256" : palette.text;
  rightWrap.appendChild(badge);
  }

  card.style.borderLeft = `4px solid ${palette.border}`;
  card.style.background = options.isPast ? "#f5f2ec" : palette.softBg;

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "plan-delete-btn";
  deleteBtn.setAttribute("aria-label", `${plan.title} を削除`);
  deleteBtn.appendChild(createTrashIcon());

  deleteBtn.addEventListener("click", async (e) => {
    e.stopPropagation();

    const ok = await confirmDelete(plan.title || "このプラン");
    if (!ok) return;

    plans = plans.filter((item) => item.id !== plan.id);
    saveState(plans);
    renderPlanList();
  });

  card.addEventListener("click", () => {
    openAppWithPlan(plan);
  });

  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openAppWithPlan(plan);
    }
  });

  rightWrap.appendChild(deleteBtn);
  card.appendChild(infoEl);
  card.appendChild(rightWrap);
  return card;
}

// ポータル用カレンダーの表示月
let portalCalYear = today.getFullYear();
let portalCalMonth = today.getMonth();

// プランごとに区別するためのパレット（背景・文字・左線/バッジ）
const PORTAL_PLAN_PALETTE = [
  { bg: "#5b7d8c", text: "#ffffff", softBg: "#eaf1f4", border: "#4f6d7a" }, // 藍・スレートブルー
  { bg: "#c47d5a", text: "#ffffff", softBg: "#f9efe9", border: "#b36b48" }, // テラコッタ・煉瓦
  { bg: "#6c8a6b", text: "#ffffff", softBg: "#edf4ed", border: "#597558" }, // セージグリーン
  { bg: "#9c7a54", text: "#ffffff", softBg: "#f6f0e6", border: "#856542" }, // キャメル・砂色
  { bg: "#7d6b91", text: "#ffffff", softBg: "#f1eef5", border: "#69577d" }, // くすみ藤色
  { bg: "#b5656b", text: "#ffffff", softBg: "#f9ecee", border: "#9e5359" }  // ローズ・あずき
];

function toPortalTime(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]).getTime();
}

function buildPlanPaletteMap(planArray) {
  const list = Array.isArray(planArray) ? [...planArray] : [];

  list.sort((a, b) => {
    const ta = toPortalTime(a.startDate);
    const tb = toPortalTime(b.startDate);
    if (ta !== null && tb !== null && ta !== tb) return ta - tb;
    if (ta !== null) return -1;
    if (tb !== null) return 1;
    return String(a.id ?? a.title ?? "").localeCompare(String(b.id ?? b.title ?? ""));
  });

  const paletteMap = new Map();
  const placed = [];
  const n = PORTAL_PLAN_PALETTE.length;
  const dayMs = 24 * 60 * 60 * 1000;

  list.forEach((plan, idx) => {
    const start = toPortalTime(plan.startDate);
    const end = toPortalTime(plan.endDate) ?? start;
    const forbidden = new Set();

    if (placed.length > 0) {
      forbidden.add(placed[placed.length - 1].colorIndex);
    }

    if (start !== null && end !== null) {
      placed.forEach((prev) => {
        if (prev.start === null || prev.end === null) return;
        const overlapsOrTouches =
          start <= prev.end + dayMs && end >= prev.start - dayMs;
        if (overlapsOrTouches) {
          forbidden.add(prev.colorIndex);
        }
      });
    }

    let chosenIndex = idx % n;
    for (let c = 0; c < n; c++) {
      const candidate = (idx + c) % n;
      if (!forbidden.has(candidate)) {
        chosenIndex = candidate;
        break;
      }
    }

    placed.push({ start, end, colorIndex: chosenIndex });
    const key = plan.id ?? plan.title;
    paletteMap.set(key, PORTAL_PLAN_PALETTE[chosenIndex]);
  });

  return paletteMap;
}

function getPlanPalette(plan, paletteMap) {
  const key = plan?.id ?? plan?.title;
  if (paletteMap && key !== undefined && paletteMap.has(key)) {
    return paletteMap.get(key);
  }
  return PORTAL_PLAN_PALETTE[0];
}

// 日付文字列 "YYYY-MM-DD" がどのプランに該当するか判定
function getPlansForPortalDate(dateStr, planArray) {
  const matched = [];
  (planArray || []).forEach((plan) => {
    if (plan.startDate && plan.endDate && dateStr >= plan.startDate && dateStr <= plan.endDate) {
      matched.push(plan);
    }
  });
  return matched;
}

// ポータル用カレンダーセクションを生成
function buildPortalCalendarSection(planArray, paletteMap = new Map()) {
  const now = new Date();
  const todayStr = toDateStr(now.getFullYear(), now.getMonth(), now.getDate());

  const section = document.createElement("section");
  section.className = "portal-section portal-cal-card";

  // ヘッダー（前月・年月ラベル・次月）
  const header = document.createElement("div");
  header.className = "portal-cal-header";

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "portal-cal-nav-btn";
  prevBtn.textContent = "‹";
  prevBtn.setAttribute("aria-label", "前の月");
  prevBtn.addEventListener("click", () => {
    portalCalMonth--;
    if (portalCalMonth < 0) {
      portalCalMonth = 11;
      portalCalYear--;
    }
    renderPlanList();
  });

  const label = document.createElement("div");
  label.className = "portal-cal-month-label";
  label.textContent = `${portalCalYear}年 ${portalCalMonth + 1}月`;

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "portal-cal-nav-btn";
  nextBtn.textContent = "›";
  nextBtn.setAttribute("aria-label", "次の月");
  nextBtn.addEventListener("click", () => {
    portalCalMonth++;
    if (portalCalMonth > 11) {
      portalCalMonth = 0;
      portalCalYear++;
    }
    renderPlanList();
  });

  header.appendChild(prevBtn);
  header.appendChild(label);
  header.appendChild(nextBtn);
  section.appendChild(header);

  // 曜日ヘッダー
  const dowGrid = document.createElement("div");
  dowGrid.className = "portal-cal-grid";
  ["日", "月", "火", "水", "木", "金", "土"].forEach((d, idx) => {
    const dow = document.createElement("div");
    dow.className = "portal-cal-dow";
    if (idx === 0) dow.classList.add("is-sun");
    if (idx === 6) dow.classList.add("is-sat");
    dow.textContent = d;
    dowGrid.appendChild(dow);
  });
  section.appendChild(dowGrid);

  // 日付グリッド
  const daysGrid = document.createElement("div");
  daysGrid.className = "portal-cal-grid";

  const firstDow = new Date(portalCalYear, portalCalMonth, 1).getDay();
  const lastDate = new Date(portalCalYear, portalCalMonth + 1, 0).getDate();
  const prevLastDate = new Date(portalCalYear, portalCalMonth, 0).getDate();

  for (let i = 0; i < 42; i++) {
    let y = portalCalYear;
    let m = portalCalMonth;
    let d;
    let isOther = false;

    if (i < firstDow) {
      m = portalCalMonth - 1;
      if (m < 0) {
        m = 11;
        y--;
      }
      d = prevLastDate - firstDow + 1 + i;
      isOther = true;
    } else if (i < firstDow + lastDate) {
      d = i - firstDow + 1;
    } else {
      m = portalCalMonth + 1;
      if (m > 11) {
        m = 0;
        y++;
      }
      d = i - (firstDow + lastDate) + 1;
      isOther = true;
    }

    const dateStr = toDateStr(y, m, d);
    const matchedPlans = getPlansForPortalDate(dateStr, planArray);

    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "portal-cal-day";
    cell.textContent = d;

    if (isOther) cell.classList.add("is-other");
    if (dateStr === todayStr) cell.classList.add("is-today");

   if (matchedPlans.length > 0) {
      const isPastDay = dateStr < todayStr;
      cell.classList.add("has-trip-day");
      if (isPastDay) cell.classList.add("is-past-trip");

      const palettes = matchedPlans.map((p) => getPlanPalette(p, paletteMap));
      if (palettes.length === 1) {
        cell.style.background = palettes[0].bg;
        cell.style.color = palettes[0].text;
      } else {
        // 複数プランが同じ日に重なったら分割色で表示
        const stops = palettes
          .map((p, idx) => {
            const start = Math.round((idx / palettes.length) * 100);
            const end = Math.round(((idx + 1) / palettes.length) * 100);
            return `${p.bg} ${start}% ${end}%`;
          })
          .join(", ");
        cell.style.background = `linear-gradient(135deg, ${stops})`;
        cell.style.color = "#ffffff";
      }

      cell.title = matchedPlans.map((p) => p.title).join(" / ");
      cell.addEventListener("click", () => {
        openAppWithPlan(matchedPlans[0]);
      });
    } else {
      cell.disabled = true;
    } 

    daysGrid.appendChild(cell);
  }
  section.appendChild(daysGrid);

  // 凡例
  const legend = document.createElement("div");
  legend.className = "portal-cal-legend";
  
  const planLegendHtml = (planArray || [])
    .map((p) => {
      const pal = getPlanPalette(p, paletteMap);
      return `<span><i class="legend-dot" style="background:${pal.bg}"></i>${p.title}</span>`;
    })
    .join("");

  legend.innerHTML = `
    ${planLegendHtml}
    <span><i class="legend-dot is-today"></i>今日</span>
  `;

  section.appendChild(legend);

  return section;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ポータル画面描画：カウントダウン → 未来プラン＋create a new plan → 過去プラン（古い順）
function renderPlanList() {
  planListEl.innerHTML = "";

  const { nearestUpcoming, upcoming, past } = getCategorizedPlans(plans);
  const paletteMap = buildPlanPaletteMap(plans);

  // 1. 一番上：一番近いプランまでの日数カウントダウン
  const countdownCard = document.createElement("div");
  if (nearestUpcoming) {
    const d = nearestUpcoming.daysUntil;
    const daysText = d === 0 ? "今日スタート！" : d > 0 ? `あと ${d} 日` : "予定まもなく";

    countdownCard.className = "portal-countdown-card";
    countdownCard.innerHTML = `
      <div class="portal-countdown-eyebrow">NEXT TRIP COUNTDOWN</div>
      <div class="portal-countdown-main">
        <span class="portal-countdown-days">${daysText}</span>
        <span class="portal-countdown-title">${nearestUpcoming.plan.title}</span>
      </div>
      <div class="portal-countdown-sub">出発日：${nearestUpcoming.plan.startDate}（タップで開く）</div>

      `;
    countdownCard.addEventListener("click", () => {
      openAppWithPlan(nearestUpcoming.plan);
    });
  } else {
    countdownCard.className = "portal-countdown-card is-empty";
    countdownCard.innerHTML = `
      <div class="portal-countdown-eyebrow">NEXT TRIP COUNTDOWN</div>
      <div class="portal-countdown-main">
        <span class="portal-countdown-days">-- 日</span>
        <span class="portal-countdown-title">まだ予定されている旅はありません</span>
      </div>
      <div class="portal-countdown-sub">下のボタンから新しいプランを作りましょう</div>
    `;
  }
  planListEl.appendChild(countdownCard);

  // 1.5. カウントダウンの下：旅行予定が色分けされるカレンダー
  planListEl.appendChild(buildPortalCalendarSection(plans, paletteMap));

  // 2. 未来のプラン（近い順）
  const upcomingSection = document.createElement("section");
  upcomingSection.className = "portal-section";
  upcomingSection.innerHTML = `<h2 class="portal-section-heading">これからのプラン（近い順）</h2>`;

  const upcomingList = document.createElement("div");
  upcomingList.className = "portal-plan-list";
  if (upcoming.length === 0) {
    const empty = document.createElement("p");
    empty.className = "portal-empty-note";
    empty.textContent = "これからの予定はありません。";
    upcomingList.appendChild(empty);
  } else {
    upcoming.forEach(({ plan, daysUntil }) => {
      const badgeText =
        daysUntil === 0 ? "今日" : daysUntil > 0 ? `あと${daysUntil}日` : "予定中";
      upcomingList.appendChild(buildPlanCard(plan, { badgeText, isPast: false, paletteMap}));
    });
  }
  upcomingSection.appendChild(upcomingList);

  // 未来のプランのすぐ下に create a new plan ボタンを配置
  const createBtn = document.createElement("button");
  createBtn.type = "button";
  createBtn.className = "portal-create-plan-btn";
  createBtn.textContent = "＋ create a new plan";
  createBtn.addEventListener("click", () => {
    if (openCreateBtn) {
      openCreateBtn.click();
    } else if (typeof resetCreateForm === "function") {
      resetCreateForm();
      portalScreen.classList.add("is-hidden");
      createScreen.classList.remove("is-hidden");
    }
  });
  upcomingSection.appendChild(createBtn);
  planListEl.appendChild(upcomingSection);

  // 3. 今までのプラン（古い順・振り返り用）
  const pastSection = document.createElement("section");
  pastSection.className = "portal-section";
  pastSection.innerHTML = `<h2 class="portal-section-heading">今までのプラン（新しい順・振り返り）</h2>`;

  const pastList = document.createElement("div");
  pastList.className = "portal-plan-list";
  if (past.length === 0) {
    const empty = document.createElement("p");
    empty.className = "portal-empty-note";
    empty.textContent = "過去のプランはまだありません。";
    pastList.appendChild(empty);
  } else {
    past.forEach(({ plan }) => {
      pastList.appendChild(buildPlanCard(plan, { badgeText: "振り返る", isPast: true, paletteMap }));
    });
  }
  pastSection.appendChild(pastList);
  planListEl.appendChild(pastSection);
}

// 選択したプランでメイン画面＋フッターを開く
function openAppWithPlan(plan) {
  headerPlanTitle.textContent = plan.title;

  tripSummary.innerHTML = "";
  const strong = document.createElement("strong");
  strong.textContent = plan.title;
  tripSummary.appendChild(strong);
  tripSummary.appendChild(document.createElement("br"));
  tripSummary.append(`期間：${plan.startDate} 〜 ${plan.endDate}`);

  portalScreen.classList.add("is-hidden");
  createScreen.classList.add("is-hidden");
  appShell.classList.add("is-visible");
  bottomBarWrap.classList.add("is-visible");

  // ホームタブを初期表示にリセット
  views.forEach((v) => v.classList.toggle("active", v.id === "view-home"));
  navButtons.forEach((b) => b.classList.toggle("is-active", b.dataset.target === "view-home"));
  window.scrollTo(0, 0);

  initHomeTab(plan);
  initScheduleTab(plan);
  initMapTab(plan);
  initMoveTab(plan);
  initBudgetTab(plan);
  initMemoriesTab(plan);
}

// プラン一覧に戻る
function backToPortal() {
  appShell.classList.remove("is-visible");
  bottomBarWrap.classList.remove("is-visible");
  createScreen.classList.add("is-hidden");
  portalScreen.classList.remove("is-hidden");
  renderPlanList();
  window.scrollTo(0, 0);
}

// 作成画面を開くときの状態リセット
function resetCreateForm() {
  createForm.reset();
  selectedStart = null;
  selectedEnd = null;
  dateMode = "start";
  viewYear = today.getFullYear();
  viewMonth = today.getMonth();
  updateDateUI();
  renderCalendar();
}

function updateDateUI() {
  startDisplay.textContent = selectedStart || "未選択";
  endDisplay.textContent = selectedEnd || "未選択";

  modeStartBtn.classList.toggle("is-active", dateMode === "start");
  modeEndBtn.classList.toggle("is-active", dateMode === "end");

  if (dateMode === "start") {
    calHint.textContent = "出発日を選択してください。";
  } else if (!selectedStart) {
    calHint.textContent = "先に「出発日」を選択してください。";
  } else {
    calHint.textContent = `帰着日を選択してください（${selectedStart} より前は選択できません）。`;
  }

  const hasTitle = tripTitleInput.value.trim().length > 0;
  submitPlanBtn.disabled = !(hasTitle && selectedStart && selectedEnd);
}

// カレンダー描画
function renderCalendar() {
  calMonthLabel.textContent = `${viewYear}年 ${viewMonth + 1}月`;
  calDaysGrid.innerHTML = "";

  const firstDow = new Date(viewYear, viewMonth, 1).getDay();
  const lastDate = new Date(viewYear, viewMonth + 1, 0).getDate();
  const prevLastDate = new Date(viewYear, viewMonth, 0).getDate();

  for (let i = 0; i < 42; i++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cal-day";

    let y = viewYear;
    let m = viewMonth;
    let d;

    if (i < firstDow) {
      m = viewMonth - 1;
      if (m < 0) {
        m = 11;
        y = viewYear - 1;
      }
      d = prevLastDate - firstDow + 1 + i;
      btn.classList.add("is-other");
    } else if (i < firstDow + lastDate) {
      d = i - firstDow + 1;
    } else {
      m = viewMonth + 1;
      if (m > 11) {
        m = 0;
        y = viewYear + 1;
      }
      d = i - (firstDow + lastDate) + 1;
      btn.classList.add("is-other");
    }

    const dateStr = toDateStr(y, m, d);
    btn.textContent = d;

    // 帰着日選択モードのとき、出発日より前の日付は暗くして選択不可にする
    const isBeforeStart = dateMode === "end" && selectedStart && dateStr < selectedStart;
    if (isBeforeStart) {
      btn.disabled = true;
      btn.classList.add("is-disabled");
    }

    if (selectedStart && selectedEnd && dateStr > selectedStart && dateStr < selectedEnd && !isBeforeStart) {
      btn.classList.add("is-in-range");
    }

    if (dateStr === selectedStart) {
      btn.classList.add("is-start");
    }

    if (dateStr === selectedEnd) {
      btn.classList.add("is-end");
    }

    btn.addEventListener("click", () => {
      if (btn.disabled) return;

      if (dateMode === "start") {
        selectedStart = dateStr;
        // すでに帰着日が選ばれていて、新しい出発日より前になっていたら帰着日をクリア
        if (selectedEnd && selectedEnd < selectedStart) {
          selectedEnd = null;
        }
        // 出発日を選んだら自動で帰着日選択モードに切り替える
        dateMode = "end";
      } else {
        if (selectedStart && dateStr < selectedStart) return;
        selectedEnd = dateStr;
      }

      updateDateUI();
      renderCalendar();
    });

    calDaysGrid.appendChild(btn);
  }
}

// スケジュール用曜日ヘッダー初期化
if (schedDowGrid && schedDowGrid.children.length === 0) {
  dowLabels.forEach((label) => {
    const div = document.createElement("div");
    div.className = "cal-dow";
    div.textContent = label;
    schedDowGrid.appendChild(div);
  });
}

// 日付が選択中プランの旅行期間内か判定
function isInTripRange(dateStr, plan) {
  if (!plan || !plan.startDate || !plan.endDate) return false;
  return dateStr >= plan.startDate && dateStr <= plan.endDate;
}

// スケジュール画面の初期化（プランを開いたとき・スケジュールタブを押したとき）
function initScheduleTab(plan) {
  if (!plan) return;
  currentPlan = plan;
  if (!currentPlan.schedules) {
    currentPlan.schedules = {};
  }

  // 出発日の月にカレンダーを合わせる
  const [yStr, mStr] = plan.startDate.split("-");
  schedViewYear = Number(yStr);
  schedViewMonth = Number(mStr) - 1;

  // すでに選択中の日付が旅行期間外なら出発日にリセット
  if (!selectedScheduleDate || !isInTripRange(selectedScheduleDate, currentPlan)) {
    selectedScheduleDate = currentPlan.startDate;
  }

  renderScheduleCalendar();
  renderScheduleForDate(selectedScheduleDate);
}

// 旅行期間のみ選択できるカレンダー描画
function renderScheduleCalendar() {
  if (!currentPlan) return;

  schedMonthLabel.textContent = `${schedViewYear}年 ${schedViewMonth + 1}月`;
  schedDaysGrid.innerHTML = "";
  schedCalHint.textContent = `選択可能期間：${currentPlan.startDate} 〜 ${currentPlan.endDate}`;

  const firstDow = new Date(schedViewYear, schedViewMonth, 1).getDay();
  const lastDate = new Date(schedViewYear, schedViewMonth + 1, 0).getDate();
  const prevLastDate = new Date(schedViewYear, schedViewMonth, 0).getDate();

  for (let i = 0; i < 42; i++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cal-day";

    let y = schedViewYear;
    let m = schedViewMonth;
    let d;

    if (i < firstDow) {
      m = schedViewMonth - 1;
      if (m < 0) {
        m = 11;
        y = schedViewYear - 1;
      }
      d = prevLastDate - firstDow + 1 + i;
    } else if (i < firstDow + lastDate) {
      d = i - firstDow + 1;
    } else {
      m = schedViewMonth + 1;
      if (m > 11) {
        m = 0;
        y = schedViewYear + 1;
      }
      d = i - (firstDow + lastDate) + 1;
    }

    const dateStr = toDateStr(y, m, d);
    btn.textContent = d;

    const selectable = isInTripRange(dateStr, currentPlan);

    if (selectable) {
      // 旅行期間内は白背景で選択可能
      btn.classList.add("is-trip-day");
      if (dateStr === selectedScheduleDate) {
        btn.classList.add("is-selected-schedule-day");
      }
      btn.addEventListener("click", () => {
        selectedScheduleDate = dateStr;
        renderScheduleCalendar();
        renderScheduleForDate(dateStr);
      });
    } else {
      // 旅行期間外は選択不可
      btn.disabled = true;
      btn.classList.add("is-outside-trip");
    }

    schedDaysGrid.appendChild(btn);
  }
}

// 1時間あたりの高さ（px）
const HOUR_HEIGHT = 44;

// "HH:MM" を 0:00 からの経過分数に変換
function timeToMinutes(timeStr) {
  if (!timeStr || !timeStr.includes(":")) return null;
  const [h, m] = timeStr.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

// 0:00〜23:00 の時間軸と横線グリッドを初期化（初回のみ）
function initTimelineGrid() {
  if (!schedTimelineAxis || !schedTimelineGrid) return;
  if (schedTimelineAxis.children.length > 0) return;

  schedTimelineAxis.style.height = `${24 * HOUR_HEIGHT}px`;
  schedTimelineGrid.style.height = `${24 * HOUR_HEIGHT}px`;

  for (let hour = 0; hour < 24; hour++) {
    const label = document.createElement("div");
    label.className = "sched-hour-label";
    label.style.height = `${HOUR_HEIGHT}px`;
    label.textContent = `${String(hour).padStart(2, "0")}:00`;
    schedTimelineAxis.appendChild(label);

    const row = document.createElement("div");
    row.className = "sched-hour-row";
    row.style.height = `${HOUR_HEIGHT}px`;
    schedTimelineGrid.appendChild(row);
  }
}

// 選択した日付のスケジュールをタイムラインに描画
function renderScheduleForDate(dateStr) {
  if (!currentPlan || !dateStr) return;
  initTimelineGrid();

  const items = currentPlan.schedules[dateStr] || [];
  schedSelectedDateLabel.textContent = `${dateStr} のスケジュール`;
  schedTimelineEvents.style.height = `${24 * HOUR_HEIGHT}px`;
  schedTimelineEvents.innerHTML = "";

  // 開始時刻だけ初期値を入れておく（終了時刻は空＝線の予定にしやすくする）
  if (!schedStartInput.value) schedStartInput.value = "07:00";

  // タイムラインの空白部分をタップしたら開いている編集/削除ボタンを閉じる
  schedTimelineEvents.onclick = () => {
    schedTimelineEvents
      .querySelectorAll(".sched-event-block.is-actions-open, .sched-event-line.is-actions-open")
      .forEach((el) => el.classList.remove("is-actions-open"));
  };

  items.forEach((item) => {
    // 1. 線の予定（終了時刻なし）
    if (item.type === "line") {
      const atMin = timeToMinutes(item.time);
      if (atMin === null) return;

      const topPx = (atMin / 60) * HOUR_HEIGHT;

      const lineWrap = document.createElement("div");
      lineWrap.className = "sched-event-line";
      lineWrap.style.top = `${topPx}px`;

      const title = document.createElement("span");
      title.className = "sched-line-title";
      title.textContent = `${item.time} ${item.text}`;

      const actions = document.createElement("div");
      actions.className = "sched-event-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "sched-item-edit";
      editBtn.textContent = "編集";
      editBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        schedStartInput.value = item.time || "";
        schedEndInput.value = "";
        schedTextInput.value = item.text;
        currentPlan.schedules[dateStr] = (currentPlan.schedules[dateStr] || []).filter(
          (entry) => entry.id !== item.id
        );
        renderScheduleForDate(dateStr);
        schedTextInput.focus();
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "sched-item-del";
      delBtn.textContent = "削除";
      delBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        currentPlan.schedules[dateStr] = (currentPlan.schedules[dateStr] || []).filter(
          (entry) => entry.id !== item.id
        );
        renderScheduleForDate(dateStr);
      });

      lineWrap.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const willOpen = !lineWrap.classList.contains("is-actions-open");
        schedTimelineEvents
          .querySelectorAll(".sched-event-block.is-actions-open, .sched-event-line.is-actions-open")
          .forEach((el) => el.classList.remove("is-actions-open"));
        lineWrap.classList.toggle("is-actions-open", willOpen);
      });

      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
      lineWrap.appendChild(title);
      lineWrap.appendChild(actions);
      schedTimelineEvents.appendChild(lineWrap);
      return;
    }

    // 2. 幅の予定（開始〜終了あり：移動またはタグ付きスポットの色とアイコンを反映）
    const startMin = timeToMinutes(item.startTime);
    let endMin = timeToMinutes(item.endTime);

    if (startMin === null) return;
    if (endMin === null || endMin <= startMin) {
      endMin = startMin + 30;
    }

    const durationMin = endMin - startMin;
    const topPx = (startMin / 60) * HOUR_HEIGHT;
    const heightPx = Math.max((durationMin / 60) * HOUR_HEIGHT, 24);

    const moveMeta = item.kind === "move" && MOVE_MODE_META[item.mode] ? MOVE_MODE_META[item.mode] : null;
    const tagMeta = !moveMeta && item.tag && SPOT_TAG_META[item.tag] ? SPOT_TAG_META[item.tag] : null;
    const visualMeta = moveMeta || tagMeta;

    const block = document.createElement("div");
    block.className = "sched-event-block";
    if (moveMeta) block.classList.add("is-move-block");
    block.style.top = `${topPx}px`;
    block.style.height = `${heightPx}px`;

    if (visualMeta) {
      block.style.backgroundColor = visualMeta.bg;
      block.style.borderLeftColor = visualMeta.color;
    }

    const title = document.createElement("div");
    title.className = "sched-event-title";
    if (visualMeta) {
      title.style.color = visualMeta.color;
      title.textContent = `${visualMeta.icon} ${item.startTime}–${item.endTime || ""} ${item.text}`;
    } else {
      title.textContent = `${item.startTime}–${item.endTime || ""} ${item.text}`;
    }

    const actions = document.createElement("div");
    actions.className = "sched-event-actions";

    const linkTarget = getScheduleLinkTarget(item);
    const editBtn = document.createElement("button");
      editBtn.type = "button";

      if (linkTarget) {
        editBtn.className = "sched-item-link";
          editBtn.textContent = linkTarget.label; // 「スポットへ」「移動へ」
          editBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            navigateToView(linkTarget.view);
            // 必要ならここで対象IDを保存してハイライト
          });
        } else {
          editBtn.className = "sched-item-edit";
          editBtn.textContent = "編集";
          editBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            schedStartInput.value = item.startTime || "";
            schedEndInput.value = item.endTime || "";
            schedTextInput.value = item.text;
            currentPlan.schedules[dateStr] = (currentPlan.schedules[dateStr] || []).filter(
              (entry) => entry.id !== item.id
            );
            saveState(plans);
            renderScheduleForDate(dateStr);
            schedTextInput.focus();
          });
        }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "sched-item-del";
    delBtn.textContent = "削除";
    delBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      currentPlan.schedules[dateStr] = (currentPlan.schedules[dateStr] || []).filter(
        (entry) => entry.id !== item.id
      );
      saveState(plans);
      renderScheduleForDate(dateStr);
    });

    block.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const willOpen = !block.classList.contains("is-actions-open");
      schedTimelineEvents
        .querySelectorAll(".sched-event-block.is-actions-open, .sched-event-line.is-actions-open")
        .forEach((el) => el.classList.remove("is-actions-open"));
      block.classList.toggle("is-actions-open", willOpen);
    });

    actions.appendChild(editBtn);
    actions.appendChild(delBtn);
    block.appendChild(title);
    block.appendChild(actions);
    schedTimelineEvents.appendChild(block);
    
  });
}

// 1つのフォームで「線の予定」または「幅の予定」を追加
schedSimpleForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!currentPlan || !selectedScheduleDate) return;

  const startTime = schedStartInput.value;
  const endTime = schedEndInput.value;
  const text = schedTextInput.value.trim();
  if (!startTime || !text) return;

  if (!currentPlan.schedules[selectedScheduleDate]) {
    currentPlan.schedules[selectedScheduleDate] = [];
  }

  // 終了時刻が空なら「線の予定」、入力されていれば「幅の予定」
  if (!endTime) {
    currentPlan.schedules[selectedScheduleDate].push({
      id: Date.now(),
      type: "line",
      time: startTime,
      text
    });
  } else {
    if (endTime <= startTime) {
      alert("終了時刻は開始時刻より後の時刻を指定してください。");
      return;
    }
    currentPlan.schedules[selectedScheduleDate].push({
      id: Date.now(),
      type: "range",
      startTime,
      endTime,
      text
    });
  }

  schedTextInput.value = "";
  schedEndInput.value = "";
  saveState(plans);
  renderScheduleForDate(selectedScheduleDate);
});

// 終了時間だけを空（未入力＝線の予定）にリセット
if (schedClearEndBtn) {
  schedClearEndBtn.addEventListener("click", () => {
    schedEndInput.value = "";
    schedTextInput.focus();
  });
}

schedPrevMonthBtn.addEventListener("click", () => {
  schedViewMonth--;
  if (schedViewMonth < 0) {
    schedViewMonth = 11;
    schedViewYear--;
  }
  renderScheduleCalendar();
});

schedNextMonthBtn.addEventListener("click", () => {
  schedViewMonth++;
  if (schedViewMonth > 11) {
    schedViewMonth = 0;
    schedViewYear++;
  }
  renderScheduleCalendar();
});

function getScheduleLinkTarget(item) {
  if (!item) return null;
  if (item.sourceType === "spot" || item.linkedType === "spot" || item.spotId) {
    return { view: "spots", label: "スポットへ", id: item.spotId ?? item.sourceId ?? null };
  }
  if (item.sourceType === "move" || item.linkedType === "move" || item.moveId) {
    return { view: "moves", label: "移動へ", id: item.moveId ?? item.sourceId ?? null };
  }
  return null;
}

// ==========================================
// マップ（スポット）機能 ＋ スケジュール自動連携
// ==========================================

// 旅行期間の日付リスト（YYYY-MM-DD の配列）を生成
function getTripDateArray(plan) {
  if (!plan || !plan.startDate || !plan.endDate) return [];
  const dates = [];
  const [sy, sm, sd] = plan.startDate.split("-").map(Number);
  const [ey, em, ed] = plan.endDate.split("-").map(Number);
  const cur = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);

  while (cur <= end) {
    dates.push(toDateStr(cur.getFullYear(), cur.getMonth(), cur.getDate()));
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

// 訪問日セレクトボックスに旅行期間の日付をセット
function populateSpotDateOptions(plan) {
  if (!spotVisitDateSelect) return;
  const currentVal = spotVisitDateSelect.value;
  spotVisitDateSelect.innerHTML = '<option value="">日付を選択（スケジュール連携は任意）</option>';
  getTripDateArray(plan).forEach((dateStr) => {
    const opt = document.createElement("option");
    opt.value = dateStr;
    opt.textContent = dateStr;
    spotVisitDateSelect.appendChild(opt);
  });
  if (currentVal) spotVisitDateSelect.value = currentVal;
}

// スポット用のスケジュールブロックを同期（上書き更新または削除）
function syncSpotToSchedule(spot, prevVisitDate) {
  if (!currentPlan) return;
  if (!currentPlan.schedules) currentPlan.schedules = {};

  // 以前の訪問日に紐づいていたスケジュールブロックがあれば一旦削除
  if (prevVisitDate && currentPlan.schedules[prevVisitDate]) {
    currentPlan.schedules[prevVisitDate] = currentPlan.schedules[prevVisitDate].filter(
      (entry) => entry.spotId !== spot.id
    );
  }
  if (spot.visitDate && currentPlan.schedules[spot.visitDate]) {
    currentPlan.schedules[spot.visitDate] = currentPlan.schedules[spot.visitDate].filter(
      (entry) => entry.spotId !== spot.id
    );
  }

  // 訪問日と開始・終了時刻が揃っていれば幅の予定ブロックとして追加
  if (spot.visitDate && spot.startTime && spot.endTime) {
    if (!currentPlan.schedules[spot.visitDate]) {
      currentPlan.schedules[spot.visitDate] = [];
    }
    currentPlan.schedules[spot.visitDate].push({
      id: Date.now(),
      spotId: spot.id,
      type: "range",
      tag: spot.tag,
      startTime: spot.startTime,
      endTime: spot.endTime,
      text: spot.name
    });
  }

  // 現在スケジュール画面でその日を開いていたら再描画
  if (selectedScheduleDate === spot.visitDate || selectedScheduleDate === prevVisitDate) {
    renderScheduleForDate(selectedScheduleDate);
  }
}

function initMapTab(plan) {
  if (!plan) return;
  currentPlan = plan;
  if (!currentPlan.spots) {
    currentPlan.spots = [];
  }
  populateSpotDateOptions(currentPlan);
  renderSpotList();
}

function openSpotForm(spot = null) {
  populateSpotDateOptions(currentPlan);
  spotForm.reset();
//=========================================================
  if (spot) {
    editingSpotId = spot.id;
    spotFormTitle.textContent = "スポットを編集";
    selectedSpotTag = spot.tag || "観光";
    spotNameInput.value = spot.name || "";
    spotAddressInput.value = spot.address || "";
    spotSiteInput.value = spot.siteUrl || "";
    spotMapUrlInput.value = spot.mapUrl || "";
    spotVisitDateSelect.value = spot.visitDate || "";
    spotStartTimeInput.value = spot.startTime || "";
    spotEndTimeInput.value = spot.endTime || "";
    spotCostInput.value = spot.cost !== null && spot.cost !== undefined ? spot.cost : "";
    spotHoursInput.value = spot.hours || "";
    spotMemoInput.value = spot.memo || "";
  } else {
    editingSpotId = null;
    spotFormTitle.textContent = "新しいスポットを追加";
    selectedSpotTag = "観光";
  }

  spotTagSelector.querySelectorAll(".spot-tag-option").forEach((btn) => {
    btn.classList.toggle("is-selected", btn.dataset.tag === selectedSpotTag);
  });

  spotForm.classList.remove("is-hidden");
  spotNameInput.focus();
}

function renderSpotList() {
  if (!currentPlan || !spotListEl) return;
  const spots = currentPlan.spots || [];
  spotListEl.innerHTML = "";

  const filtered = activeSpotFilter === "ALL"
    ? spots
    : spots.filter((s) => s.tag === activeSpotFilter);

  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "portal-sub";
    empty.textContent = activeSpotFilter === "ALL"
      ? "まだスポットがありません。上の「+ create new spot」から追加してください。"
      : `「${activeSpotFilter}」のスポットはまだありません。`;
    spotListEl.appendChild(empty);
    return;
  }

  filtered.forEach((spot) => {
    const meta = SPOT_TAG_META[spot.tag] || SPOT_TAG_META["観光"];

    const card = document.createElement("div");
    card.className = "spot-card";
    card.style.borderLeftColor = meta.color;

    // 上段：タグバッジ ＋ スポット名 ＋ 編集・削除
    const topRow = document.createElement("div");
    topRow.className = "spot-card-top";

    const badge = document.createElement("span");
    badge.className = "spot-tag-badge";
    badge.style.backgroundColor = meta.bg;
    badge.style.color = meta.color;
    badge.textContent = `${meta.icon} ${spot.tag}`;

    const actions = document.createElement("div");
    actions.className = "spot-card-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "sched-item-edit";
    editBtn.textContent = "編集";
    editBtn.addEventListener("click", () => openSpotForm(spot));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "sched-item-del";
    delBtn.textContent = "削除";
    delBtn.addEventListener("click", () => {
      const prevDate = spot.visitDate;
      currentPlan.spots = (currentPlan.spots || []).filter((s) => s.id !== spot.id);
      syncSpotToSchedule({ ...spot, visitDate: "", startTime: "", endTime: "" }, prevDate);
      saveState(plans);
      renderSpotList();
    });

    actions.appendChild(editBtn);
    actions.appendChild(delBtn);
    topRow.appendChild(badge);
    topRow.appendChild(actions);

    const titleEl = document.createElement("h3");
    titleEl.className = "spot-card-title";
    titleEl.textContent = spot.name;

    card.appendChild(topRow);
    card.appendChild(titleEl);

    // 詳細情報リスト
    const details = document.createElement("div");
    details.className = "spot-card-details";

    if (spot.visitDate) {
      const timeRange = spot.startTime && spot.endTime ? ` ${spot.startTime}〜${spot.endTime}` : "";
      const p = document.createElement("p");
      p.className = "spot-visit-badge";
      p.textContent = `📅 訪問予定：${spot.visitDate}${timeRange}`;
      details.appendChild(p);
    }

    if (spot.address) {
      const p = document.createElement("p");
      p.textContent = `📍 住所：${spot.address}`;
      details.appendChild(p);
    }

    if (spot.hours) {
      const p = document.createElement("p");
      p.textContent = `🕒 営業・定休：${spot.hours}`;
      details.appendChild(p);
    }

    if (spot.cost !== "" && spot.cost !== null && spot.cost !== undefined) {
      const p = document.createElement("p");
      const formattedCost = Number(spot.cost).toLocaleString("ja-JP");
      p.textContent = `💴 費用：${formattedCost}円`;
      details.appendChild(p);
    }
//===========================================================
    if (spot.memo) {
      const p = document.createElement("p");
      p.className = "spot-memo-box";
      p.textContent = `📝 ${spot.memo}`;
      details.appendChild(p);
    }

    card.appendChild(details);

    // 公式サイト・Google Mapsリンクボタン
    if (spot.siteUrl || spot.mapUrl) {
      const linksRow = document.createElement("div");
      linksRow.className = "spot-links-row";

      if (spot.mapUrl) {
        const mapLink = document.createElement("a");
        mapLink.href = spot.mapUrl;
        mapLink.target = "_blank";
        mapLink.rel = "noopener noreferrer";
        mapLink.className = "spot-link-btn is-map";
        mapLink.textContent = "🗺️ Google Mapsを開く";
        linksRow.appendChild(mapLink);
      }

      if (spot.siteUrl) {
        const siteLink = document.createElement("a");
        siteLink.href = spot.siteUrl;
        siteLink.target = "_blank";
        siteLink.rel = "noopener noreferrer";
        siteLink.className = "spot-link-btn";
        siteLink.textContent = "🔗 公式サイト";
        linksRow.appendChild(siteLink);
      }

      card.appendChild(linksRow);
    }

    spotListEl.appendChild(card);
  });
}

if (openSpotFormBtn) {
  openSpotFormBtn.addEventListener("click", () => openSpotForm(null));
}

if (closeSpotFormBtn) {
  closeSpotFormBtn.addEventListener("click", () => {
    spotForm.classList.add("is-hidden");
    editingSpotId = null;
    saveState(plans);
    renderSpotList();
  });
}

if (spotClearTimeBtn) {
  spotClearTimeBtn.addEventListener("click", () => {
    spotStartTimeInput.value = "";
    spotEndTimeInput.value = "";
  });
}

if (spotTagSelector) {
  spotTagSelector.querySelectorAll(".spot-tag-option").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedSpotTag = btn.dataset.tag;
      spotTagSelector.querySelectorAll(".spot-tag-option").forEach((b) => {
        b.classList.toggle("is-selected", b === btn);
      });
    });
  });
}

if (spotFilterBar) {
  spotFilterBar.querySelectorAll(".spot-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeSpotFilter = btn.dataset.filter;
      spotFilterBar.querySelectorAll(".spot-filter-btn").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
      });
      renderSpotList();
    });
  });
}

if (spotForm) {
  spotForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!currentPlan) return;

    const name = spotNameInput.value.trim();
    if (!name) return;

    const visitDate = spotVisitDateSelect.value;
    const startTime = spotStartTimeInput.value;
    const endTime = spotEndTimeInput.value;

    if (startTime && endTime && endTime <= startTime) {
      alert("訪問終了時刻は開始時刻より後の時刻を指定してください。");
      return;
    }

    if (!currentPlan.spots) currentPlan.spots = [];

    if (editingSpotId) {
      const target = currentPlan.spots.find((s) => s.id === editingSpotId);
      if (target) {
        const prevVisitDate = target.visitDate;
        target.tag = selectedSpotTag;
        target.name = name;
        target.address = spotAddressInput.value.trim();
        target.siteUrl = spotSiteInput.value.trim();
        target.mapUrl = spotMapUrlInput.value.trim();
        target.visitDate = visitDate;
        target.startTime = startTime;
        target.endTime = endTime;
        const rawCost = spotCostInput.value.trim();
        target.cost = rawCost === "" ? null : Math.max(0, Math.floor(Number(rawCost)));
        target.hours = spotHoursInput.value.trim();
        target.memo = spotMemoInput.value.trim();

        syncSpotToSchedule(target, prevVisitDate);
      }
    } else {
      const newSpot = {
        id: Date.now(),
        tag: selectedSpotTag,
        name,
        address: spotAddressInput.value.trim(),
        siteUrl: spotSiteInput.value.trim(),
        mapUrl: spotMapUrlInput.value.trim(),
        visitDate,
        startTime,
        endTime,
        cost: spotCostInput.value.trim() === "" ? null : Math.max(0, Math.floor(Number(spotCostInput.value.trim()))),
        hours: spotHoursInput.value.trim(),
        memo: spotMemoInput.value.trim()
      };
      currentPlan.spots.unshift(newSpot);
      syncSpotToSchedule(newSpot, null);
    }

    spotForm.classList.add("is-hidden");
    editingSpotId = null;
    renderSpotList();

   });
}

// ==========================================
// 移動機能 ＋ Google MapsルートURL生成 ＋ スケジュール連携
// ==========================================

// 出発地点・目的地・時間（出発時間または到着時間）から Google Maps ルートURLを生成
function buildGoogleMapsRouteUrl(move) {
  const origin = (move.origin || "").trim();
  const destination = (move.destination || "").trim();
  if (!origin || !destination) return "";

  const meta = MOVE_MODE_META[move.mode] || MOVE_MODE_META["電車"];
  const params = new URLSearchParams({
    api: "1",
    origin,
    destination,
    travelmode: meta.gmMode
  });

  // 出発時間が入力されていれば出発時刻を指定、なければ到着時刻を指定
  const timeStr = move.departTime || move.arriveTime;
  if (timeStr) {
    if (move.departTime) {
      params.set("departure_time", move.departTime);
    } else if (move.arriveTime) {
      params.set("arrival_time", move.arriveTime);
    }
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
//======================================================
function populateMoveDateOptions(plan) {
  if (!moveDateSelect) return;
  const currentVal = moveDateSelect.value;
  moveDateSelect.innerHTML = '<option value="">日付を選択（スケジュール連携は任意）</option>';
  getTripDateArray(plan).forEach((dateStr) => {
    const opt = document.createElement("option");
    opt.value = dateStr;
    opt.textContent = dateStr;
    moveDateSelect.appendChild(opt);
  });
  if (currentVal) moveDateSelect.value = currentVal;
}

// 移動情報をスケジュールタイムラインに同期
function syncMoveToSchedule(move, prevMoveDate) {
  if (!currentPlan) return;
  if (!currentPlan.schedules) currentPlan.schedules = {};

  if (prevMoveDate && currentPlan.schedules[prevMoveDate]) {
    currentPlan.schedules[prevMoveDate] = currentPlan.schedules[prevMoveDate].filter(
      (entry) => entry.moveId !== move.id
    );
  }
  if (move.moveDate && currentPlan.schedules[move.moveDate]) {
    currentPlan.schedules[move.moveDate] = currentPlan.schedules[move.moveDate].filter(
      (entry) => entry.moveId !== move.id
    );
  }

  const startTime = move.departTime || move.arriveTime;
  const endTime = move.arriveTime && move.departTime && move.arriveTime > move.departTime
    ? move.arriveTime
    : "";

  if (move.moveDate && startTime) {
    if (!currentPlan.schedules[move.moveDate]) {
      currentPlan.schedules[move.moveDate] = [];
    }
    currentPlan.schedules[move.moveDate].push({
      id: Date.now(),
      moveId: move.id,
      kind: "move",
      mode: move.mode,
      type: "range",
      startTime,
      endTime,
      text: `${move.origin} → ${move.destination}`
    });
  }

  if (selectedScheduleDate === move.moveDate || selectedScheduleDate === prevMoveDate) {
    renderScheduleForDate(selectedScheduleDate);
  }
}

function initMoveTab(plan) {
  if (!plan) return;
  currentPlan = plan;
  if (!currentPlan.moves) {
    currentPlan.moves = [];
  }
  populateMoveDateOptions(currentPlan);
  renderMoveList();
}

function openMoveForm(move = null) {
  populateMoveDateOptions(currentPlan);
  moveForm.reset();

  if (move) {
    editingMoveId = move.id;
    moveFormTitle.textContent = "移動を編集";
    selectedMoveMode = move.mode || "電車";
    moveOriginInput.value = move.origin || "";
    moveDestInput.value = move.destination || "";
    moveDateSelect.value = move.moveDate || "";
    moveDepartTimeInput.value = move.departTime || "";
    moveArriveTimeInput.value = move.arriveTime || "";
    moveFareInput.value = move.fare !== null && move.fare !== undefined ? move.fare : "";
    moveTransferInput.value = move.transfer || "";
    moveSeatInput.value = move.seat || "";
    moveMemoInput.value = move.memo || "";
  } else {
    editingMoveId = null;
    moveFormTitle.textContent = "新しい移動を追加";
    selectedMoveMode = "電車";
  }

  moveModeSelector.querySelectorAll(".move-mode-option").forEach((btn) => {
    btn.classList.toggle("is-selected", btn.dataset.mode === selectedMoveMode);
  });

  moveForm.classList.remove("is-hidden");
  moveOriginInput.focus();
}

function renderMoveList() {
  if (!currentPlan || !moveListEl) return;
  const moves = currentPlan.moves || [];
  moveListEl.innerHTML = "";

  const filtered = activeMoveFilter === "ALL"
    ? moves
    : moves.filter((m) => m.mode === activeMoveFilter);

  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "portal-sub";
    empty.textContent = activeMoveFilter === "ALL"
      ? "まだ移動情報がありません。上の「+ create new move」から追加してください。"
      : `「${activeMoveFilter}」の移動情報はありません。`;
    moveListEl.appendChild(empty);
    return;
  }
//==========================================================
  filtered.forEach((move) => {
    const meta = MOVE_MODE_META[move.mode] || MOVE_MODE_META["電車"];
    const routeUrl = buildGoogleMapsRouteUrl(move);

    const card = document.createElement("div");
    card.className = "spot-card move-card";
    card.style.borderLeftColor = meta.color;

    const topRow = document.createElement("div");
    topRow.className = "spot-card-top";

    const badge = document.createElement("span");
    badge.className = "spot-tag-badge";
    badge.style.backgroundColor = meta.bg;
    badge.style.color = meta.color;
    badge.textContent = `${meta.icon} 移動・${move.mode}`;

    const actions = document.createElement("div");
    actions.className = "spot-card-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "sched-item-edit";
    editBtn.textContent = "編集";
    editBtn.addEventListener("click", () => openMoveForm(move));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "sched-item-del";
    delBtn.textContent = "削除";
    delBtn.addEventListener("click", () => {
      const prevDate = move.moveDate;
      currentPlan.moves = (currentPlan.moves || []).filter((m) => m.id !== move.id);
      syncMoveToSchedule({ ...move, moveDate: "", departTime: "", arriveTime: "" }, prevDate);
      saveState(plans);
      renderMoveList();
    });

    actions.appendChild(editBtn);
    actions.appendChild(delBtn);
    topRow.appendChild(badge);
    topRow.appendChild(actions);

    const routeTitle = document.createElement("h3");
    routeTitle.className = "spot-card-title";
    routeTitle.textContent = `${move.origin} → ${move.destination}`;

    card.appendChild(topRow);
    card.appendChild(routeTitle);

    const details = document.createElement("div");
    details.className = "spot-card-details";

    if (move.moveDate || move.departTime || move.arriveTime) {
      const datePart = move.moveDate ? `${move.moveDate} ` : "";
      const timePart = move.departTime || move.arriveTime
        ? `${move.departTime || "未定"} 〜 ${move.arriveTime || "未定"}`
        : "";
      const p = document.createElement("p");
      p.className = "spot-visit-badge";
      p.style.color = meta.color;
      p.textContent = `🕒 時間：${datePart}${timePart}`.trim();
      details.appendChild(p);
    }

    if (move.fare !== "" && move.fare !== null && move.fare !== undefined) {
      const p = document.createElement("p");
      p.textContent = `💴 交通費：${Number(move.fare).toLocaleString("ja-JP")}円`;
      details.appendChild(p);
    }

    if (move.transfer) {
      const p = document.createElement("p");
      p.textContent = `🔀 乗り換え：${move.transfer}`;
      details.appendChild(p);
    }

    if (move.seat) {
      const p = document.createElement("p");
      p.textContent = `🎫 座席・予約：${move.seat}`;
      details.appendChild(p);
    }

    if (move.memo) {
      const p = document.createElement("p");
      p.className = "spot-memo-box";
      p.textContent = `📝 ${move.memo}`;
      details.appendChild(p);
    }

    card.appendChild(details);

    if (routeUrl) {
      const linksRow = document.createElement("div");
      linksRow.className = "spot-links-row";

      const mapLink = document.createElement("a");
      mapLink.href = routeUrl;
      mapLink.target = "_blank";
      mapLink.rel = "noopener noreferrer";
      mapLink.className = "spot-link-btn is-map";
      mapLink.textContent = "🗺️ Google Mapsでルートを見る";
      linksRow.appendChild(mapLink);

      card.appendChild(linksRow);
    }

    moveListEl.appendChild(card);
  });
}
//===========================================================
if (openMoveFormBtn) {
  openMoveFormBtn.addEventListener("click", () => openMoveForm(null));
}

if (closeMoveFormBtn) {
  closeMoveFormBtn.addEventListener("click", () => {
    moveForm.classList.add("is-hidden");
    editingMoveId = null;
  });
}

if (moveClearTimeBtn) {
  moveClearTimeBtn.addEventListener("click", () => {
    moveDepartTimeInput.value = "";
    moveArriveTimeInput.value = "";
  });
}

if (moveModeSelector) {
  moveModeSelector.querySelectorAll(".move-mode-option").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedMoveMode = btn.dataset.mode;
      moveModeSelector.querySelectorAll(".move-mode-option").forEach((b) => {
        b.classList.toggle("is-selected", b === btn);
      });
    });
  });
}

if (moveFilterBar) {
  moveFilterBar.querySelectorAll(".move-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeMoveFilter = btn.dataset.filter;
      moveFilterBar.querySelectorAll(".move-filter-btn").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
      });
      renderMoveList();
    });
  });
}

if (moveForm) {
  moveForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!currentPlan) return;

    const origin = moveOriginInput.value.trim();
    const destination = moveDestInput.value.trim();
    if (!origin || !destination) return;

    const moveDate = moveDateSelect.value;
    const departTime = moveDepartTimeInput.value;
    const arriveTime = moveArriveTimeInput.value;

    if (departTime && arriveTime && arriveTime < departTime) {
      alert("到着時間は出発時間以降の時刻を指定してください。");
      return;
    }

    const rawFare = moveFareInput.value.trim();
    const fare = rawFare === "" ? null : Math.max(0, Math.floor(Number(rawFare)));

    if (!currentPlan.moves) currentPlan.moves = [];

    if (editingMoveId) {
      const target = currentPlan.moves.find((m) => m.id === editingMoveId);
      if (target) {
        const prevDate = target.moveDate;
        target.mode = selectedMoveMode;
        target.origin = origin;
        target.destination = destination;
        target.moveDate = moveDate;
        target.departTime = departTime;
        target.arriveTime = arriveTime;
        target.fare = fare;
        target.transfer = moveTransferInput.value.trim();
        target.seat = moveSeatInput.value.trim();
        target.memo = moveMemoInput.value.trim();

        syncMoveToSchedule(target, prevDate);
      }
    } else {
      const newMove = {
        id: Date.now(),
        mode: selectedMoveMode,
        origin,
        destination,
        moveDate,
        departTime,
        arriveTime,
        fare,
        transfer: moveTransferInput.value.trim(),
        seat: moveSeatInput.value.trim(),
        memo: moveMemoInput.value.trim()
      };
      currentPlan.moves.unshift(newMove);
      syncMoveToSchedule(newMove, null);
    }

    moveForm.classList.add("is-hidden");
    editingMoveId = null;
    saveState(plans);
    renderMoveList();
  });
}

// イベント登録
openCreateBtn?.addEventListener("click", () => {
  portalScreen.classList.add("is-hidden");
  resetCreateForm();
  createScreen.classList.remove("is-hidden");
  window.scrollTo(0, 0);
});

backToPortalBtn.addEventListener("click", backToPortal);
switchPlanBtn.addEventListener("click", backToPortal);

tripTitleInput.addEventListener("input", updateDateUI);

modeStartBtn.addEventListener("click", () => {
  dateMode = "start";
  updateDateUI();
  renderCalendar();
});

modeEndBtn.addEventListener("click", () => {
  if (!selectedStart) {
    alert("先に出発日を選択してください。");
    return;
  }
  dateMode = "end";
  updateDateUI();
  renderCalendar();
});

prevMonthBtn.addEventListener("click", () => {
  viewMonth--;
  if (viewMonth < 0) {
    viewMonth = 11;
    viewYear--;
  }
  renderCalendar();
});

nextMonthBtn.addEventListener("click", () => {
  viewMonth++;
  if (viewMonth > 11) {
    viewMonth = 0;
    viewYear++;
  }
  renderCalendar();
});

createForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const title = tripTitleInput.value.trim();
  if (!title || !selectedStart || !selectedEnd) return;

  const newPlan = {
    id: Date.now(),
    title,
    startDate: selectedStart,
    endDate: selectedEnd
  };

  plans.unshift(newPlan);
  saveState(plans);
  openAppWithPlan(newPlan);
});

navButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const targetId = btn.dataset.target;

    // ホーム以外のタブでは上部の薄い青のサマリー箱を隠す
    tripSummary.classList.toggle("is-hidden", targetId !== "view-home");

    if (targetId === "view-schedule") {
      initScheduleTab(currentPlan);
    } else if (targetId === "view-home") {
      initHomeTab(currentPlan);
    }

    if (targetId === "view-schedule") {
      initScheduleTab(currentPlan);
    }

    if (targetId === "view-map") {
      initMapTab(currentPlan);
    }

    if (targetId === "view-move") {
      initMoveTab(currentPlan);
    }

    if (targetId === "view-move") {
      initMoveTab(currentPlan);
    }

    if (targetId === "view-budget" && typeof initBudgetTab === "function") {
      initBudgetTab(currentPlan);
    }
    if (targetId === "view-packing" && typeof initPackingTab === "function") {
      initPackingTab(currentPlan);
    }
    if (targetId === "view-memories" && typeof initMemoriesTab === "function") {
      initMemoriesTab(currentPlan);
    }
//==========================================================
    views.forEach((view) => {
      view.classList.toggle("active", view.id === targetId);
    });
    navButtons.forEach((b) => {
      b.classList.toggle("is-active", b === btn);
    });
    window.scrollTo(0, 0);
  });
});

// ==========================================
// 2-1①＆⑤ ホーム参加者管理 ＋ 予算・費用管理（自動連動）
// ==========================================
function ensurePlanMembers(plan) {
  if (!plan) return ["自分"];
  if (!Array.isArray(plan.members) || plan.members.length === 0) {
    plan.members = ["自分"];
  }
  return plan.members;
}

function initHomeTab(plan) {
  if (!plan) return;
  currentPlan = plan;
  ensurePlanMembers(currentPlan);
  renderHomeMembers();
  renderHomeDashboard();

  // ホームタブに戻ったときに最新の件数・金額を再集計
  navButtons.forEach((btn) => {
    if (btn.dataset.target === "view-home") {
      btn.addEventListener("click", () => {
        if (currentPlan) {
          renderHomeMembers();
          renderHomeDashboard();
        }
      });
    }
  });
}

function renderHomeMembers() {
  if (!currentPlan) return;
  const members = ensurePlanMembers(currentPlan);
  const listEl = document.getElementById("homeMemberList");
  const badgeEl = document.getElementById("homeMemberCountBadge");

  if (badgeEl) {
    badgeEl.textContent = `${members.length}人`;
  }
  if (!listEl) return;

  listEl.innerHTML = "";
  members.forEach((name, idx) => {
    const chip = document.createElement("span");
    chip.className = "member-chip";
    chip.textContent = name;

    // 最低1人は残すため、2人以上いる場合のみ削除ボタンを表示
    if (members.length > 1) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "member-remove-btn";
      delBtn.setAttribute("aria-label", `${name}を削除`);
      delBtn.textContent = "×";
      delBtn.addEventListener("click", () => {
        currentPlan.members.splice(idx, 1);
        saveState(plans);
        renderHomeMembers();
        renderBudgetView();
      });
      chip.appendChild(delBtn);
    }

    listEl.appendChild(chip);
  });
}

(function setupHomeMemberEvents() {
  const addForm = document.getElementById("addMemberForm");
  const nameInput = document.getElementById("newMemberNameInput");

  if (addForm && nameInput) {
    addForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!currentPlan) return;
      const newName = nameInput.value.trim();
      if (!newName) return;

      const members = ensurePlanMembers(currentPlan);
      if (members.includes(newName)) {
        alert("同じ名前の参加者がすでに登録されています。");
        return;
      }

      members.push(newName);
      nameInput.value = "";
      saveState(plans);
      renderHomeMembers();
      renderBudgetView();
    });
  }
})();

function renderPayerCheckboxes() {
  const groupEl = document.getElementById("payerCheckboxGroup");
  if (!groupEl || !currentPlan) return;

  const members = ensurePlanMembers(currentPlan);
  groupEl.innerHTML = "";

  members.forEach((name) => {
    const label = document.createElement("label");
    label.className = "payer-chip";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.name = "payers";
    cb.value = name;
    cb.checked = true; // デフォルトで全員選択

    label.appendChild(cb);
    label.append(` ${name}`);
    groupEl.appendChild(label);
  });
}

function initBudgetTab(plan) {
  if (!plan) return;
  currentPlan = plan;
  ensurePlanMembers(currentPlan);
  if (!currentPlan.otherExpenses) currentPlan.otherExpenses = [];
  if (!currentPlan.splitSettings) {
    currentPlan.splitSettings = {
      move: false,
      spot: true,
      other: true
    };
  }

  const splitMoveEl = document.getElementById("splitMoveToggle");
  const splitSpotEl = document.getElementById("splitSpotToggle");
  const splitOtherEl = document.getElementById("splitOtherToggle");

  if (splitMoveEl) splitMoveEl.checked = Boolean(currentPlan.splitSettings.move);
  if (splitSpotEl) splitSpotEl.checked = Boolean(currentPlan.splitSettings.spot);
  if (splitOtherEl) splitOtherEl.checked = Boolean(currentPlan.splitSettings.other);

  renderPayerCheckboxes();
  renderBudgetView();
}

function collectAutoExpensesFromPlan(plan) {
  if (!plan) return [];
  const collected = [];
  const members = ensurePlanMembers(plan);
  const splitSettings = plan.splitSettings || { move: false, spot: true, other: true };

  (plan.moves || []).forEach((m) => {
    const cost = Number(m.fare ?? m.cost ?? 0);
    if (cost > 0) {
      collected.push({
        id: `move-${m.id}`,
        category: "move",
        categoryLabel: "🚃 移動・交通費",
        title: `${m.origin || "出発"} → ${m.dest || "到着"}`,
        amount: cost,
        payers: [...members],
        shouldSplit: Boolean(splitSettings.move),
        isAuto: true
      });
    }
  });

  (plan.spots || []).forEach((s) => {
    const cost = Number(s.cost ?? 0);
    if (cost > 0) {
      collected.push({
        id: `spot-${s.id}`,
        category: "spot",
        categoryLabel: "📍 スポット費用",
        title: s.name || "スポット",
        amount: cost,
        payers: [...members],
        shouldSplit: Boolean(splitSettings.spot),
        isAuto: true
      });
    }
  });

  return collected;
}

function calcPerPersonAmount(amount, divisorCount, shouldSplit) {
  if (shouldSplit) {
    return Math.ceil(amount / Math.max(1, divisorCount));
  }
  return amount;
}
//============================================================
function calculateBudgetSummary(plan) {
  const members = ensurePlanMembers(plan);
  const memberCount = Math.max(1, members.length);

  const splitSettings = plan.splitSettings || { move: false, spot: true, other: true };
  const autoItems = collectAutoExpensesFromPlan(plan);
  const otherItems = (plan.otherExpenses || []).map((item) => ({
    ...item,
    category: "other",
    categoryLabel: "🛍️ その他出費",
    shouldSplit: Boolean(splitSettings.other),
    isAuto: false
  }));

  const allItems = [...autoItems, ...otherItems];

  let moveTotal = 0;
  let spotTotal = 0;
  let otherTotal = 0;

  let movePerPersonTotal = 0;
  let spotPerPersonTotal = 0;
  let otherPerPersonTotal = 0;

  allItems.forEach((item) => {
    const targetCount =
      !item.isAuto && Array.isArray(item.payers) && item.payers.length > 0
        ? item.payers.length
        : memberCount;

    const perPerson = calcPerPersonAmount(item.amount, targetCount, item.shouldSplit);
    if (item.category === "move") {
      moveTotal += item.amount;
      movePerPersonTotal += perPerson;
    } else if (item.category === "spot") {
      spotTotal += item.amount;
      spotPerPersonTotal += perPerson;
    } else {
      otherTotal += item.amount;
      otherPerPersonTotal += perPerson;
    }
  });

  const grandTotal = moveTotal + spotTotal + otherTotal;
  const perPersonGrand = movePerPersonTotal + spotPerPersonTotal + otherPerPersonTotal;

  return {
    members,
    memberCount,
    allItems,
    moveTotal,
    spotTotal,
    otherTotal,
    movePerPersonTotal,
    spotPerPersonTotal,
    otherPerPersonTotal,
    grandTotal,
    perPersonGrand
  };
}

function renderBudgetView() {
  if (!currentPlan) return;
  const listEl = document.getElementById("budgetExpenseList");
  if (!listEl) return;

  const members = ensurePlanMembers(currentPlan);
  const memberCount = members.length;

  const countDisplay = document.getElementById("budgetMemberCountDisplay");
  const namesNote = document.getElementById("budgetMemberNamesNote");
  if (countDisplay) countDisplay.textContent = `${memberCount}人`;
  if (namesNote) namesNote.textContent = `（${members.join("・")}）`;

  const splitMoveEl = document.getElementById("splitMoveToggle");
  const splitSpotEl = document.getElementById("splitSpotToggle");
  const splitOtherEl = document.getElementById("splitOtherToggle");

  if (!currentPlan.splitSettings) {
    currentPlan.splitSettings = { move: false, spot: true, other: true };
  }
  if (splitMoveEl) currentPlan.splitSettings.move = splitMoveEl.checked;
  if (splitSpotEl) currentPlan.splitSettings.spot = splitSpotEl.checked;
  if (splitOtherEl) currentPlan.splitSettings.other = splitOtherEl.checked;

  const {
  allItems,
  moveTotal,
  spotTotal,
  otherTotal,
  movePerPersonTotal,
  spotPerPersonTotal,
  otherPerPersonTotal,
  grandTotal,
  perPersonGrand
} = calculateBudgetSummary(currentPlan);

  document.getElementById("totalExpenseDisplay").textContent = `¥${grandTotal.toLocaleString()}`;
  document.getElementById("perPersonDisplay").textContent = `¥${perPersonGrand.toLocaleString()}`;

  document.getElementById("moveTotalDisplay").textContent =
    `¥${moveTotal.toLocaleString()}（1人 ¥${movePerPersonTotal.toLocaleString()}）`;
  document.getElementById("spotTotalDisplay").textContent =
    `¥${spotTotal.toLocaleString()}（1人 ¥${spotPerPersonTotal.toLocaleString()}）`;
  document.getElementById("otherTotalDisplay").textContent =
    `¥${otherTotal.toLocaleString()}（1人 ¥${otherPerPersonTotal.toLocaleString()}）`;

  listEl.innerHTML = "";
  if (allItems.length === 0) {
    const empty = document.createElement("p");
    empty.className = "portal-sub";
    empty.textContent = "まだ費用がありません。移動・スポットで金額を入れるか、上のボタンから出費を追加してください。";
    listEl.appendChild(empty);
    return;
  }

  allItems.forEach((item) => {
    const targetCount =
      !item.isAuto && Array.isArray(item.payers) && item.payers.length > 0
        ? item.payers.length
        : memberCount;
    const perPersonItem = calcPerPersonAmount(item.amount, targetCount, item.shouldSplit);
    const payersText = Array.isArray(item.payers) && item.payers.length > 0
      ? item.payers.join("、")
      : members.join("、");
    const splitLabel = item.shouldSplit
      ? `割り勘（${targetCount}人）：1人 ¥${perPersonItem.toLocaleString()}`
      : `割り勘なし（1人分 ¥${perPersonItem.toLocaleString()}）`;

    const card = document.createElement("div");
    card.className = "expense-item-card";
    card.innerHTML = `
      <div class="expense-item-top">
        <span class="expense-badge ${item.isAuto ? "" : "other"}">${item.categoryLabel}</span>
        ${
          item.isAuto
            ? `<span style="font-size:11px; color:#888;">自動反映</span>`
            : `<div style="display:flex; gap:6px;">
                 <button type="button" class="btn-edit-expense" data-id="${item.id}">編集</button>
                 <button type="button" class="btn-delete-expense" data-id="${item.id}">削除</button>
               </div>`
        }
      </div>
      <div class="expense-item-title">${item.title}</div>
      <div class="expense-item-meta">
        <span>金額：<strong>¥${item.amount.toLocaleString()}</strong>（${splitLabel}）</span>
        <span>使用者：${payersText}</span>
        ${item.memo ? `<span>メモ：${item.memo}</span>` : ""}
      </div>
    `;
    listEl.appendChild(card);
  });

  // 編集ボタンの処理を追加
  listEl.querySelectorAll(".btn-edit-expense").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = Number(btn.dataset.id);
      const target = (currentPlan.otherExpenses || []).find((x) => x.id === targetId);
      if (!target) return;

      editingExpenseId = targetId;

      document.getElementById("expenseTitle").value = target.title || "";
      document.getElementById("expenseAmount").value = target.amount || "";
      const memoEl = document.getElementById("expenseMemo");
      if (memoEl) memoEl.value = target.memo || "";

      renderPayerCheckboxes();
      const payers = Array.isArray(target.payers) ? target.payers : [];
      document.querySelectorAll("#payerCheckboxGroup input[type='checkbox']").forEach((cb) => {
        cb.checked = payers.length === 0 || payers.includes(cb.value);
      });

      document.getElementById("expenseFormCard")?.classList.remove("is-hidden");
    });
  });

  listEl.querySelectorAll(".btn-delete-expense").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const targetId = Number(btn.dataset.id);
    const target = (currentPlan.otherExpenses || []).find((x) => x.id === targetId);
    const ok = await confirmDelete(target?.title || "この出費");
    if (!ok) return;

    currentPlan.otherExpenses = (currentPlan.otherExpenses || []).filter((x) => x.id !== targetId);
    saveState(plans);
    renderBudgetView();
    if (typeof renderHomeDashboard === "function") renderHomeDashboard();
  });
});
}

(function setupBudgetEvents() {
  const splitMoveEl = document.getElementById("splitMoveToggle");
  const splitSpotEl = document.getElementById("splitSpotToggle");
  const splitOtherEl = document.getElementById("splitOtherToggle");
  const openBtn = document.getElementById("openExpenseModalBtn");
  const formCard = document.getElementById("expenseFormCard");
  const cancelBtn = document.getElementById("cancelExpenseBtn");
  const expenseForm = document.getElementById("otherExpenseForm");

  [splitMoveEl, splitSpotEl, splitOtherEl].forEach((el) => {
    if (el) {
      el.addEventListener("change", () => {
        renderBudgetView();
        saveState(plans);
        if (typeof renderHomeDashboard === "function") renderHomeDashboard();
    });
   }
  });

  if (openBtn && formCard) {
    openBtn.addEventListener("click", () => {
      renderPayerCheckboxes();
      formCard.classList.remove("is-hidden");
    });
  }
  if (cancelBtn && formCard && expenseForm) {
    cancelBtn.addEventListener("click", () => {
      formCard.classList.add("is-hidden");
      expenseForm.reset();
    });
  }
  
  if (expenseForm && formCard) {
    expenseForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!currentPlan) return;

      const title = document.getElementById("expenseTitle").value.trim();
      const amount = Number(document.getElementById("expenseAmount").value);
      const memo = (document.getElementById("expenseMemo")?.value || "").trim();
      const payers = Array.from(
        document.querySelectorAll('input[name="payers"]:checked')
      ).map((cb) => cb.value);

      if (!title || amount < 0) return;

      if (!currentPlan.otherExpenses) currentPlan.otherExpenses = [];
      const resolvedPayers = payers.length > 0 ? payers : [...ensurePlanMembers(currentPlan)];

      if (editingExpenseId !== null) {
        const target = currentPlan.otherExpenses.find((x) => x.id === editingExpenseId);
        if (target) {
          target.title = title;
          target.amount = amount;
          target.memo = memo;
          target.payers = resolvedPayers;
        }
        editingExpenseId = null;
      } else {
        currentPlan.otherExpenses.push({
          id: Date.now(),
          title,
          amount,
          memo,
          payers: resolvedPayers
        });
      }

      expenseForm.reset();
      formCard.classList.add("is-hidden");
      saveState(plans);
      renderBudgetView();
      if (typeof renderHomeDashboard === "function") renderHomeDashboard();
    });
  }

  navButtons.forEach((btn) => {
    if (btn.dataset.target === "view-budget") {
      btn.addEventListener("click", () => {
        if (currentPlan) {
          renderPayerCheckboxes();
          renderBudgetView();
        }
      });
    }
  });
})();

// ==========================================
// 2-1⑥ 持ち物欄とチェックリスト機能
// ==========================================
const PACKING_CATEGORY_META = {
  "衣服類": { icon: "👕", color: "#1565c0", bg: "#e3f2fd" },
  "貴重品": { icon: "💳", color: "#b26a00", bg: "#fff8e1" },
  "医薬品": { icon: "💊", color: "#c62828", bg: "#ffebee" },
  "日用品": { icon: "🧴", color: "#2e7d32", bg: "#e8f5e9" },
  "その他": { icon: "📦", color: "#6a1b9a", bg: "#f3e5f5" }
};

let activePackingCategory = "ALL";
let editingPackingId = null;

function populatePackingFormOptions(plan) {
  const dateSelect = document.getElementById("packingDateSelect");
  const targetSelect = document.getElementById("packingTargetSelect");

  if (dateSelect) {
    const prevVal = dateSelect.value;
    dateSelect.innerHTML = '<option value="">指定なし（全日程）</option>';
    getTripDateArray(plan).forEach((dateStr) => {
      const opt = document.createElement("option");
      opt.value = dateStr;
      opt.textContent = dateStr;
      dateSelect.appendChild(opt);
    });
    if (prevVal) dateSelect.value = prevVal;
  }

  if (targetSelect) {
    const prevTarget = targetSelect.value;
    const members = ensurePlanMembers(plan);
    targetSelect.innerHTML = "";

    const allOpt = document.createElement("option");
    allOpt.value = "全員";
    allOpt.textContent = "全員";
    targetSelect.appendChild(allOpt);

    members.forEach((name) => {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      targetSelect.appendChild(opt);
    });

    if (prevTarget && Array.from(targetSelect.options).some((o) => o.value === prevTarget)) {
      targetSelect.value = prevTarget;
    } else {
      targetSelect.value = "全員";
    }
  }
}

function initPackingTab(plan) {
  if (!plan) return;
  currentPlan = plan;
  if (!Array.isArray(currentPlan.packingItems)) {
    currentPlan.packingItems = [];
  }
  activePackingCategory = "ALL";

  document.querySelectorAll(".packing-filter-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.category === "ALL");
  });

  populatePackingFormOptions(currentPlan);
  renderPackingChecklist();
}

function renderPackingChecklist() {
  if (!currentPlan) return;
  const listEl = document.getElementById("packingChecklist");
  const progressTextEl = document.getElementById("packingProgressText");
  const progressBarEl = document.getElementById("packingProgressBar");
  if (!listEl) return;

  const items = currentPlan.packingItems || [];

  // 全体チェック進捗を更新
  const totalCount = items.length;
  const checkedCount = items.filter((it) => Boolean(it.checked)).length;
  const rate = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;

  if (progressTextEl) {
    progressTextEl.textContent = `${checkedCount} / ${totalCount} 完了（${rate}%）`;
  }
  if (progressBarEl) {
    progressBarEl.style.width = `${rate}%`;
  }

  // 分類フィルター適用
  const filtered =
    activePackingCategory === "ALL"
      ? items
      : items.filter((it) => it.category === activePackingCategory);

  listEl.innerHTML = "";
  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "portal-sub";
    empty.textContent =
      activePackingCategory === "ALL"
        ? "まだ持ち物がありません。上の「+ 持ち物を追加」から登録してください。"
        : `「${activePackingCategory}」の持ち物はまだありません。`;
    listEl.appendChild(empty);
    return;
  }

  filtered.forEach((item) => {
    const catMeta = PACKING_CATEGORY_META[item.category] || PACKING_CATEGORY_META["日用品"];

    const card = document.createElement("div");
    card.className = "packing-item-card";
    if (item.checked) card.classList.add("is-checked");

    const label = document.createElement("label");
    label.className = "packing-check-label";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "packing-checkbox";
    checkbox.checked = Boolean(item.checked);
    checkbox.addEventListener("change", () => {
      item.checked = checkbox.checked;
      saveState(plans);
      renderPackingChecklist();
    });

    const body = document.createElement("div");
    body.className = "packing-item-body";

    const topRow = document.createElement("div");
    topRow.className = "packing-item-top";

    const badge = document.createElement("span");
    badge.className = "packing-cat-badge";
    badge.style.backgroundColor = catMeta.bg;
    badge.style.color = catMeta.color;
    badge.textContent = `${catMeta.icon} ${item.category}`;

    const nameSpan = document.createElement("span");
    nameSpan.className = "packing-item-name";
    nameSpan.textContent = item.name;

    topRow.appendChild(badge);
    topRow.appendChild(nameSpan);

    const metaRow = document.createElement("div");
    metaRow.className = "packing-item-meta";

    const qtySpan = document.createElement("span");
    qtySpan.textContent = `個数：${item.quantity}個`;

    const dateSpan = document.createElement("span");
    dateSpan.textContent = `必要日：${item.neededDate || "指定なし"}`;

    const targetSpan = document.createElement("span");
    targetSpan.textContent = `対象者：${item.targetPerson || "全員"}`;

    metaRow.appendChild(qtySpan);
    metaRow.appendChild(dateSpan);
    metaRow.appendChild(targetSpan);

    body.appendChild(topRow);
    body.appendChild(metaRow);

    label.appendChild(checkbox);
    label.appendChild(body);

    const actionsDiv = document.createElement("div");
    actionsDiv.className = "packing-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "packing-edit-btn";
    editBtn.textContent = "編集";
    editBtn.addEventListener("click", () => {
      editingPackingId = item.id;
      populatePackingFormOptions(currentPlan);
      document.getElementById("packingItemName").value = item.name;
      document.getElementById("packingCategorySelect").value = item.category;
      document.getElementById("packingQtyInput").value = item.quantity;
      document.getElementById("packingDateSelect").value = item.neededDate || "";
      document.getElementById("packingTargetSelect").value = item.targetPerson || "全員";
      document.getElementById("packingInitialChecked").checked = Boolean(item.checked);
      const titleEl = document.getElementById("packingFormTitle");
      const submitEl = document.getElementById("packingSubmitBtn");
      if (titleEl) titleEl.textContent = "持ち物を編集";
      if (submitEl) submitEl.textContent = "更新する";
      document.getElementById("packingFormCard").classList.remove("is-hidden");
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "packing-delete-btn";
    delBtn.textContent = "削除";
    delBtn.addEventListener("click", async () => {
    const ok = await confirmDelete(item.name || item.title || "この持ち物");
    if (!ok) return;

    currentPlan.packingItems = (currentPlan.packingItems || []).filter(
      (x) => x.id !== item.id
    );
    saveState(plans);
    renderPackingChecklist();
  });

    actionsDiv.appendChild(editBtn);
    actionsDiv.appendChild(delBtn);
    card.appendChild(label);
    card.appendChild(actionsDiv);
    listEl.appendChild(card);
  });
}
//=============================================================
(function setupPackingEvents() {
  const openBtn = document.getElementById("openPackingFormBtn");
  const formCard = document.getElementById("packingFormCard");
  const cancelBtn = document.getElementById("cancelPackingFormBtn");
  const addForm = document.getElementById("packingAddForm");
  const filterBar = document.getElementById("packingFilterBar");

  const resetPackingFormUI = () => {
    editingPackingId = null;
    addForm.reset();
    document.getElementById("packingQtyInput").value = "1";
    const titleEl = document.getElementById("packingFormTitle");
    const submitEl = document.getElementById("packingSubmitBtn");
    if (titleEl) titleEl.textContent = "新しい持ち物を登録";
    if (submitEl) submitEl.textContent = "追加する";
  };

  if (openBtn && formCard) {
    openBtn.addEventListener("click", () => {
      if (currentPlan) populatePackingFormOptions(currentPlan);
      resetPackingFormUI();
      formCard.classList.remove("is-hidden");
      document.getElementById("packingItemName")?.focus();
    });
  }

  if (cancelBtn && formCard && addForm) {
    cancelBtn.addEventListener("click", () => {
      resetPackingFormUI();
      formCard.classList.add("is-hidden");
    });
  }

  if (addForm && formCard) {
    addForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!currentPlan) return;

      const name = document.getElementById("packingItemName").value.trim();
      const category = document.getElementById("packingCategorySelect").value;
      const quantity = document.getElementById("packingQtyInput").value.trim() || "1";
      const neededDate = document.getElementById("packingDateSelect").value;
      const targetPerson = document.getElementById("packingTargetSelect").value || "全員";
      const checked = Boolean(document.getElementById("packingInitialChecked").checked);

      if (!name) return;
      if (!Array.isArray(currentPlan.packingItems)) currentPlan.packingItems = [];

      if (editingPackingId !== null) {
        const target = currentPlan.packingItems.find((x) => x.id === editingPackingId);
        if (target) {
          Object.assign(target, { name, category, quantity, neededDate, targetPerson, checked });
        }
      } else {
        currentPlan.packingItems.push({
          id: Date.now(), name, category, quantity, neededDate, targetPerson, checked
        });
      }

      resetPackingFormUI();
      formCard.classList.add("is-hidden");
      saveState(plans);
      renderPackingChecklist();
    });
  }

  if (filterBar) {
    filterBar.querySelectorAll(".packing-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activePackingCategory = btn.dataset.category || "ALL";
        filterBar.querySelectorAll(".packing-filter-btn").forEach((b) => {
          b.classList.toggle("is-active", b === btn);
        });
        renderPackingChecklist();
      });
    });
  }

  navButtons.forEach((btn) => {
    if (btn.dataset.target === "view-packing") {
      btn.addEventListener("click", () => {
        if (currentPlan) {
          populatePackingFormOptions(currentPlan);
          renderPackingChecklist();
          saveState(plans);
        }
      });
    }
  });
})();

// ==========================================
// 2-1⑦ 思い出欄機能（スケジュール連携・アプリ内撮影・その他追加）
// ==========================================
let activeMemoryFilter = "ALL";
let editingMemoryId = null;
let draftMemoryMedia = []; // { id, type: "image"|"video", url }
let webcamStream = null;

function stopWebcamStream() {
  if (webcamStream) {
    webcamStream.getTracks().forEach((track) => track.stop());
    webcamStream = null;
  }
  const box = document.getElementById("webcamBox");
  const video = document.getElementById("webcamPreview");
  if (video) video.srcObject = null;
  if (box) box.classList.add("is-hidden");
}

function populateMemoryDateOptions(plan) {
  const dateSelect = document.getElementById("memoryDateSelect");
  if (!dateSelect || !plan) return;
  const prev = dateSelect.value;
  dateSelect.innerHTML = "";

  const dates = getTripDateArray(plan);
  dates.forEach((d) => {
    const opt = document.createElement("option");
    opt.value = d;
    opt.textContent = d;
    dateSelect.appendChild(opt);
  });

  if (prev && dates.includes(prev)) {
    dateSelect.value = prev;
  } else if (dates.length > 0) {
    dateSelect.value = dates[0];
  }
}

// 選択された日付のスケジュール項目をプルダウンに自動反映
function populateMemoryScheduleOptions(plan, dateStr) {
  const schedSelect = document.getElementById("memoryScheduleSelect");
  if (!schedSelect || !plan) return;
  const prev = schedSelect.value;
  schedSelect.innerHTML = "";

  const dayItems = (plan.schedules && plan.schedules[dateStr]) || [];
  dayItems.forEach((item) => {
    const opt = document.createElement("option");
    const timeLabel = item.type === "line" ? item.time : `${item.startTime}〜${item.endTime}`;
    opt.value = `SCHED:${item.id}`;
    opt.dataset.title = `${timeLabel} ${item.text}`;
    opt.textContent = `📅 ${timeLabel} ${item.text}`;
    schedSelect.appendChild(opt);
  });

  // その他（自由記入）を常に末尾に用意
  const otherOpt = document.createElement("option");
  otherOpt.value = "OTHER";
  otherOpt.textContent = "✨ その他（予定外の場所・全体の感想）";
  schedSelect.appendChild(otherOpt);

  if (prev && Array.from(schedSelect.options).some((o) => o.value === prev)) {
    schedSelect.value = prev;
  } else if (dayItems.length > 0) {
    schedSelect.selectedIndex = 0;
  } else {
    schedSelect.value = "OTHER";
  }

  toggleMemoryCustomTitleField();
}

function toggleMemoryCustomTitleField() {
  const schedSelect = document.getElementById("memoryScheduleSelect");
  const customGroup = document.getElementById("memoryCustomTitleGroup");
  if (!schedSelect || !customGroup) return;
  customGroup.classList.toggle("is-hidden", schedSelect.value !== "OTHER");
}

function renderDraftMemoryMedia() {
  const previewList = document.getElementById("memoryMediaPreviewList");
  if (!previewList) return;
  previewList.innerHTML = "";

  draftMemoryMedia.forEach((media) => {
    const wrap = document.createElement("div");
    wrap.className = "memory-preview-item";

    if (media.type === "video") {
      const vid = document.createElement("video");
      vid.src = media.url;
      vid.controls = true;
      vid.playsInline = true;
      wrap.appendChild(vid);
    } else {
      const img = document.createElement("img");
      img.src = media.url;
      img.alt = "撮影した写真";
      wrap.appendChild(img);
    }
//======================================================
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "memory-preview-remove";
    delBtn.textContent = "×";
    delBtn.addEventListener("click", () => {
      draftMemoryMedia = draftMemoryMedia.filter((m) => m.id !== media.id);
      renderDraftMemoryMedia();
    });

    wrap.appendChild(delBtn);
    previewList.appendChild(wrap);
  });
}

function bindMemoryInputs(onFilesSelected) {
  const ids = [
    "memoryPhotoCameraInput",
    "memoryPhotoLibraryInput",
    "memoryVideoCameraInput",
    "memoryVideoLibraryInput"
  ];

  ids.forEach((id) => {
    const input = document.getElementById(id);
    if (!input) return;

    input.addEventListener("change", (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length === 0) return;

      onFilesSelected(files, id);

      // 同じ写真を連続で選び直せるようにリセット
      e.target.value = "";
    });
  });
}

function initMemoriesTab(plan) {
  if (!plan) return;
  currentPlan = plan;
  if (!Array.isArray(currentPlan.memories)) {
    currentPlan.memories = [];
  }
  activeMemoryFilter = "ALL";
  document.querySelectorAll(".memory-filter-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.filter === "ALL");
  });

  populateMemoryDateOptions(currentPlan);
  const selectedDate = document.getElementById("memoryDateSelect")?.value || currentPlan.startDate;
  populateMemoryScheduleOptions(currentPlan, selectedDate);
  renderMemoryList();
}

function renderMemoryList() {
  if (!currentPlan) return;
  const listEl = document.getElementById("memoryList");
  if (!listEl) return;

  const memories = currentPlan.memories || [];
  const filtered = memories.filter((m) => {
    if (activeMemoryFilter === "SCHEDULE") return m.isLinkedSchedule;
    if (activeMemoryFilter === "OTHER") return !m.isLinkedSchedule;
    return true;
  });

  listEl.innerHTML = "";
  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "portal-sub";
    empty.textContent = "まだ思い出が記録されていません。上のボタンから写真・動画や感想を残しましょう！";
    listEl.appendChild(empty);
    return;
  }

  filtered.forEach((mem) => {
    const card = document.createElement("div");
    card.className = "memory-card";

    // 上段：日付 ＋ 編集・削除
    const topRow = document.createElement("div");
    topRow.className = "memory-card-top";

    const dateSpan = document.createElement("span");
    dateSpan.className = "memory-date-label";
    dateSpan.textContent = `📆 ${mem.date}`;

    const actionsDiv = document.createElement("div");
    actionsDiv.className = "packing-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "packing-edit-btn";
    editBtn.textContent = "編集";
    editBtn.addEventListener("click", () => {
      editingMemoryId = mem.id;
      populateMemoryDateOptions(currentPlan);
      document.getElementById("memoryDateSelect").value = mem.date;
      populateMemoryScheduleOptions(currentPlan, mem.date);

      const schedSelect = document.getElementById("memoryScheduleSelect");
      if (mem.isLinkedSchedule && Array.from(schedSelect.options).some((o) => o.value === mem.scheduleKey)) {
        schedSelect.value = mem.scheduleKey;
      } else {
        schedSelect.value = "OTHER";
        document.getElementById("memoryCustomTitleInput").value = mem.title;
      }
      toggleMemoryCustomTitleField();

      document.getElementById("memoryNoteInput").value = mem.note;
      draftMemoryMedia = (mem.media || []).map((x) => ({ ...x }));
      renderDraftMemoryMedia();

      document.getElementById("memoryFormTitle").textContent = "思い出を編集";
      document.getElementById("memorySubmitBtn").textContent = "更新する";
      document.getElementById("memoryFormCard").classList.remove("is-hidden");
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "packing-delete-btn";
    delBtn.textContent = "削除";
    delBtn.addEventListener("click", async () => {
    const ok = await confirmDelete(mem.title || "この思い出");
    if (!ok) return;

    currentPlan.memories = (currentPlan.memories || []).filter((x) => x.id !== mem.id);
    saveState(plans);
    renderMemoryList();
  });

    actionsDiv.appendChild(editBtn);
    actionsDiv.appendChild(delBtn);
    topRow.appendChild(dateSpan);
    topRow.appendChild(actionsDiv);
    card.appendChild(topRow);

    // スケジュールリンク or その他バッジ
    const badge = document.createElement("div");
    badge.className = "memory-link-badge";
    if (!mem.isLinkedSchedule) badge.classList.add("is-other");
    badge.textContent = mem.isLinkedSchedule ? `📍 ${mem.title}` : `✨ ${mem.title}`;
    card.appendChild(badge);

    // 写真・動画グリッド
    if (Array.isArray(mem.media) && mem.media.length > 0) {
      const mediaGrid = document.createElement("div");
      mediaGrid.className = "memory-media-grid";
      mem.media.forEach((m) => {
        if (m.type === "video") {
          const vid = document.createElement("video");
          vid.src = m.url;
          vid.controls = true;
          vid.playsInline = true;
          mediaGrid.appendChild(vid);
        } else {
          const img = document.createElement("img");
          img.src = m.url;
          img.alt = mem.title;
          mediaGrid.appendChild(img);
        }
      });
      card.appendChild(mediaGrid);
    }

    // 感想テキスト
    const noteP = document.createElement("p");
    noteP.className = "memory-note-text";
    noteP.textContent = mem.note;
    card.appendChild(noteP);

    listEl.appendChild(card);
  });
}

(function setupMemoryEvents() {
  const openBtn = document.getElementById("openMemoryFormBtn");
  const formCard = document.getElementById("memoryFormCard");
  const cancelBtn = document.getElementById("cancelMemoryFormBtn");
  const addForm = document.getElementById("memoryAddForm");
  const dateSelect = document.getElementById("memoryDateSelect");
  const schedSelect = document.getElementById("memoryScheduleSelect");
  const photoInput = document.getElementById("memoryPhotoCameraInput");
  const videoInput = document.getElementById("memoryVideoCameraInput");
  const openWebcamBtn = document.getElementById("openWebcamBtn");
  const takeWebcamBtn = document.getElementById("takeWebcamPhotoBtn");
  const closeWebcamBtn = document.getElementById("closeWebcamBtn");
  const filterBar = document.getElementById("memoryFilterBar");

  const resetMemoryFormUI = () => {
    editingMemoryId = null;
    draftMemoryMedia = [];
    stopWebcamStream();
    addForm?.reset();
    renderDraftMemoryMedia();
    if (currentPlan) {
      populateMemoryDateOptions(currentPlan);
      const d = dateSelect?.value || currentPlan.startDate;
      populateMemoryScheduleOptions(currentPlan, d);
    }
    const titleEl = document.getElementById("memoryFormTitle");
    const submitEl = document.getElementById("memorySubmitBtn");
    if (titleEl) titleEl.textContent = "思い出を記録";
    if (submitEl) submitEl.textContent = "保存する";
  };
//=========================================================
  if (openBtn && formCard) {
    openBtn.addEventListener("click", () => {
      resetMemoryFormUI();
      formCard.classList.remove("is-hidden");
    });
  }

  if (cancelBtn && formCard) {
    cancelBtn.addEventListener("click", () => {
      resetMemoryFormUI();
      formCard.classList.add("is-hidden");
    });
  }

  dateSelect?.addEventListener("change", () => {
    if (currentPlan) {
      populateMemoryScheduleOptions(currentPlan, dateSelect.value);
    }
  });

  schedSelect?.addEventListener("change", toggleMemoryCustomTitleField);

  // スマホカメラ（写真）またはファイルから直接追加
  photoInput?.addEventListener("change", (e) => {
    Array.from(e.target.files || []).forEach((file) => {
      const url = URL.createObjectURL(file);
      draftMemoryMedia.push({ id: Date.now() + Math.random(), type: "image", url });
    });
    renderDraftMemoryMedia();
    photoInput.value = "";
  });

  // スマホカメラ（動画）またはファイルから直接追加
  videoInput?.addEventListener("change", (e) => {
    Array.from(e.target.files || []).forEach((file) => {
      const url = URL.createObjectURL(file);
      draftMemoryMedia.push({ id: Date.now() + Math.random(), type: "video", url });
    });
    renderDraftMemoryMedia();
    videoInput.value = "";
  });

  // PCブラウザ用アプリ内Webカメラ起動
  openWebcamBtn?.addEventListener("click", async () => {
    const box = document.getElementById("webcamBox");
    const video = document.getElementById("webcamPreview");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert("このブラウザではカメラ起動に対応していません。「写真を撮る」からファイルを選択してください。");
      return;
    }
    try {
      webcamStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      video.srcObject = webcamStream;
      box.classList.remove("is-hidden");
    } catch {
      alert("カメラへのアクセスが許可されませんでした。");
    }
  });

  // シャッターを切ってそのまま思い出に追加
  takeWebcamBtn?.addEventListener("click", () => {
    const video = document.getElementById("webcamPreview");
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    draftMemoryMedia.push({ id: Date.now() + Math.random(), type: "image", url: dataUrl });
    renderDraftMemoryMedia();
    stopWebcamStream();
  });

  closeWebcamBtn?.addEventListener("click", stopWebcamStream);

  // 思い出の保存
  addForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!currentPlan) return;

    const date = dateSelect.value;
    const schedVal = schedSelect.value;
    const isLinkedSchedule = schedVal !== "OTHER";
    let title = "";

    if (isLinkedSchedule) {
      const selectedOpt = schedSelect.options[schedSelect.selectedIndex];
      title = selectedOpt?.dataset.title || selectedOpt?.textContent || "予定の思い出";
    } else {
      title = document.getElementById("memoryCustomTitleInput").value.trim() || "その他の思い出";
    }

    const note = document.getElementById("memoryNoteInput").value.trim();
    if (!note) return;

    if (!Array.isArray(currentPlan.memories)) currentPlan.memories = [];

    if (editingMemoryId !== null) {
      const target = currentPlan.memories.find((x) => x.id === editingMemoryId);
      if (target) {
        Object.assign(target, {
          date,
          isLinkedSchedule,
          scheduleKey: schedVal,
          title,
          note,
          media: [...draftMemoryMedia]
        });
      }
    } else {
      currentPlan.memories.unshift({
        id: Date.now(),
        date,
        isLinkedSchedule,
        scheduleKey: schedVal,
        title,
        note,
        media: [...draftMemoryMedia]
      });
    }

    resetMemoryFormUI();
    formCard.classList.add("is-hidden");
    saveState(plans);
    renderMemoryList();
  });

  filterBar?.querySelectorAll(".memory-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeMemoryFilter = btn.dataset.filter || "ALL";
      filterBar.querySelectorAll(".memory-filter-btn").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
      });
      renderMemoryList();
    });
  });

  navButtons.forEach((btn) => {
    if (btn.dataset.target === "view-memories") {
      btn.addEventListener("click", () => {
        if (currentPlan) {
          populateMemoryDateOptions(currentPlan);
          const d = dateSelect?.value || currentPlan.startDate;
          populateMemoryScheduleOptions(currentPlan, d);
          renderMemoryList();
        }
      });
    }
  });
})();

// ==========================================
// ホーム画面：ダッシュボード集計・共有メモ・クイック移動
// ==========================================
function renderHomeDashboard() {
  if (!currentPlan) return;
  try{
  // 1. スケジュール合計件数
  let schedCount = 0;
  if (currentPlan.schedules) {
    Object.values(currentPlan.schedules).forEach((arr) => {
      if (Array.isArray(arr)) schedCount += arr.length;
    });
  }
  const schedEl = document.getElementById("homeDashScheduleCount");
  if (schedEl) schedEl.textContent = `${schedCount}件`;

  // 2. スポット件数
  const spotCount = Array.isArray(currentPlan.spots) ? currentPlan.spots.length : 0;
  const spotEl = document.getElementById("homeDashSpotCount");
  if (spotEl) spotEl.textContent = `${spotCount}件`;

  // 3. 1人あたり予算（予算ビューと同一ロジック）
    const { perPersonGrand } = calculateBudgetSummary(currentPlan);
    const budgetEl = document.getElementById("homeDashPerPerson");
      if (budgetEl) {
        budgetEl.textContent = `¥${Math.round(perPersonGrand).toLocaleString()}`;
      }

  // 4. 持ち物進捗
  const packing = Array.isArray(currentPlan.packingItems) ? currentPlan.packingItems : [];
  const checked = packing.filter((x) => x.checked).length;
  const packingEl = document.getElementById("homeDashPacking");
  if (packingEl) packingEl.textContent = `${checked} / ${packing.length}`;
  //=============================================================
  // 5. 共有メモの反映
  const memoInput = document.getElementById("homeTripMemoInput");
  if (memoInput) {
    memoInput.value = currentPlan.tripMemo || "";
  }
  } catch (err) {
    console.error("renderHomeDashboard error:", err);
    }
}

(function setupHomeDashboardEvents() {
  const memoInput = document.getElementById("homeTripMemoInput");
  const savedBadge = document.getElementById("homeMemoSavedBadge");

  if (memoInput) {
    memoInput.addEventListener("input", () => {
      if (!currentPlan) return;
      currentPlan.tripMemo = memoInput.value;
      saveState(plans);
      if (savedBadge) savedBadge.textContent = "保存済み ✓";
    });
  }

  // ダッシュボードや案内カードをタップしたら下部ナビと同じ画面へ遷移
  document.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.jump;
      const targetNavBtn = Array.from(navButtons).find((b) => b.dataset.target === targetId);
      if (targetNavBtn) {
        targetNavBtn.click();
      }
    });
  });

  // ホームタブに戻ったときに最新の件数・金額を再集計
  navButtons.forEach((btn) => {
    if (btn.dataset.target === "view-home") {
      btn.addEventListener("click", () => {
        if (currentPlan) {
          renderHomeMembers();
          renderHomeDashboard();
        }
      });
    }
  });
})();

/* =========================================
   紙媒体しおり作成・プレビュー・面付けロジック
   ========================================= */
(function initBookletGenerator() {
  const openBtn = document.getElementById("openBookletModalBtn");
  const overlay = document.getElementById("bookletOverlay");
  const closeBtn = document.getElementById("closeBookletBtn");
  const printBtn = document.getElementById("printBookletBtn");
  const previewArea = document.getElementById("bookletPreviewArea");

  if (!openBtn || !overlay || !previewArea) return;

  const state = {
    mode: "guide", // "guide" (当日メモ用) | "album" (思い出アルバム用)
    size: "a4",    // "a4" (大きめA4縦) | "mini" (小さめA4二つ折り)
    memoStyle: "lined",
    impose: true,
    subtitle: "",
    incMemo: true,
    incSchedule: true,
    incMove: true,
    incSpot: true,
    incBudget: true,
    incPacking: true,
    incMemories: true,
    incEndMemo: true,
  };

  // ★ご自身のapp.jsの「現在開いているプラン取得」に合わせて調整してください
  function getActivePlanForBooklet() {
    if (typeof getCurrentPlan === "function") return getCurrentPlan();
    if (typeof currentPlan !== "undefined" && currentPlan) return currentPlan;
    if (typeof plans !== "undefined" && Array.isArray(plans) && typeof currentPlanId !== "undefined") {
      return plans.find((p) => p.id === currentPlanId) || plans[0];
    }
    return null;
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getDateRangeList(startStr, endStr) {
    if (!startStr) return [];
    const list = [];
    const cur = new Date(startStr + "T00:00:00");
    const end = new Date((endStr || startStr) + "T00:00:00");
    while (cur <= end && list.length < 30) {
      const y = cur.getFullYear();
      const m = String(cur.getMonth() + 1).padStart(2, "0");
      const d = String(cur.getDate()).padStart(2, "0");
      list.push(`${y}-${m}-${d}`);
      cur.setDate(cur.getDate() + 1);
    }
    return list;
  }

  // 論理ページ配列（1ページ単位のHTML文字列）を組み立てる
  function buildLogicalPages(plan) {
    const pages = [];
    const title = plan.title || "無題の旅行プラン";
    const datesText = plan.startDate
      ? `${plan.startDate} 〜 ${plan.endDate || plan.startDate}`
      : "日程未定";
    const members = Array.isArray(plan.members) && plan.members.length ? plan.members : ["自分"];
    const tripMemo = plan.tripMemo || (document.getElementById("homeTripMemoInput")?.value || "");
    const schedules = plan.schedules || {}; // { "YYYY-MM-DD": [...] }
    const spots = Array.isArray(plan.spots) ? plan.spots : [];
    const moves = Array.isArray(plan.moves) ? plan.moves : [];
    const packings = Array.isArray(plan.packingItems) ? plan.packingItems : [];
    const memories = Array.isArray(plan.memories) ? plan.memories : [];
    const otherExpenses = Array.isArray(plan.otherExpenses) ? plan.otherExpenses : [];
    const dayDates = getDateRangeList(plan.startDate, plan.endDate);

    // 思い出アルバム用の表紙ベストショット抽出
    let heroImgUrl = "";
    if (state.mode === "album") {
      for (const m of memories) {
        const img = (m.media || []).find((x) => x.type === "image" && x.url);
        if (img) {
          heroImgUrl = img.url;
          break;
        }
      }
    }

    // --- Page 1: 表紙 ---
    const subLabel =
      state.subtitle.trim() ||
      (state.mode === "guide" ? "〜 旅のしおり・当日ガイド 〜" : "〜 旅の思い出アルバム 〜");

    pages.push(`
      <div class="bk-cover">
        <span class="bk-cover-badge">${state.mode === "guide" ? "GUIDE BOOK" : "MEMORY ALBUM"}</span>
        <div class="bk-cover-title-box">
          <div class="bk-cover-sub">${esc(subLabel)}</div>
          <h1 class="bk-cover-title">${esc(title)}</h1>
          <div class="bk-cover-dates">${esc(datesText)}</div>
        </div>
        ${heroImgUrl ? `<img class="bk-cover-hero-img" src="${esc(heroImgUrl)}" alt="表紙写真">` : ""}
        <div>
          <div class="bk-box">
            <div class="bk-box-title">👥 参加メンバー（${members.length}名）</div>
            <div>${esc(members.join(" ／ "))}</div>
          </div>
          ${
            state.incMemo && tripMemo.trim()
              ? `<div class="bk-box">
                  <div class="bk-box-title">📝 共有メモ・集合案内</div>
                  <div style="white-space:pre-wrap;">${esc(tripMemo)}</div>
                </div>`
              : ""
          }
        </div>
      </div>
    `);
//==========================================================
    // --- 当日メモ用：日程・移動ページ ---
    if (state.mode === "guide" && (state.incSchedule || state.incMove)) {
      const targetDates = dayDates.length ? dayDates : Object.keys(schedules);
      targetDates.forEach((dateStr, idx) => {
        const dayScheds = state.incSchedule ? (schedules[dateStr] || []) : [];
        const dayMoves = state.incMove ? moves.filter((mv) => mv.date === dateStr) : [];

        const rowsHtml = [
          ...dayScheds.map((s) => ({
            sortKey: s.start || "99:99",
            time: s.end ? `${s.start}〜${s.end}` : `${s.start}`,
            title: s.text || "",
            sub: "",
          })),
          ...dayMoves.map((mv) => ({
            sortKey: mv.departTime || "99:99",
            time: mv.departTime ? `${mv.departTime}${mv.arriveTime ? "〜" + mv.arriveTime : ""}` : "移動",
            title: `【${mv.mode || "移動"}】${mv.origin || ""} → ${mv.dest || ""}`,
            sub: [mv.transfer, mv.seat, mv.fare ? `${mv.fare}円` : ""].filter(Boolean).join(" / "),
          })),
        ]
          .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
          .map(
            (item) => `
            <div class="bk-timeline-row">
              <div class="bk-time">${esc(item.time)}</div>
              <div>
                <div><strong>${esc(item.title)}</strong></div>
                ${item.sub ? `<div style="font-size:8.5pt;color:#4b5563;">${esc(item.sub)}</div>` : ""}
                <div class="bk-write-line"></div>
              </div>
            </div>`
          )
          .join("");

        pages.push(`
          <h2 class="bk-section-title">📅 Day ${idx + 1}（${esc(dateStr)}）タイムライン</h2>
          ${rowsHtml || `<p style="color:#6b7280;">予定は未登録です。下のメモ欄に書き込めます。</p>`}
          <div style="margin-top:10px;">
            <div class="bk-box-title">✏️ Day ${idx + 1} 現地メモ</div>
            <div class="bk-write-line"></div>
            <div class="bk-write-line"></div>
            <div class="bk-write-line"></div>
          </div>
        `);
      });
    }

    // --- 思い出アルバム用：日ごとの写真＆感想ページ ---
    if (state.mode === "album" && state.incMemories) {
      const targetDates = dayDates.length ? dayDates : [...new Set(memories.map((m) => m.date))];
      targetDates.forEach((dateStr, idx) => {
        const dayMems = memories.filter((m) => m.date === dateStr);
        const cardsHtml = dayMems
          .map((m) => {
            const imgs = (m.media || [])
              .filter((x) => x.type === "image" && x.url)
              .slice(0, 4)
              .map((img) => `<img src="${esc(img.url)}" alt="思い出写真">`)
              .join("");
            const hasVideo = (m.media || []).some((x) => x.type === "video");
            return `
              <div class="bk-memory-card">
                <div><strong>${esc(m.title || "思い出記録")}</strong> ${hasVideo ? "🎥(動画あり)" : ""}</div>
                ${imgs ? `<div class="bk-memory-photos">${imgs}</div>` : ""}
                <div style="white-space:pre-wrap;margin-top:4px;">${esc(m.note || "")}</div>
              </div>`;
          })
          .join("");

        pages.push(`
          <h2 class="bk-section-title">📷 Day ${idx + 1}（${esc(dateStr)}）の思い出</h2>
          ${cardsHtml || `<p style="color:#6b7280;">この日の思い出記録はまだありません。</p>`}
        `);
      });
    }

    // --- スポット一覧ページ ---
    if (state.incSpot && spots.length) {
      const spotsHtml = spots
        .map(
          (sp) => `
          <div class="bk-spot-card">
            <div><strong>[${esc(sp.tag || "スポット")}] ${esc(sp.name || "")}</strong> ${
              sp.cost ? `（目安: ¥${Number(sp.cost).toLocaleString()}）` : ""
            }</div>
            ${sp.address ? `<div style="font-size:8.5pt;">📍 ${esc(sp.address)}</div>` : ""}
            ${sp.hours ? `<div style="font-size:8.5pt;">🕒 ${esc(sp.hours)}</div>` : ""}
            ${sp.memo ? `<div style="font-size:8.5pt;color:#374151;">📝 ${esc(sp.memo)}</div>` : ""}
          </div>`
        )
        .join("");
      pages.push(`
        <h2 class="bk-section-title">📍 立ち寄りスポット一覧</h2>
        ${spotsHtml}
      `);
    }

    // --- 持ち物チェックリスト＆予算ページ ---
    if ((state.mode === "guide" && state.incPacking) || state.incBudget) {
      const moveSum = moves.reduce((acc, m) => acc + (Number(m.fare) || 0), 0);
      const spotSum = spots.reduce((acc, s) => acc + (Number(s.cost) || 0), 0);
      const otherSum = otherExpenses.reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
      const total = moveSum + spotSum + otherSum;
      const perPerson = Math.round(total / Math.max(1, members.length));

      const packingHtml =
        state.mode === "guide" && state.incPacking
          ? `
          <h2 class="bk-section-title">🎒 持ち物チェックリスト</h2>
          <div class="bk-check-grid">
            ${
              packings.length
                ? packings
                    .map(
                      (pk) =>
                        `<div>${pk.checked ? "☑" : "□"} ${esc(pk.name)}（${esc(pk.qty || "1")}）</div>`
                    )
                    .join("")
                : `<div style="color:#6b7280;">持ち物は未登録です</div>`
            }
          </div>`
          : "";

      const budgetHtml = state.incBudget
        ? `
          <h2 class="bk-section-title" style="margin-top:12px;">💴 予算・費用サマリー</h2>
          <div class="bk-box">
            <div><strong>総費用合計：¥${total.toLocaleString()}</strong> ／ <strong>1人あたり目安：¥${perPerson.toLocaleString()}</strong></div>
            <div style="font-size:8.5pt;margin-top:4px;">
              移動・交通費：¥${moveSum.toLocaleString()} ／ スポット費用：¥${spotSum.toLocaleString()} ／ その他：¥${otherSum.toLocaleString()}
            </div>
          </div>`
        : "";

      pages.push(`${packingHtml}${budgetHtml}`);
    }

    // --- 巻末の広めメモ欄（＆裏表紙） ---
    if (state.incEndMemo) {
      const memoHeading =
        state.mode === "guide"
          ? "📝 現地メモ・お土産・緊急連絡先メモ"
          : "✍️ 旅の振り返り・みんなの一言メッセージ";
      pages.push(`
        <h2 class="bk-section-title">${memoHeading}</h2>
        <div class="bk-memo-pad style-${esc(state.memoStyle)}"></div>
      `);
    }

    return pages;
  }

  // 二つ折り中綴じ用のページ順並び替え（4の倍数に補完して面付け）
  function imposeForMiniBooklet(rawPages) {
    const padded = [...rawPages];
    while (padded.length % 4 !== 0) {
      padded.push(`
        <h2 class="bk-section-title">📝 フリーメモ</h2>
        <div class="bk-memo-pad style-${esc(state.memoStyle)}"></div>
      `);
    }
    const n = padded.length;
    const sheets = [];
    // シート枚数 = n / 2 （表裏で1組）
    for (let i = 0; i < n / 2; i++) {
      const isFront = i % 2 === 0;
      const leftIdx = isFront ? n - 1 - i : i;
      const rightIdx = isFront ? i : n - 1 - i;
      sheets.push({
        left: { html: padded[leftIdx], pageNum: leftIdx + 1 },
        right: { html: padded[rightIdx], pageNum: rightIdx + 1 },
      });
    }
    return sheets;
  }

  function renderBooklet() {
    const plan = getActivePlanForBooklet();
    if (!plan) {
      previewArea.innerHTML = `<p style="padding:20px;">プランが選択されていません。</p>`;
      return;
    }

    const logicalPages = buildLogicalPages(plan);

    if (state.size === "a4") {
      previewArea.innerHTML = logicalPages
        .map(
          (html, idx) => `
          <div class="bk-sheet size-a4">
            <div class="bk-page-inner">
              ${html}
              <div class="bk-page-footer">
                <span>${esc(plan.title || "旅行プランナー")}</span>
                <span>- ${idx + 1} / ${logicalPages.length} -</span>
              </div>
            </div>
          </div>`
        )
        .join("");
    } else {
      // 小さめ（A4横二つ折り）
      if (state.impose) {
        const sheets = imposeForMiniBooklet(logicalPages);
        const totalP = sheets.length * 2;
        previewArea.innerHTML = sheets
          .map(
            (sh) => `
            <div class="bk-sheet size-mini">
              <div class="bk-mini-half">
                <div class="bk-page-inner">
                  ${sh.left.html}
                  <div class="bk-page-footer">
                    <span>${esc(plan.title || "")}</span>
                    <span>- ${sh.left.pageNum} / ${totalP} -</span>
                  </div>
                </div>
              </div>
              <div class="bk-mini-half">
                <div class="bk-page-inner">
                  ${sh.right.html}
                  <div class="bk-page-footer">
                    <span>${esc(plan.title || "")}</span>
                    <span>- ${sh.right.pageNum} / ${totalP} -</span>
                  </div>
                </div>
              </div>
            </div>`
          )
          .join("");
      } else {
        // 順番通り2面並べ
        const pairs = [];
        for (let i = 0; i < logicalPages.length; i += 2) {
          pairs.push([
            { html: logicalPages[i], pageNum: i + 1 },
            logicalPages[i + 1]
              ? { html: logicalPages[i + 1], pageNum: i + 2 }
              : {
                  html: `<h2 class="bk-section-title">📝 フリーメモ</h2><div class="bk-memo-pad style-${esc(state.memoStyle)}"></div>`,
                  pageNum: i + 2,
                },
          ]);
        }
        previewArea.innerHTML = pairs
          .map(
            ([l, r]) => `
            <div class="bk-sheet size-mini">
              <div class="bk-mini-half">
                <div class="bk-page-inner">
                  ${l.html}
                  <div class="bk-page-footer"><span>${esc(plan.title || "")}</span><span>- ${l.pageNum} -</span></div>
                </div>
              </div>
              <div class="bk-mini-half">
                <div class="bk-page-inner">
                  ${r.html}
                  <div class="bk-page-footer"><span>${esc(plan.title || "")}</span><span>- ${r.pageNum} -</span></div>
                </div>
              </div>
            </div>`
          )
          .join("");
      }
    }
//===========================================================

  window.addEventListener("resize", () => {
    if (!overlay.classList.contains("is-hidden")) {
      fitBookletPreviewScale();
    }
  });

  requestAnimationFrame(() => {
      fitBookletPreviewScale();
    });
  }

  // プレビュー画面幅に合わせて用紙シートを自動縮小（印刷時はCSSで解除）
  function fitBookletPreviewScale() {
    const areaWidth = previewArea.clientWidth - 16;
    if (areaWidth <= 0) return;

    previewArea.querySelectorAll(".bk-sheet").forEach((sheet) => {
      sheet.style.transform = "scale(1)";
      sheet.style.marginBottom = "0px";

      const sheetWidth = sheet.scrollWidth || sheet.offsetWidth;
      const sheetHeight = sheet.scrollHeight || sheet.offsetHeight;
      if (!sheetWidth || !sheetHeight) return;

      const scale = Math.min(1, areaWidth / sheetWidth);
      sheet.style.transform = `scale(${scale})`;
      sheet.style.marginBottom = `${-(sheetHeight * (1 - scale)) + 12}px`;
    });
  }

  // イベント登録
  openBtn.addEventListener("click", () => {
    overlay.classList.remove("is-hidden");
    overlay.setAttribute("aria-hidden", "false");
    renderBooklet();
  });

  closeBtn?.addEventListener("click", () => {
    overlay.classList.add("is-hidden");
    overlay.setAttribute("aria-hidden", "true");
  });

  printBtn?.addEventListener("click", () => {
    const plan = getActivePlanForBooklet();
    if (!plan) return;

    const printWin = window.open("booklet-print.html", "_blank");
    if (!printWin) {
      alert("ポップアップがブロックされました。ブラウザのポップアップ許可を確認してください。");
      return;
    }

    const tempWrap = document.createElement("div");
    tempWrap.innerHTML = previewArea.innerHTML;
    tempWrap.querySelectorAll(".bk-sheet").forEach((sheet) => {
      sheet.style.transform = "none";
      sheet.style.marginBottom = "0";
    });

    const payload = {
      type: "RENDER_BOOKLET_PRINT",
      title: plan.title || "旅のしおり",
      size: state.size,
      sheetsHtml: tempWrap.innerHTML,
    };

    const sendPayload = () => {
      printWin.postMessage(payload, "*");
    };

    const onMessage = (ev) => {
      if (ev.source === printWin && ev.data?.type === "BOOKLET_PRINT_READY") {
        window.removeEventListener("message", onMessage);
        sendPayload();
      }
    };
    window.addEventListener("message", onMessage);

    // 念のため少し遅れても送信
    setTimeout(sendPayload, 300);
  });

  // 用途・サイズ切替ボタン
  overlay.querySelectorAll("[data-booklet-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      overlay.querySelectorAll("[data-booklet-mode]").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      state.mode = btn.dataset.bookletMode;
      renderBooklet();
    });
  });

  overlay.querySelectorAll("[data-booklet-size]").forEach((btn) => {
    btn.addEventListener("click", () => {
      overlay.querySelectorAll("[data-booklet-size]").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      state.size = btn.dataset.bookletSize;
      const imposeWrap = document.getElementById("bookletImposeWrap");
      if (imposeWrap) imposeWrap.style.display = state.size === "mini" ? "inline-flex" : "none";
      renderBooklet();
    });
  });

  // カスタマイズ項目変更時の即時再描画
  document.getElementById("bookletMemoStyle")?.addEventListener("change", (e) => {
    state.memoStyle = e.target.value;
    renderBooklet();
  });
  document.getElementById("bookletImposeCheck")?.addEventListener("change", (e) => {
    state.impose = e.target.checked;
    renderBooklet();
  });
  document.getElementById("bookletSubtitleInput")?.addEventListener("input", (e) => {
    state.subtitle = e.target.value;
    renderBooklet();
  });

  const checkMap = {
    bkIncMemo: "incMemo",
    bkIncSchedule: "incSchedule",
    bkIncMove: "incMove",
    bkIncSpot: "incSpot",
    bkIncBudget: "incBudget",
    bkIncPacking: "incPacking",
    bkIncMemories: "incMemories",
    bkIncEndMemo: "incEndMemo",
  };
  Object.entries(checkMap).forEach(([id, key]) => {
    document.getElementById(id)?.addEventListener("change", (e) => {
      state[key] = e.target.checked;
      renderBooklet();
    });
  });

})();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.error("SW registration failed:", err);
    });
  });
}

function saveState(state) {
  try {
    const payload = JSON.stringify({
      savedAt: new Date().toISOString(),
      data: state
    });
    localStorage.setItem(STORAGE_KEY, payload);
    return true;
  } catch (err) {
    console.error("saveState failed:", err);
    return false;
  }
}
//===================================================
function loadState(fallbackState) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallbackState;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !("data" in parsed)) {
      return fallbackState;
    }
    return parsed.data;
  } catch (err) {
    console.error("loadState failed:", err);
    return fallbackState;
  }
}

function exportStateJson() {
  const raw = localStorage.getItem(STORAGE_KEY) || "{}";
  const blob = new Blob([raw], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "travel-planner-backup.json";
  a.click();
  URL.revokeObjectURL(url);
}

function importStateJson(jsonText, onLoaded) {
  try {
    const parsed = JSON.parse(jsonText);
    const data = parsed && typeof parsed === "object" && "data" in parsed ? parsed.data : parsed;
    if (!data || typeof data !== "object") throw new Error("Invalid backup format");
    saveState(data);
    if (typeof onLoaded === "function") onLoaded(data);
    return true;
  } catch (err) {
    console.error("importStateJson failed:", err);
    return false;
  }
}

window.TravelStorage = {
  STORAGE_KEY,
  saveState,
  loadState,
  exportStateJson,
  importStateJson
};

// 初期描画
renderPlanList();

if (typeof currentPlan !== "undefined" && currentPlan) {
  if (typeof ensurePlanMembers === "function") ensurePlanMembers(currentPlan);
  if (typeof renderHomeMembers === "function") renderHomeMembers();
  if (typeof renderHomeDashboard === "function") renderHomeDashboard();
}